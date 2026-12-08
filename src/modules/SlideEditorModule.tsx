import React, { useEffect, useRef, useState } from 'react';
import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { getDownloadURL, ref, uploadBytesResumable } from 'firebase/storage';
import {
  ArrowDown,
  ArrowUp,
  BookOpen,
  Copy,
  Eye,
  Film,
  GripVertical,
  Image as ImageIcon,
  Layers,
  Loader2,
  Palette,
  Play,
  Plus,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Type as TypeIcon,
  Upload,
  Video,
  Wand2,
  X,
} from 'lucide-react';
import { SlideCanvas } from '../components/SlideCanvas';
import { db, generateSafeId, storage } from '../firebase';
import {
  BUILTIN_LIBRARY_ASSETS,
  MediaItem,
  Presentation,
  SLIDE_TEMPLATES,
  Slide,
  SlideFontSize,
  SlideTemplate,
  SlideTransition,
} from '../types';

interface SlideEditorModuleProps {
  ownerId: string;
  presentation: Presentation | null;
  presentations: Presentation[];
  slides: Slide[];
  mediaItems: MediaItem[];
  onSelectPresentation: (id: string) => void;
  onAddSlide: (template: SlideTemplate) => Promise<void>;
  onUpdateSlide: (slideId: string, patch: Partial<Slide>) => Promise<void>;
  onDuplicateSlide: (slide: Slide) => Promise<void>;
  onDeleteSlide: (slideId: string) => Promise<void>;
  onReorderSlides: (orderedIds: string[]) => Promise<void>;
  onOpenBiblePicker: () => void;
  onOpenMediaPicker: () => void;
  onStartProjection: (presentationId: string) => void;
  onShowNotice?: (msg: string) => void;
}

type InspectorTab = 'text' | 'gallery' | 'gemini' | 'style';

interface GeneratedImageRecord {
  id: string;
  url: string;
  prompt: string;
  rootUrl: string;
  historySteps: string[];
  style: string;
  modelUsed: string;
}

interface ReferenceImageContext {
  url: string;
  rootUrl: string;
  prompt: string;
  historySteps: string[];
  label: string;
}

interface ImageQuotaStatus {
  dailyLimit: number;
  usedToday: number;
  remainingToday: number;
  date?: string;
}

const PRESET_COLORS = [
  '#0B0D11',
  '#111827',
  '#0F172A',
  '#1C1917',
  '#1E1B4B',
  '#14532D',
  '#450A0A',
  '#F8FAFC',
];

const TEXT_COLORS = [
  { hex: '#F8FAFC', label: 'Blanco' },
  { hex: '#E5C158', label: 'Dorado' },
  { hex: '#CBD5E1', label: 'Plata' },
  { hex: '#0B0D11', label: 'Oscuro' },
];

const GEMINI_QUICK_IDEAS = [
  {
    label: 'Amanecer en montañas',
    prompt: 'Amanecer dorado sobre montañas serenas con rayos de luz entrando entre nubes suaves',
  },
  {
    label: 'Luz en santuario',
    prompt: 'Interior arquitectónico minimalista y cálido con haces de luz natural entrando por ventanales altos',
  },
  {
    label: 'Pergamino abierto',
    prompt: 'Mesa de madera antigua con un pergamino abierto y luz cálida de lámpara suave',
  },
  {
    label: 'Mar en calma',
    prompt: 'Aguas tranquilas del mar reflejando un cielo dorado al alba, sensación de paz y esperanza',
  },
];

const GEMINI_QUICK_EDITS = [
  {
    label: 'Más luz dorada',
    prompt: 'Ilumina la escena con cálidos haces de luz dorada manteniendo intactos los personajes y el lugar',
  },
  {
    label: 'Atrios del templo',
    prompt: 'Ubica a los mismos personajes en los atrios abiertos del templo conservando exactamente sus rostros, edades y vestimenta',
  },
  {
    label: 'Fondo más limpio',
    prompt: 'Limpia y suaviza el fondo con desenfoque sutil para dar protagonismo al sujeto sin cambiar su aspecto',
  },
  {
    label: 'Acercar escena',
    prompt: 'Acerca sutilmente el encuadre hacia el sujeto principal conservando su rostro, vestimenta e iluminación',
  },
];

export const SlideEditorModule: React.FC<SlideEditorModuleProps> = ({
  ownerId,
  presentation,
  presentations,
  slides,
  mediaItems,
  onSelectPresentation,
  onAddSlide,
  onUpdateSlide,
  onDuplicateSlide,
  onDeleteSlide,
  onReorderSlides,
  onOpenBiblePicker,
  onOpenMediaPicker,
  onStartProjection,
  onShowNotice,
}) => {
  const deviceUploadRef = useRef<HTMLInputElement | null>(null);
  const aiPromptRef = useRef<HTMLTextAreaElement | null>(null);
  const [selectedSlideId, setSelectedSlideId] = useState<string | null>(null);
  const [draft, setDraft] = useState<Slide | null>(null);
  const [dirty, setDirty] = useState(false);
  const [draggedId, setDraggedId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<InspectorTab>('text');

  const [showTemplateModal, setShowTemplateModal] = useState(false);
  const [showFullscreenPreview, setShowFullscreenPreview] = useState(false);

  // Gallery & Video controls
  const [gallerySearch, setGallerySearch] = useState('');
  const [galleryFilter, setGalleryFilter] = useState<'all' | 'image' | 'video' | 'background'>('all');
  const [uploadTarget, setUploadTarget] = useState<'media' | 'background'>('media');
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);

  // Gemini Image Generator state
  const [aiPrompt, setAiPrompt] = useState('');
  const [aiStyle, setAiStyle] = useState<'cinematic' | 'oil_painting' | 'minimalist' | 'illustration'>('cinematic');
  const [aiAspectRatio, setAiAspectRatio] = useState<'16:9' | '4:3' | '1:1'>('16:9');
  const [aiQuality, setAiQuality] = useState<'standard' | 'hd'>('standard');
  const [showAiOptions, setShowAiOptions] = useState(false);
  const [aiGenerating, setAiGenerating] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [referenceImage, setReferenceImage] = useState<ReferenceImageContext | null>(null);
  const [generatedHistory, setGeneratedHistory] = useState<GeneratedImageRecord[]>([]);
  const [imageQuota, setImageQuota] = useState<ImageQuotaStatus>({
    dailyLimit: 20,
    usedToday: 0,
    remainingToday: 20,
  });

  const sortedSlides = [...slides].sort((a, b) => a.order - b.order);
  const activeSlide =
    sortedSlides.find((s) => s.id === selectedSlideId) || sortedSlides[0] || null;

  useEffect(() => {
    let active = true;
    fetch('/api/gemini/image-quota')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!active || !data || typeof data.dailyLimit !== 'number') return;
        setImageQuota({
          dailyLimit: data.dailyLimit,
          usedToday: Number(data.usedToday || 0),
          remainingToday: Number(data.remainingToday ?? data.dailyLimit),
          date: data.date,
        });
      })
      .catch(() => {
        // Keep default 20/day display if offline
      });
    return () => {
      active = false;
    };
  }, [activeTab]);

  useEffect(() => {
    if (activeSlide) {
      setSelectedSlideId(activeSlide.id);
      setDraft(activeSlide);
      setDirty(false);
    } else {
      setDraft(null);
      setDirty(false);
    }
  }, [activeSlide?.id, presentation?.id]);

  // Auto-save slide edits after 850ms
  useEffect(() => {
    if (!dirty || !draft) return;
    const timer = window.setTimeout(async () => {
      await onUpdateSlide(draft.id, {
        template: draft.template,
        title: draft.title,
        subtitle: draft.subtitle,
        body: draft.body,
        scriptureRef: draft.scriptureRef,
        scriptureText: draft.scriptureText,
        mediaUrl: draft.mediaUrl,
        mediaType: draft.mediaType,
        backgroundImageUrl: draft.backgroundImageUrl,
        backgroundColor: draft.backgroundColor,
        textColor: draft.textColor,
        fontFamily: draft.fontFamily,
        fontSize: draft.fontSize,
        transition: draft.transition,
        autoPlayVideo: draft.autoPlayVideo,
      });
      setDirty(false);
    }, 850);
    return () => window.clearTimeout(timer);
  }, [dirty, draft, onUpdateSlide]);

  const patchDraft = (patch: Partial<Slide>) => {
    setDraft((prev) => (prev ? { ...prev, ...patch } : prev));
    setDirty(true);
  };

  const handleMove = async (index: number, delta: number) => {
    const targetIdx = index + delta;
    if (targetIdx < 0 || targetIdx >= sortedSlides.length) return;
    const nextOrder = sortedSlides.map((s) => s.id);
    const [moved] = nextOrder.splice(index, 1);
    nextOrder.splice(targetIdx, 0, moved);
    await onReorderSlides(nextOrder);
  };

  const handleDropOnSlide = async (targetId: string) => {
    if (!draggedId || draggedId === targetId) return;
    const ids = sortedSlides.map((s) => s.id);
    const fromIdx = ids.indexOf(draggedId);
    const toIdx = ids.indexOf(targetId);
    if (fromIdx === -1 || toIdx === -1) return;
    const [moved] = ids.splice(fromIdx, 1);
    ids.splice(toIdx, 0, moved);
    setDraggedId(null);
    await onReorderSlides(ids);
  };

  const allAvailableMedia: MediaItem[] = [
    ...mediaItems,
    ...BUILTIN_LIBRARY_ASSETS.map((a) => ({ ...a, ownerId: 'builtin', createdAt: null })),
  ];

  const filteredGallery = allAvailableMedia.filter((item) => {
    if (galleryFilter === 'image' && item.mediaType !== 'image') return false;
    if (galleryFilter === 'video' && item.mediaType !== 'video') return false;
    if (
      galleryFilter === 'background' &&
      (item.mediaType !== 'image' ||
        (!item.category.toLowerCase().includes('fondo') &&
          !item.category.toLowerCase().includes('paisaje') &&
          !item.category.toLowerCase().includes('ia')))
    ) {
      return false;
    }
    const q = gallerySearch.trim().toLowerCase();
    if (!q) return true;
    return item.name.toLowerCase().includes(q) || item.category.toLowerCase().includes(q);
  });

  const applyMediaToSlide = (item: Pick<MediaItem, 'downloadUrl' | 'mediaType' | 'name'>, role: 'media' | 'background') => {
    if (!draft) return;
    if (role === 'background' && item.mediaType === 'image') {
      const nextTemplate =
        draft.template === 'fullscreen_photo' || draft.template === 'fullscreen_video'
          ? 'conference_title'
          : draft.template;
      patchDraft({
        backgroundImageUrl: item.downloadUrl,
        template: nextTemplate,
      });
      onShowNotice?.(`Fondo aplicado: ${item.name}`);
      return;
    }

    if (item.mediaType === 'video') {
      patchDraft({
        mediaUrl: item.downloadUrl,
        mediaType: 'video',
        autoPlayVideo: true,
        template: draft.template === 'image_with_text' ? 'image_with_text' : 'fullscreen_video',
      });
      onShowNotice?.(`Video colocado en la diapositiva: ${item.name}`);
    } else {
      const keepTextSplit =
        draft.template === 'image_with_text' || draft.template === 'fullscreen_photo';
      patchDraft({
        mediaUrl: item.downloadUrl,
        mediaType: 'image',
        template: keepTextSplit ? draft.template : 'fullscreen_photo',
      });
      onShowNotice?.(`Imagen colocada en la diapositiva: ${item.name}`);
    }
  };

  // Direct upload from device gallery (iPhone / Android / Desktop)
  const handleDeviceGalleryUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !draft) return;

    const isVideo = file.type.startsWith('video/');
    const isImage = file.type.startsWith('image/');
    if (!isVideo && !isImage) {
      setUploadError('Selecciona una imagen (JPG, PNG, WebP) o video (MP4, WebM, MOV).');
      return;
    }

    setUploadError(null);
    setUploading(true);
    setUploadProgress(5);

    const mediaId = generateSafeId('med');
    const cleanName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
    const storagePath = `users/${ownerId}/media/${mediaId}_${cleanName}`;
    let downloadUrl = '';
    let finalStoragePath = '';

    try {
      // Try Firebase Storage first
      try {
        const storageRef = ref(storage, storagePath);
        const task = uploadBytesResumable(storageRef, file);
        await new Promise<void>((resolve, reject) => {
          task.on(
            'state_changed',
            (snap) => {
              const pct = Math.round((snap.bytesTransferred / snap.totalBytes) * 100);
              setUploadProgress(Math.max(10, pct));
            },
            (err) => reject(err),
            () => resolve()
          );
        });
        downloadUrl = await getDownloadURL(storageRef);
        finalStoragePath = storagePath;
      } catch {
        // Fallback to server media storage if Firebase Storage isn't enabled yet
        setUploadProgress(55);
        const resp = await fetch('/api/media/upload', {
          method: 'POST',
          headers: {
            'Content-Type': file.type || (isVideo ? 'video/mp4' : 'image/jpeg'),
          },
          body: file,
        });
        const data = await resp.json();
        if (!resp.ok || !data.url) {
          throw new Error(data.error || 'No se pudo cargar el archivo desde tu dispositivo.');
        }
        downloadUrl = data.url;
      }

      setUploadProgress(95);

      await setDoc(doc(db, 'mediaItems', mediaId), {
        id: mediaId,
        ownerId,
        folderId: '',
        name: file.name.slice(0, 200),
        category: isVideo ? 'Videos' : uploadTarget === 'background' ? 'Fondos' : 'Material audiovisual',
        mediaType: isVideo ? 'video' : 'image',
        storagePath: finalStoragePath,
        downloadUrl,
        mimeType: file.type || (isVideo ? 'video/mp4' : 'image/jpeg'),
        sizeBytes: file.size,
        source: 'upload',
        createdAt: serverTimestamp(),
      });

      applyMediaToSlide(
        {
          downloadUrl,
          mediaType: isVideo ? 'video' : 'image',
          name: file.name,
        },
        isVideo ? 'media' : uploadTarget
      );
    } catch (err) {
      setUploadError(
        err instanceof Error ? err.message : 'No se pudo cargar el archivo seleccionado.'
      );
    } finally {
      setUploading(false);
      setUploadProgress(null);
      if (deviceUploadRef.current) deviceUploadRef.current.value = '';
    }
  };

  const startEditingImageWithGemini = (
    url: string,
    promptContext: string,
    label: string,
    rootUrl?: string,
    historySteps?: string[]
  ) => {
    const resolvedRoot = rootUrl || url;
    const resolvedSteps =
      historySteps && historySteps.length > 0
        ? historySteps
        : promptContext
        ? [promptContext]
        : [];
    setReferenceImage({
      url,
      rootUrl: resolvedRoot,
      prompt: resolvedSteps.join(' -> '),
      historySteps: resolvedSteps,
      label,
    });
    setActiveTab('gemini');
    setAiPrompt('');
    setAiError(null);
    window.setTimeout(() => {
      aiPromptRef.current?.focus();
    }, 60);
  };

  // Generate Image with Gemini directly inside Slide Editor
  const handleGenerateWithGemini = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanPrompt = aiPrompt.trim();
    if (!cleanPrompt || !draft) return;

    const prevRef = referenceImage;
    setAiError(null);
    setAiGenerating(true);
    try {
      const resp = await fetch('/api/gemini/generate-image', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: cleanPrompt,
          style: aiStyle,
          aspectRatio: aiAspectRatio,
          quality: aiQuality,
          referenceImageUrl: prevRef?.url || undefined,
          originalImageUrl: prevRef?.rootUrl || undefined,
          previousPrompt: prevRef?.prompt || undefined,
          editHistory: prevRef?.historySteps || undefined,
        }),
      });
      const data = await resp.json();
      if (data?.quota && typeof data.quota.dailyLimit === 'number') {
        setImageQuota({
          dailyLimit: data.quota.dailyLimit,
          usedToday: Number(data.quota.usedToday || 0),
          remainingToday: Number(data.quota.remainingToday ?? 0),
          date: data.quota.date,
        });
      }
      if (!resp.ok || !data.imageUrl) {
        throw new Error(data.error || 'No se pudo generar la imagen con Gemini.');
      }

      const imageUrl = String(data.imageUrl);
      const rootUrl = prevRef?.rootUrl || imageUrl;
      const historySteps = [...(prevRef?.historySteps || []), cleanPrompt].slice(-8);
      const modelUsed = String(data.modelUsed || 'gemini-3.1-flash-lite-image');

      const record: GeneratedImageRecord = {
        id: generateSafeId('ai'),
        url: imageUrl,
        prompt: cleanPrompt,
        rootUrl,
        historySteps,
        style: aiStyle,
        modelUsed,
      };

      setGeneratedHistory((prev) => {
        // Ensure external starting image also appears as v1 in the version strip
        const needsSeed =
          prevRef &&
          !prev.some((item) => item.url === prevRef.url) &&
          prevRef.url !== imageUrl;
        const seeded = needsSeed
          ? [
              {
                id: generateSafeId('ai_base'),
                url: prevRef.url,
                prompt: prevRef.label || 'Imagen base',
                rootUrl,
                historySteps: prevRef.historySteps,
                style: aiStyle,
                modelUsed,
              },
              ...prev,
            ]
          : prev;
        return [record, ...seeded.slice(0, 11)];
      });

      setReferenceImage({
        url: imageUrl,
        rootUrl,
        prompt: historySteps.join(' -> '),
        historySteps,
        label: cleanPrompt.slice(0, 70),
      });

      // Clear prompt immediately so the user can type the next edit smoothly
      setAiPrompt('');

      // If the active slide is already showing the previous image version, sync it automatically
      if (prevRef && draft) {
        const slidePatch: Partial<Slide> = {};
        if (draft.mediaType === 'image' && draft.mediaUrl === prevRef.url) {
          slidePatch.mediaUrl = imageUrl;
        }
        if (draft.backgroundImageUrl === prevRef.url) {
          slidePatch.backgroundImageUrl = imageUrl;
        }
        if (Object.keys(slidePatch).length > 0) {
          patchDraft(slidePatch);
        }
      }

      // Persist in Media Library automatically so it can be reused anytime
      const mediaId = generateSafeId('med');
      await setDoc(doc(db, 'mediaItems', mediaId), {
        id: mediaId,
        ownerId,
        folderId: '',
        name: `IA: ${cleanPrompt.slice(0, 140)}`,
        category: 'Imágenes IA',
        mediaType: 'image',
        storagePath: '',
        downloadUrl: imageUrl.slice(0, 2000),
        mimeType: String(data.mimeType || 'image/png'),
        sizeBytes: Number(data.sizeBytes || 0),
        source: 'ai',
        createdAt: serverTimestamp(),
      });

      onShowNotice?.(
        data.editedFromReference
          ? 'Cambio aplicado conservando el contexto de la imagen.'
          : 'Imagen creada con Gemini y guardada en tu biblioteca.'
      );
    } catch (err) {
      setAiError(
        err instanceof Error ? err.message : 'Error al conectar con el generador de imágenes Gemini.'
      );
    } finally {
      setAiGenerating(false);
    }
  };

  if (!presentation) {
    return (
      <div className="bg-[#12161E] border border-white/10 rounded-2xl p-10 text-center space-y-4">
        <h2 className="font-display text-3xl text-white">Editor de Presentaciones 16:9</h2>
        <p className="text-sm text-slate-400 max-w-md mx-auto">
          Selecciona una prédica o conferencia existente para diseñar sus diapositivas.
        </p>
        {presentations.length > 0 && (
          <div className="flex flex-wrap justify-center gap-2 pt-2">
            {presentations.slice(0, 6).map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => onSelectPresentation(p.id)}
                className="min-h-[42px] px-4 py-2 rounded-xl bg-white/8 hover:bg-[#D4AF37]/20 border border-white/10 text-sm text-white whitespace-nowrap"
              >
                {p.title}
              </button>
            ))}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Top Studio Bar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 bg-[#12161E] border border-white/10 rounded-2xl p-4">
        <div className="flex flex-wrap items-center gap-3 min-w-0">
          <select
            value={presentation.id}
            onChange={(e) => onSelectPresentation(e.target.value)}
            aria-label="Seleccionar presentación"
            className="min-h-[44px] px-3.5 py-2.5 rounded-xl bg-[#0B0D11] border border-white/15 text-sm leading-normal font-semibold text-white max-w-xs sm:max-w-sm truncate focus:outline-none focus:border-[#D4AF37]"
          >
            {presentations.map((p) => (
              <option key={p.id} value={p.id}>
                {p.title}
              </option>
            ))}
          </select>
          <span className="text-xs font-mono-ui text-slate-400 whitespace-nowrap tabular-nums">
            {sortedSlides.length} diapositivas · 16:9
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowTemplateModal(true)}
            className="min-h-[42px] px-4 py-2 rounded-xl bg-[#D4AF37] text-[#0B0D11] text-xs font-semibold flex items-center gap-1.5 hover:bg-[#E5C158] whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>Nueva diapositiva</span>
          </button>
          <button
            type="button"
            onClick={onOpenBiblePicker}
            className="min-h-[42px] px-3.5 py-2 rounded-xl bg-white/8 hover:bg-white/15 border border-white/10 text-xs font-medium text-white flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <BookOpen className="w-3.5 h-3.5 text-[#D4AF37]" />
            <span>Insertar versículo</span>
          </button>
          <button
            type="button"
            onClick={() => setShowFullscreenPreview(true)}
            disabled={!draft}
            className="min-h-[42px] px-3.5 py-2 rounded-xl bg-white/8 hover:bg-white/15 border border-white/10 text-xs font-medium text-white flex items-center gap-1.5 whitespace-nowrap shrink-0 disabled:opacity-40"
          >
            <Eye className="w-3.5 h-3.5" />
            <span>Previsualizar</span>
          </button>
          <button
            type="button"
            onClick={() => onStartProjection(presentation.id)}
            className="min-h-[42px] px-4 py-2 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/35 text-xs font-semibold text-emerald-200 flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Play className="w-3.5 h-3.5" />
            <span>Iniciar proyección</span>
          </button>
        </div>
      </div>

      {/* Main 3-Column Studio Workspace */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
        {/* Column 1: Drag-and-Drop Slide List */}
        <div className="xl:col-span-2 bg-[#12161E] border border-white/10 rounded-2xl p-3 space-y-2.5 max-h-[760px] overflow-y-auto">
          <div className="flex items-center justify-between px-1">
            <span className="text-xs font-semibold text-slate-200">Diapositivas</span>
            <span className="text-[11px] text-slate-500 tabular-nums">{sortedSlides.length}</span>
          </div>

          {sortedSlides.length === 0 ? (
            <div className="py-8 text-center space-y-3">
              <p className="text-xs text-slate-400">Sin diapositivas todavía.</p>
              <button
                type="button"
                onClick={() => setShowTemplateModal(true)}
                className="px-3.5 py-2 rounded-lg bg-[#D4AF37] text-[#0B0D11] text-xs font-semibold"
              >
                Agregar primera
              </button>
            </div>
          ) : (
            sortedSlides.map((slide, idx) => {
              const isSelected = draft?.id === slide.id;
              return (
                <div
                  key={slide.id}
                  draggable
                  onDragStart={() => setDraggedId(slide.id)}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={() => handleDropOnSlide(slide.id)}
                  onClick={() => setSelectedSlideId(slide.id)}
                  className={`group rounded-xl p-2 border cursor-pointer transition-colors ${
                    isSelected
                      ? 'bg-[#181E2A] border-[#D4AF37]'
                      : 'bg-[#0B0D11]/70 border-white/8 hover:border-white/20'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1 mb-1.5">
                    <div className="flex items-center gap-1 text-xs font-mono-ui text-slate-400">
                      <GripVertical className="w-3.5 h-3.5 text-slate-500" />
                      <span>{String(idx + 1).padStart(2, '0')}</span>
                    </div>
                    <div className="flex items-center gap-0.5">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleMove(idx, -1);
                        }}
                        disabled={idx === 0}
                        className="p-1 text-slate-400 hover:text-white disabled:opacity-25"
                        aria-label="Subir diapositiva"
                      >
                        <ArrowUp className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleMove(idx, 1);
                        }}
                        disabled={idx === sortedSlides.length - 1}
                        className="p-1 text-slate-400 hover:text-white disabled:opacity-25"
                        aria-label="Bajar diapositiva"
                      >
                        <ArrowDown className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onDuplicateSlide(slide);
                        }}
                        className="p-1 text-slate-400 hover:text-[#D4AF37]"
                        aria-label="Duplicar diapositiva"
                      >
                        <Copy className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onDeleteSlide(slide.id);
                        }}
                        className="p-1 text-slate-400 hover:text-red-400"
                        aria-label="Eliminar diapositiva"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                  <div className="rounded-lg overflow-hidden border border-white/10 pointer-events-none">
                    <SlideCanvas slide={slide} compact />
                  </div>
                </div>
              );
            })
          )}

          <button
            type="button"
            onClick={() => setShowTemplateModal(true)}
            className="w-full min-h-[40px] px-3 py-2 rounded-xl border border-dashed border-white/15 hover:border-[#D4AF37]/60 text-xs text-slate-300 hover:text-[#E5C158] flex items-center justify-center gap-1.5 transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Agregar diapositiva</span>
          </button>
        </div>

        {/* Column 2: 16:9 Live Preview + Quick Template & Media Strip */}
        <div className="xl:col-span-5 space-y-4">
          <div className="bg-[#12161E] border border-white/10 rounded-2xl p-4 space-y-3">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>Vista panorámica 16:9</span>
              <span className="font-mono-ui text-slate-300">
                {dirty ? 'Guardando cambios...' : 'Sincronizado'}
              </span>
            </div>
            {draft ? (
              <div className="rounded-xl overflow-hidden border border-white/15 shadow-2xl">
                <SlideCanvas slide={draft} />
              </div>
            ) : (
              <div className="aspect-video rounded-xl bg-[#0B0D11] border border-white/10 flex items-center justify-center text-sm text-slate-500">
                Crea o selecciona una diapositiva para editarla.
              </div>
            )}

            {/* Quick actions directly under preview */}
            {draft && (
              <div className="pt-2 border-t border-white/10 flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setActiveTab('gallery')}
                    className="min-h-[38px] px-3 py-1.5 rounded-xl bg-white/8 hover:bg-white/14 border border-white/10 text-xs font-medium text-white flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <ImageIcon className="w-3.5 h-3.5 text-[#D4AF37]" />
                    <span>Galería / Videos</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab('gemini')}
                    className="min-h-[38px] px-3 py-1.5 rounded-xl bg-[#D4AF37]/15 hover:bg-[#D4AF37]/25 border border-[#D4AF37]/35 text-xs font-semibold text-[#E5C158] flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <Wand2 className="w-3.5 h-3.5" />
                    <span>Crear imagen con Gemini</span>
                  </button>
                </div>
                {(draft.mediaUrl || draft.backgroundImageUrl) && (
                  <div className="flex items-center gap-3 text-xs">
                    {draft.mediaUrl && (
                      <button
                        type="button"
                        onClick={() => patchDraft({ mediaUrl: '', mediaType: 'none' })}
                        className="text-slate-400 hover:text-red-300 whitespace-nowrap"
                      >
                        Quitar media
                      </button>
                    )}
                    {draft.backgroundImageUrl && (
                      <button
                        type="button"
                        onClick={() => patchDraft({ backgroundImageUrl: '' })}
                        className="text-slate-400 hover:text-red-300 whitespace-nowrap"
                      >
                        Quitar fondo
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Quick 1-click Template Switcher */}
          {draft && (
            <div className="bg-[#12161E] border border-white/10 rounded-2xl p-4 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-200">
                  Diseño rápido de esta diapositiva
                </span>
                <span className="text-[11px] text-slate-500">1 clic para cambiar formato</span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {SLIDE_TEMPLATES.map((tpl) => {
                  const active = draft.template === tpl.id;
                  return (
                    <button
                      key={tpl.id}
                      type="button"
                      onClick={() =>
                        patchDraft({
                          template: tpl.id,
                          mediaType: tpl.id === 'fullscreen_video' ? 'video' : draft.mediaType,
                        })
                      }
                      className={`min-h-[42px] px-3 py-2 rounded-xl border text-left text-xs font-medium leading-tight transition-colors ${
                        active
                          ? 'bg-[#D4AF37]/18 border-[#D4AF37] text-[#E5C158]'
                          : 'bg-[#0B0D11] border-white/10 text-slate-300 hover:border-white/25 hover:text-white'
                      }`}
                    >
                      {tpl.label}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Column 3: Wide, Easy-to-Use 4-Tab Studio Menu */}
        <div className="xl:col-span-5 bg-[#12161E] border border-white/10 rounded-2xl p-4 space-y-4 max-h-[760px] overflow-y-auto">
          {!draft ? (
            <p className="text-xs text-slate-500 py-10 text-center">
              Selecciona una diapositiva para abrir el menú completo de edición.
            </p>
          ) : (
            <>
              {/* 4-Tab Segmented Studio Menu */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 p-1.5 rounded-xl bg-[#0B0D11] border border-white/10">
                <button
                  type="button"
                  onClick={() => setActiveTab('text')}
                  className={`min-h-[40px] px-2.5 py-2 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
                    activeTab === 'text'
                      ? 'bg-[#D4AF37] text-[#0B0D11]'
                      : 'text-slate-300 hover:text-white hover:bg-white/5'
                  }`}
                >
                  <TypeIcon className="w-3.5 h-3.5 shrink-0" />
                  <span>Texto</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('gallery')}
                  className={`min-h-[40px] px-2.5 py-2 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
                    activeTab === 'gallery'
                      ? 'bg-[#D4AF37] text-[#0B0D11]'
                      : 'text-slate-300 hover:text-white hover:bg-white/5'
                  }`}
                >
                  <Film className="w-3.5 h-3.5 shrink-0" />
                  <span>Galería/Video</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('gemini')}
                  className={`min-h-[40px] px-2.5 py-2 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
                    activeTab === 'gemini'
                      ? 'bg-[#D4AF37] text-[#0B0D11]'
                      : 'text-slate-300 hover:text-white hover:bg-white/5'
                  }`}
                >
                  <Sparkles className="w-3.5 h-3.5 shrink-0" />
                  <span>IA Gemini</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('style')}
                  className={`min-h-[40px] px-2.5 py-2 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
                    activeTab === 'style'
                      ? 'bg-[#D4AF37] text-[#0B0D11]'
                      : 'text-slate-300 hover:text-white hover:bg-white/5'
                  }`}
                >
                  <Palette className="w-3.5 h-3.5 shrink-0" />
                  <span>Estilo</span>
                </button>
              </div>

              {/* TAB 1: TEXT & SCRIPTURE */}
              {activeTab === 'text' && (
                <div className="space-y-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1.5">
                      Título principal
                    </label>
                    <input
                      type="text"
                      value={draft.title}
                      onChange={(e) => patchDraft({ title: e.target.value })}
                      maxLength={300}
                      placeholder="Título claro para proyectar..."
                      className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-[#0B0D11] border border-white/12 text-sm leading-normal text-white focus:outline-none focus:border-[#D4AF37]"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1.5">
                      Subtítulo o contexto
                    </label>
                    <input
                      type="text"
                      value={draft.subtitle}
                      onChange={(e) => patchDraft({ subtitle: e.target.value })}
                      maxLength={400}
                      placeholder="Ej. Serie: Fe que transforma · Punto 1"
                      className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-[#0B0D11] border border-white/12 text-sm leading-normal text-white focus:outline-none focus:border-[#D4AF37]"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1.5">
                      Texto explicativo / Cuerpo
                    </label>
                    <textarea
                      rows={4}
                      value={draft.body}
                      onChange={(e) => patchDraft({ body: e.target.value })}
                      maxLength={4000}
                      placeholder="Escribe ideas clave breves y legibles para toda la congregación..."
                      className="w-full px-3.5 py-2.5 rounded-xl bg-[#0B0D11] border border-white/12 text-sm leading-relaxed text-white focus:outline-none focus:border-[#D4AF37]"
                    />
                  </div>

                  <div className="pt-3 border-t border-white/10 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <label className="text-xs font-medium text-slate-300">
                        Referencia bíblica (siempre visible al proyectar)
                      </label>
                      <button
                        type="button"
                        onClick={onOpenBiblePicker}
                        className="text-xs font-medium text-[#E5C158] hover:underline whitespace-nowrap"
                      >
                        Buscar versículo
                      </button>
                    </div>
                    <input
                      type="text"
                      value={draft.scriptureRef}
                      onChange={(e) => patchDraft({ scriptureRef: e.target.value })}
                      placeholder="Ej. Juan 3:16 (RVR1909)"
                      maxLength={200}
                      className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-[#0B0D11] border border-white/12 text-sm leading-normal text-[#E5C158] focus:outline-none focus:border-[#D4AF37]"
                    />

                    <div>
                      <label className="block text-xs font-medium text-slate-300 mb-1.5">
                        Texto del versículo
                      </label>
                      <textarea
                        rows={3}
                        value={draft.scriptureText}
                        onChange={(e) => patchDraft({ scriptureText: e.target.value })}
                        maxLength={3000}
                        placeholder="Pega o escribe el pasaje bíblico..."
                        className="w-full px-3.5 py-2.5 rounded-xl bg-[#0B0D11] border border-white/12 text-sm leading-relaxed text-white focus:outline-none focus:border-[#D4AF37]"
                      />
                    </div>
                  </div>
                </div>
              )}

              {/* TAB 2: GALLERY IMAGES & VIDEOS */}
              {activeTab === 'gallery' && (
                <div className="space-y-4">
                  {/* Direct upload from iPhone / Android / PC gallery */}
                  <div className="bg-[#0B0D11] border border-white/10 rounded-xl p-3.5 space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div>
                        <p className="text-xs font-semibold text-white">
                          Subir desde galería del dispositivo
                        </p>
                        <p className="text-[11px] text-slate-400">
                          Fotos (JPG, PNG, WebP) o Videos (MP4, WebM, MOV)
                        </p>
                      </div>
                      <select
                        value={uploadTarget}
                        onChange={(e) => setUploadTarget(e.target.value as 'media' | 'background')}
                        aria-label="Destino de imagen subida"
                        className="min-h-[38px] px-3 py-1.5 rounded-lg bg-[#12161E] border border-white/12 text-xs leading-normal text-slate-200"
                      >
                        <option value="media">Colocar como foto o video</option>
                        <option value="background">Colocar como fondo 16:9</option>
                      </select>
                    </div>

                    <input
                      ref={deviceUploadRef}
                      type="file"
                      accept="image/*,video/*"
                      onChange={handleDeviceGalleryUpload}
                      className="hidden"
                    />
                    <button
                      type="button"
                      disabled={uploading}
                      onClick={() => deviceUploadRef.current?.click()}
                      className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-[#D4AF37] text-[#0B0D11] text-xs font-semibold flex items-center justify-center gap-2 hover:bg-[#E5C158] disabled:opacity-60"
                    >
                      {uploading ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" />
                          <span>Subiendo... {uploadProgress ?? 0}%</span>
                        </>
                      ) : (
                        <>
                          <Upload className="w-4 h-4" />
                          <span>Elegir foto o video de mi galería</span>
                        </>
                      )}
                    </button>

                    {uploadError && (
                      <p className="text-xs text-red-300 leading-relaxed">{uploadError}</p>
                    )}
                  </div>

                  {/* Direct Video / Image URL & Auto-Play */}
                  <div className="space-y-2.5 pt-2 border-t border-white/10">
                    <div className="flex items-center justify-between">
                      <label className="text-xs font-medium text-slate-300">
                        Enlace directo de video MP4 o imagen
                      </label>
                      <button
                        type="button"
                        onClick={onOpenMediaPicker}
                        className="text-xs text-[#E5C158] hover:underline whitespace-nowrap"
                      >
                        Abrir biblioteca completa
                      </button>
                    </div>
                    <input
                      type="text"
                      value={draft.mediaUrl}
                      onChange={(e) => {
                        const val = e.target.value;
                        const looksVideo =
                          /\.(mp4|webm|mov)(\?|$)/i.test(val) || draft.template === 'fullscreen_video';
                        patchDraft({
                          mediaUrl: val,
                          mediaType: val ? (looksVideo ? 'video' : 'image') : 'none',
                        });
                      }}
                      placeholder="https://... (foto o video MP4)"
                      className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-[#0B0D11] border border-white/12 text-xs font-mono-ui leading-normal text-slate-200 focus:outline-none focus:border-[#D4AF37]"
                    />

                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={draft.autoPlayVideo}
                          onChange={(e) => patchDraft({ autoPlayVideo: e.target.checked })}
                          className="w-4 h-4 accent-[#D4AF37] rounded"
                        />
                        <span>Reproducir video automáticamente al proyectar</span>
                      </label>
                      {draft.mediaType === 'video' && draft.mediaUrl && (
                        <span className="text-[11px] font-mono-ui text-emerald-300 flex items-center gap-1">
                          <Video className="w-3.5 h-3.5" />
                          Video activo
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Integrated Searchable Gallery Grid */}
                  <div className="space-y-2.5 pt-2 border-t border-white/10">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-slate-200">
                        Galería y recursos guardados
                      </span>
                      <span className="text-[11px] text-slate-500 tabular-nums">
                        {filteredGallery.length} elementos
                      </span>
                    </div>

                    <div className="relative">
                      <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={gallerySearch}
                        onChange={(e) => setGallerySearch(e.target.value)}
                        placeholder="Buscar foto, video o fondo..."
                        className="w-full min-h-[40px] pl-9 pr-3 py-2 rounded-xl bg-[#0B0D11] border border-white/12 text-xs leading-normal text-white focus:outline-none focus:border-[#D4AF37]"
                      />
                    </div>

                    <div className="flex flex-wrap gap-1.5">
                      {(
                        [
                          { id: 'all', label: 'Todos' },
                          { id: 'image', label: 'Fotos' },
                          { id: 'video', label: 'Videos' },
                          { id: 'background', label: 'Fondos 16:9' },
                        ] as const
                      ).map((f) => (
                        <button
                          key={f.id}
                          type="button"
                          onClick={() => setGalleryFilter(f.id)}
                          className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap ${
                            galleryFilter === f.id
                              ? 'bg-[#D4AF37] text-[#0B0D11]'
                              : 'bg-[#0B0D11] text-slate-300 border border-white/10 hover:text-white'
                          }`}
                        >
                          {f.label}
                        </button>
                      ))}
                    </div>

                    <div className="grid grid-cols-2 gap-2.5 max-h-[300px] overflow-y-auto pr-1">
                      {filteredGallery.map((item) => (
                        <div
                          key={item.id}
                          className="rounded-xl overflow-hidden bg-[#0B0D11] border border-white/10 flex flex-col"
                        >
                          <div className="aspect-video bg-black relative overflow-hidden">
                            {item.mediaType === 'video' ? (
                              <div className="w-full h-full flex flex-col items-center justify-center bg-slate-950 gap-1">
                                <Film className="w-6 h-6 text-[#D4AF37]" />
                                <span className="text-[10px] text-slate-400">Video</span>
                              </div>
                            ) : (
                              <img
                                src={item.downloadUrl}
                                alt={item.name}
                                referrerPolicy="no-referrer"
                                className="w-full h-full object-cover"
                              />
                            )}
                          </div>
                          <div className="p-2 space-y-1.5">
                            <p className="text-[11px] font-medium text-white truncate">
                              {item.name}
                            </p>
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => applyMediaToSlide(item, 'media')}
                                className="flex-1 min-h-[30px] px-2 py-1 rounded-lg bg-white/10 hover:bg-[#D4AF37] hover:text-[#0B0D11] text-[11px] font-medium text-white transition-colors whitespace-nowrap"
                              >
                                {item.mediaType === 'video' ? 'Poner video' : 'Insertar'}
                              </button>
                              {item.mediaType === 'image' && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => applyMediaToSlide(item, 'background')}
                                    className="min-h-[30px] px-2 py-1 rounded-lg bg-white/6 hover:bg-white/15 text-[11px] text-slate-300 whitespace-nowrap"
                                  >
                                    Fondo
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      startEditingImageWithGemini(item.downloadUrl, item.name, item.name)
                                    }
                                    title="Editar esta imagen con Gemini manteniendo su contexto"
                                    className="min-h-[30px] px-2 py-1 rounded-lg bg-[#D4AF37]/15 hover:bg-[#D4AF37]/30 text-[11px] text-[#E5C158] whitespace-nowrap"
                                  >
                                    IA
                                  </button>
                                </>
                              )}
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {/* TAB 3: GEMINI AI IMAGE STUDIO */}
              {activeTab === 'gemini' && (() => {
                const activeSlideImg =
                  draft.mediaType === 'image' && draft.mediaUrl
                    ? draft.mediaUrl
                    : draft.backgroundImageUrl;
                const threadVersions = referenceImage
                  ? generatedHistory
                      .filter((g) => g.rootUrl === referenceImage.rootUrl)
                      .slice()
                      .reverse()
                  : [];
                const otherHistory = generatedHistory.filter(
                  (g) => !referenceImage || g.rootUrl !== referenceImage.rootUrl
                );

                return (
                  <form onSubmit={handleGenerateWithGemini} className="space-y-3.5">
                    {/* Compact 1-line Header */}
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <Wand2 className="w-4 h-4 text-[#D4AF37] shrink-0" />
                        <span className="text-sm font-semibold text-white truncate">
                          {referenceImage ? 'Editar imagen con IA' : 'Crear imagen con IA'}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {referenceImage && (
                          <button
                            type="button"
                            onClick={() => {
                              setReferenceImage(null);
                              setAiPrompt('');
                              setAiError(null);
                            }}
                            className="min-h-[34px] px-2.5 py-1 rounded-lg bg-white/8 hover:bg-white/15 text-xs font-medium text-slate-200 flex items-center gap-1 whitespace-nowrap"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                            <span>Nueva</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setShowAiOptions((v) => !v)}
                          className={`min-h-[34px] px-2.5 py-1 rounded-lg border text-xs font-medium flex items-center gap-1 whitespace-nowrap ${
                            showAiOptions
                              ? 'bg-[#D4AF37]/15 border-[#D4AF37]/50 text-[#E5C158]'
                              : 'bg-[#0B0D11] border-white/12 text-slate-300 hover:text-white'
                          }`}
                        >
                          <SlidersHorizontal className="w-3.5 h-3.5" />
                          <span>Ajustes</span>
                        </button>
                      </div>
                    </div>

                    {/* Collapsible Settings */}
                    {showAiOptions && (
                      <div className="grid grid-cols-3 gap-2 p-2.5 rounded-xl bg-[#0B0D11] border border-white/10">
                        <div>
                          <label className="block text-[11px] text-slate-400 mb-1">Estilo</label>
                          <select
                            value={aiStyle}
                            onChange={(e) => setAiStyle(e.target.value as typeof aiStyle)}
                            className="w-full min-h-[38px] px-2 py-1.5 rounded-lg bg-[#121620] border border-white/12 text-xs text-white"
                          >
                            <option value="cinematic">Fotografía</option>
                            <option value="minimalist">Minimalista</option>
                            <option value="oil_painting">Óleo</option>
                            <option value="illustration">Ilustración</option>
                          </select>
                        </div>
                        <div>
                          <label className="block text-[11px] text-slate-400 mb-1">Formato</label>
                          <select
                            value={aiAspectRatio}
                            onChange={(e) => setAiAspectRatio(e.target.value as typeof aiAspectRatio)}
                            className="w-full min-h-[38px] px-2 py-1.5 rounded-lg bg-[#121620] border border-white/12 text-xs text-white"
                          >
                            <option value="16:9">16:9</option>
                            <option value="4:3">4:3</option>
                            <option value="1:1">1:1</option>
                          </select>
                        </div>
                        <div>
                          <label className="block text-[11px] text-slate-400 mb-1">Calidad</label>
                          <select
                            value={aiQuality}
                            onChange={(e) => setAiQuality(e.target.value as typeof aiQuality)}
                            className="w-full min-h-[38px] px-2 py-1.5 rounded-lg bg-[#121620] border border-white/12 text-xs text-white"
                          >
                            <option value="standard">Rápida (Bajo costo)</option>
                            <option value="hd">Alta (Mayor costo)</option>
                          </select>
                        </div>
                      </div>
                    )}

                    {/* Active Image Preview & Version Thread (no scrolling needed) */}
                    {referenceImage ? (
                      <div className="rounded-xl bg-[#0B0D11] border border-[#D4AF37]/40 p-2.5 space-y-2.5">
                        <div className="aspect-video rounded-lg overflow-hidden bg-black relative">
                          <img
                            src={referenceImage.url}
                            alt={referenceImage.label}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover"
                          />
                          {aiGenerating && (
                            <div className="absolute inset-0 bg-black/60 backdrop-blur-[1px] flex flex-col items-center justify-center gap-2 text-xs text-[#E5C158] font-medium">
                              <Loader2 className="w-5 h-5 animate-spin" />
                              <span>Aplicando cambio...</span>
                            </div>
                          )}
                        </div>

                        <div className="grid grid-cols-2 gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              applyMediaToSlide(
                                {
                                  downloadUrl: referenceImage.url,
                                  mediaType: 'image',
                                  name: referenceImage.label || 'Imagen IA',
                                },
                                'media'
                              )
                            }
                            className="min-h-[38px] px-3 py-1.5 rounded-lg bg-[#D4AF37] text-[#0B0D11] text-xs font-semibold hover:bg-[#E5C158] whitespace-nowrap"
                          >
                            Usar en diapositiva
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              applyMediaToSlide(
                                {
                                  downloadUrl: referenceImage.url,
                                  mediaType: 'image',
                                  name: referenceImage.label || 'Fondo IA',
                                },
                                'background'
                              )
                            }
                            className="min-h-[38px] px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-medium text-white whitespace-nowrap"
                          >
                            Usar como fondo
                          </button>
                        </div>

                        {/* Version History Strip (v1, v2, v3...) */}
                        {threadVersions.length > 1 && (
                          <div className="flex items-center gap-1.5 overflow-x-auto pt-1 border-t border-white/10">
                            {threadVersions.map((ver, idx) => {
                              const isActive = ver.url === referenceImage.url;
                              return (
                                <button
                                  key={ver.id}
                                  type="button"
                                  onClick={() =>
                                    startEditingImageWithGemini(
                                      ver.url,
                                      ver.prompt,
                                      ver.prompt.slice(0, 70),
                                      ver.rootUrl,
                                      ver.historySteps
                                    )
                                  }
                                  title={ver.prompt}
                                  className={`relative w-14 aspect-video rounded-md overflow-hidden border shrink-0 transition-all ${
                                    isActive
                                      ? 'border-[#D4AF37] ring-1 ring-[#D4AF37]'
                                      : 'border-white/15 opacity-70 hover:opacity-100'
                                  }`}
                                >
                                  <img
                                    src={ver.url}
                                    alt={`Versión ${idx + 1}`}
                                    referrerPolicy="no-referrer"
                                    className="w-full h-full object-cover"
                                  />
                                  <span className="absolute bottom-0.5 right-0.5 px-1 rounded bg-black/75 text-[9px] font-semibold text-white">
                                    v{idx + 1}
                                  </span>
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    ) : (
                      activeSlideImg && (
                        <button
                          type="button"
                          onClick={() =>
                            startEditingImageWithGemini(
                              activeSlideImg,
                              draft.title || 'Imagen actual de la diapositiva',
                              draft.title || 'Imagen actual de la diapositiva'
                            )
                          }
                          className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-[#0B0D11] hover:bg-white/8 border border-white/12 text-xs text-slate-200 flex items-center justify-center gap-2 transition-colors"
                        >
                          <ImageIcon className="w-3.5 h-3.5 text-[#D4AF37] shrink-0" />
                          <span>Editar la imagen actual de esta diapositiva</span>
                        </button>
                      )
                    )}

                    {/* Prompt Input */}
                    <div>
                      <textarea
                        ref={aiPromptRef}
                        rows={2}
                        value={aiPrompt}
                        onChange={(e) => setAiPrompt(e.target.value)}
                        placeholder={
                          referenceImage
                            ? '¿Qué quieres cambiar en esta imagen? (Conserva personaje y estilo automáticamente)'
                            : 'Describe la imagen que deseas crear...'
                        }
                        className="w-full px-3.5 py-2.5 rounded-xl bg-[#0B0D11] border border-white/12 text-sm leading-relaxed text-white focus:outline-none focus:border-[#D4AF37]"
                      />
                    </div>

                    {/* 1-Click Quick Chips */}
                    <div className="flex flex-wrap gap-1.5">
                      {(referenceImage ? GEMINI_QUICK_EDITS : GEMINI_QUICK_IDEAS).map((item) => (
                        <button
                          key={item.label}
                          type="button"
                          onClick={() => setAiPrompt(item.prompt)}
                          className="px-2.5 py-1.5 rounded-lg bg-[#0B0D11] hover:bg-white/10 border border-white/10 text-[11px] text-slate-300 hover:text-white transition-colors"
                        >
                          {item.label}
                        </button>
                      ))}
                    </div>

                    {/* Daily Low-Cost Quota Counter (20/day max) */}
                    <div className="rounded-xl bg-[#0B0D11] border border-white/10 px-3 py-2 space-y-1.5">
                      <div className="flex items-center justify-between gap-2 text-[11px]">
                        <span className="text-slate-300 font-medium">
                          Modo bajo costo · Límite diario
                        </span>
                        <span
                          className={`font-semibold tabular-nums ${
                            imageQuota.remainingToday <= 0 ? 'text-red-300' : 'text-[#E5C158]'
                          }`}
                        >
                          {imageQuota.usedToday} / {imageQuota.dailyLimit} imágenes hoy
                        </span>
                      </div>
                      <div className="w-full h-1.5 rounded-full bg-white/10 overflow-hidden">
                        <div
                          className={`h-full transition-all duration-300 ${
                            imageQuota.remainingToday <= 0 ? 'bg-red-400' : 'bg-[#D4AF37]'
                          }`}
                          style={{
                            width: `${Math.min(
                              100,
                              Math.round((imageQuota.usedToday / Math.max(1, imageQuota.dailyLimit)) * 100)
                            )}%`,
                          }}
                        />
                      </div>
                    </div>

                    <button
                      type="submit"
                      disabled={aiGenerating || !aiPrompt.trim() || imageQuota.remainingToday <= 0}
                      className="w-full min-h-[46px] px-4 py-2.5 rounded-xl bg-[#D4AF37] text-[#0B0D11] text-sm font-semibold flex items-center justify-center gap-2 hover:bg-[#E5C158] disabled:opacity-50"
                    >
                      {aiGenerating ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" />
                          <span>
                            {referenceImage ? 'Aplicando cambio...' : 'Creando imagen...'}
                          </span>
                        </>
                      ) : imageQuota.remainingToday <= 0 ? (
                        <span>Límite diario alcanzado ({imageQuota.dailyLimit}/{imageQuota.dailyLimit})</span>
                      ) : (
                        <>
                          <Sparkles className="w-4 h-4" />
                          <span>{referenceImage ? 'Aplicar cambio' : 'Crear imagen'}</span>
                        </>
                      )}
                    </button>

                    {aiError && (
                      <div className="bg-red-500/12 border border-red-500/35 rounded-xl p-3 text-xs text-red-200 leading-relaxed">
                        {aiError}
                      </div>
                    )}

                    {/* Compact strip of previous images from other prompts */}
                    {otherHistory.length > 0 && (
                      <div className="pt-2 border-t border-white/10 space-y-2">
                        <span className="block text-[11px] font-medium text-slate-400">
                          Creaciones anteriores (clic para editar o aplicar)
                        </span>
                        <div className="grid grid-cols-3 gap-2">
                          {otherHistory.slice(0, 6).map((item) => (
                            <button
                              key={item.id}
                              type="button"
                              onClick={() =>
                                startEditingImageWithGemini(
                                  item.url,
                                  item.prompt,
                                  item.prompt.slice(0, 70),
                                  item.rootUrl,
                                  item.historySteps
                                )
                              }
                              title={item.prompt}
                              className="aspect-video rounded-lg overflow-hidden bg-black border border-white/12 hover:border-[#D4AF37] transition-colors"
                            >
                              <img
                                src={item.url}
                                alt={item.prompt}
                                referrerPolicy="no-referrer"
                                className="w-full h-full object-cover"
                              />
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </form>
                );
              })()}

              {/* TAB 4: TYPOGRAPHY, COLORS & TRANSITIONS */}
              {activeTab === 'style' && (
                <div className="space-y-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1.5">
                      Diseño predeterminado
                    </label>
                    <select
                      value={draft.template}
                      onChange={(e) => {
                        const tpl = e.target.value as SlideTemplate;
                        patchDraft({
                          template: tpl,
                          mediaType: tpl === 'fullscreen_video' ? 'video' : draft.mediaType,
                        });
                      }}
                      className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-[#0B0D11] border border-white/12 text-sm leading-normal text-white focus:outline-none focus:border-[#D4AF37]"
                    >
                      {SLIDE_TEMPLATES.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-300 mb-1.5">
                        Tipografía
                      </label>
                      <select
                        value={draft.fontFamily}
                        onChange={(e) => patchDraft({ fontFamily: e.target.value })}
                        className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-[#0B0D11] border border-white/12 text-sm leading-normal text-white"
                      >
                        <option value="sans">Moderna (Plus Jakarta)</option>
                        <option value="serif">Editorial (Cormorant)</option>
                        <option value="mono">Monoespacio</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-300 mb-1.5">
                        Tamaño de letra
                      </label>
                      <select
                        value={draft.fontSize}
                        onChange={(e) => patchDraft({ fontSize: e.target.value as SlideFontSize })}
                        className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-[#0B0D11] border border-white/12 text-sm leading-normal text-white"
                      >
                        <option value="sm">Pequeño</option>
                        <option value="md">Mediano</option>
                        <option value="lg">Grande</option>
                        <option value="xl">Extra Grande</option>
                      </select>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1.5">
                      Efecto de transición
                    </label>
                    <select
                      value={draft.transition}
                      onChange={(e) => patchDraft({ transition: e.target.value as SlideTransition })}
                      className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-[#0B0D11] border border-white/12 text-sm leading-normal text-white"
                    >
                      <option value="fade">Desvanecimiento suave</option>
                      <option value="slide">Deslizamiento</option>
                      <option value="zoom">Acercamiento</option>
                      <option value="none">Sin transición</option>
                    </select>
                  </div>

                  <div className="pt-2 border-t border-white/10 space-y-2.5">
                    <label className="block text-xs font-medium text-slate-300">
                      Color de fondo sólido
                    </label>
                    <div className="flex flex-wrap items-center gap-2">
                      {PRESET_COLORS.map((hex) => (
                        <button
                          key={hex}
                          type="button"
                          onClick={() =>
                            patchDraft({
                              backgroundColor: hex,
                              textColor: hex === '#F8FAFC' ? '#0B0D11' : '#F8FAFC',
                            })
                          }
                          style={{ backgroundColor: hex }}
                          className={`w-8 h-8 rounded-lg border ${
                            draft.backgroundColor === hex
                              ? 'border-[#D4AF37] ring-2 ring-[#D4AF37]/40'
                              : 'border-white/20'
                          }`}
                          aria-label={`Fondo ${hex}`}
                        />
                      ))}
                    </div>
                  </div>

                  <div className="pt-2 border-t border-white/10 space-y-2.5">
                    <label className="block text-xs font-medium text-slate-300">
                      Color de texto
                    </label>
                    <div className="flex flex-wrap items-center gap-2">
                      {TEXT_COLORS.map((c) => (
                        <button
                          key={c.hex}
                          type="button"
                          onClick={() => patchDraft({ textColor: c.hex })}
                          className={`min-h-[36px] px-3 py-1.5 rounded-lg border text-xs font-medium flex items-center gap-2 ${
                            draft.textColor === c.hex
                              ? 'border-[#D4AF37] bg-[#D4AF37]/15 text-white'
                              : 'border-white/12 bg-[#0B0D11] text-slate-300'
                          }`}
                        >
                          <span
                            className="w-3.5 h-3.5 rounded-full border border-white/25"
                            style={{ backgroundColor: c.hex }}
                          />
                          <span>{c.label}</span>
                        </button>
                      ))}
                      <label className="min-h-[36px] px-3 py-1.5 rounded-lg border border-white/12 bg-[#0B0D11] text-xs text-slate-300 flex items-center gap-2 cursor-pointer">
                        <input
                          type="color"
                          value={draft.textColor}
                          onChange={(e) => patchDraft({ textColor: e.target.value })}
                          className="w-5 h-5 rounded bg-transparent cursor-pointer border-0"
                        />
                        <span className="font-mono-ui">{draft.textColor}</span>
                      </label>
                    </div>
                  </div>

                  <div className="pt-2 border-t border-white/10 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-medium text-slate-300">
                        Fondos rápidos 16:9
                      </span>
                      {draft.backgroundImageUrl && (
                        <button
                          type="button"
                          onClick={() => patchDraft({ backgroundImageUrl: '' })}
                          className="text-xs text-red-300 hover:underline"
                        >
                          Quitar fondo actual
                        </button>
                      )}
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      {BUILTIN_LIBRARY_ASSETS.filter((a) => a.mediaType === 'image')
                        .slice(0, 6)
                        .map((bg) => (
                          <button
                            key={bg.id}
                            type="button"
                            onClick={() =>
                              applyMediaToSlide(
                                {
                                  downloadUrl: bg.downloadUrl,
                                  mediaType: 'image',
                                  name: bg.name,
                                },
                                'background'
                              )
                            }
                            className={`aspect-video rounded-lg overflow-hidden border transition-all ${
                              draft.backgroundImageUrl === bg.downloadUrl
                                ? 'border-[#D4AF37] ring-2 ring-[#D4AF37]/40'
                                : 'border-white/10 hover:border-white/30'
                            }`}
                          >
                            <img
                              src={bg.downloadUrl}
                              alt={bg.name}
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover"
                            />
                          </button>
                        ))}
                    </div>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>

      {/* Template Picker Modal */}
      {showTemplateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4">
          <div className="w-full max-w-2xl bg-[#12161E] border border-white/12 rounded-2xl p-6 space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Layers className="w-5 h-5 text-[#D4AF37]" />
                <h3 className="font-display text-2xl font-semibold text-white">
                  Elegir diseño de diapositiva
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowTemplateModal(false)}
                className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-white/10"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {SLIDE_TEMPLATES.map((tpl) => (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={async () => {
                    await onAddSlide(tpl.id);
                    setShowTemplateModal(false);
                  }}
                  className="text-left p-4 rounded-xl bg-[#0B0D11] border border-white/10 hover:border-[#D4AF37] transition-colors space-y-1.5"
                >
                  <p className="text-sm font-semibold text-white">{tpl.label}</p>
                  <p className="text-xs text-slate-400">{tpl.description}</p>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Fullscreen Preview Modal */}
      {showFullscreenPreview && draft && (
        <div
          className="fixed inset-0 z-50 bg-black flex flex-col items-center justify-center p-4"
          onClick={() => setShowFullscreenPreview(false)}
        >
          <button
            type="button"
            onClick={() => setShowFullscreenPreview(false)}
            className="fixed top-4 right-4 z-50 px-4 py-2 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-semibold text-white"
          >
            Cerrar previsualización
          </button>
          <div className="w-full max-w-6xl" onClick={(e) => e.stopPropagation()}>
            <SlideCanvas slide={draft} />
          </div>
        </div>
      )}
    </div>
  );
};
