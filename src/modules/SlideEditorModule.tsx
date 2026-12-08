import React, { useEffect, useRef, useState } from 'react';
import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { getDownloadURL, ref, uploadBytesResumable } from 'firebase/storage';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  ArrowDown,
  ArrowLeftRight,
  ArrowUp,
  Bold,
  BookOpen,
  BringToFront,
  ChevronLeft,
  ChevronRight,
  Copy,
  Eye,
  Film,
  Grid,
  Image as ImageIcon,
  Italic,
  Layers,
  Loader2,
  Lock,
  Monitor,
  Move,
  Palette,
  Play,
  Plus,
  Redo2,
  RotateCcw,
  RotateCw,
  Search,
  SendToBack,
  SlidersHorizontal,
  Sparkles,
  Sun,
  Trash2,
  Type as TypeIcon,
  Undo2,
  Unlock,
  Upload,
  Video,
  Wand2,
  X,
} from 'lucide-react';
import { PreacherCabinPanel } from '../components/PreacherCabinPanel';
import { QuickBiblePickerModal } from '../components/QuickBiblePickerModal';
import { SelectedCanvasElement, SlideCanvas } from '../components/SlideCanvas';
import { db, generateSafeId, storage } from '../firebase';
import {
  BUILTIN_LIBRARY_ASSETS,
  MediaItem,
  Presentation,
  ProjectionSession,
  SLIDE_TEMPLATES,
  Slide,
  SlideDesignConfig,
  SlideFontSize,
  SlideLightingEffect,
  SlideMediaFilter,
  SlideSpeakerCabin,
  SlideStylePreset,
  SlideTemplate,
  SlideTextPosition,
  SlideTransition,
} from '../types';

interface SlideEditorModuleProps {
  ownerId: string;
  presentation: Presentation | null;
  presentations: Presentation[];
  slides: Slide[];
  mediaItems: MediaItem[];
  activeSession?: ProjectionSession | null;
  activeSessionPin?: string | null;
  onSelectPresentation: (id: string) => void;
  onUpdatePresentation?: (id: string, data: Partial<Presentation>) => Promise<void>;
  onAddSlide: (template: SlideTemplate, customFields?: Partial<Slide>) => Promise<void>;
  onUpdateSlide: (slideId: string, patch: Partial<Slide>) => Promise<void>;
  onDuplicateSlide: (slide: Slide) => Promise<void>;
  onDeleteSlide: (slideId: string) => Promise<void>;
  onReorderSlides: (orderedIds: string[]) => Promise<void>;
  onUpdateActiveSession?: (patch: Record<string, unknown>) => Promise<void>;
  onOpenBiblePicker: () => void;
  onOpenMediaPicker: () => void;
  onOpenPreacherView?: () => void;
  onStartProjection: (presentationId: string) => void;
  onShowNotice?: (msg: string) => void;
}

type CentralEditorTab = 'text' | 'media' | 'styles' | 'layers' | 'backgrounds' | 'ai';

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
  monthlyBudgetClp: number;
  estimatedSpentClp: number;
  remainingBudgetClp: number;
  imagesCount: number;
  estimatedMaxImagesRemaining: number;
  month?: string;
}

interface CompositionSuggestion {
  name: string;
  rationale: string;
  template: SlideTemplate;
  stylePreset: SlideStylePreset;
  textPosition: SlideTextPosition;
  suggestedImagePrompt: string;
}

interface GeneratedBiblicalSlide {
  template: SlideTemplate;
  title: string;
  subtitle?: string;
  body?: string;
  scriptureRef?: string;
  scriptureText?: string;
}

const formatClp = (amount: number) =>
  `$${new Intl.NumberFormat('es-CL').format(Math.max(0, Math.round(amount)))} CLP`;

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

const GRADIENT_PRESETS: { id: string; label: string; value: string }[] = [
  { id: 'none', label: 'Sin degradado', value: '' },
  { id: 'graphite', label: 'Grafito Real', value: 'linear-gradient(135deg, #0B0D11 0%, #1F2937 100%)' },
  { id: 'gold-night', label: 'Dorado Nocturno', value: 'linear-gradient(135deg, #0B0D11 0%, #2D220A 65%, #111827 100%)' },
  { id: 'sanctuary-blue', label: 'Azul Santuario', value: 'linear-gradient(145deg, #090D16 0%, #172554 55%, #0F172A 100%)' },
  { id: 'warm-dawn', label: 'Alba Cálida', value: 'linear-gradient(135deg, #1C1917 0%, #451A03 55%, #0B0D11 100%)' },
  { id: 'deep-olive', label: 'Oliva Profundo', value: 'linear-gradient(145deg, #09110D 0%, #143326 60%, #0B0D11 100%)' },
  { id: 'royal-burgundy', label: 'Borgoña Solemne', value: 'linear-gradient(135deg, #12080A 0%, #3F0F19 60%, #0B0D11 100%)' },
  { id: 'luminous-ivory', label: 'Marfil Luminoso', value: 'linear-gradient(135deg, #F8FAFC 0%, #E2E8F0 100%)' },
];

const LIGHTING_EFFECTS: { id: SlideLightingEffect; label: string }[] = [
  { id: 'none', label: 'Sin efecto' },
  { id: 'golden_rays', label: 'Rayos dorados' },
  { id: 'spotlight', label: 'Foco central' },
  { id: 'vignette', label: 'Viñeta suave' },
  { id: 'warm_glow', label: 'Resplandor cálido' },
  { id: 'soft_duotone', label: 'Luz ambiental' },
];

const MEDIA_FILTERS: { id: SlideMediaFilter; label: string }[] = [
  { id: 'none', label: 'Original' },
  { id: 'cinematic', label: 'Cinematográfico' },
  { id: 'warm', label: 'Cálido' },
  { id: 'bw', label: 'Blanco y Negro' },
  { id: 'sepia', label: 'Sepia' },
  { id: 'dramatic', label: 'Dramático' },
];

const STYLE_PRESETS: {
  id: SlideStylePreset;
  label: string;
  description: string;
  previewBg: string;
  previewAccent: string;
  patch: Partial<Slide>;
  designPatch: Partial<SlideDesignConfig>;
}[] = [
  {
    id: 'cinematic',
    label: 'Cinematográfico',
    description: 'Alto contraste con rayos cálidos y sombra profunda',
    previewBg: 'linear-gradient(135deg, #0B0D11 0%, #1F2430 100%)',
    previewAccent: '#E5C158',
    patch: { backgroundColor: '#0B0D11', textColor: '#F8FAFC', fontFamily: 'sans' },
    designPatch: {
      stylePreset: 'cinematic',
      backgroundGradient: 'linear-gradient(135deg, #0B0D11 0%, #1E2430 100%)',
      lightingEffect: 'golden_rays',
      textShadow: 'strong',
      mediaFilter: 'cinematic',
      bold: true,
    },
  },
  {
    id: 'biblical',
    label: 'Bíblico',
    description: 'Serif editorial clásico con tonos pergamino y oro',
    previewBg: 'linear-gradient(135deg, #1C1917 0%, #3A2611 100%)',
    previewAccent: '#D4AF37',
    patch: { backgroundColor: '#1C1917', textColor: '#F8FAFC', fontFamily: 'serif' },
    designPatch: {
      stylePreset: 'biblical',
      backgroundGradient: 'linear-gradient(135deg, #1C1917 0%, #3B2814 100%)',
      lightingEffect: 'warm_glow',
      textShadow: 'soft',
      mediaFilter: 'warm',
      italic: false,
    },
  },
  {
    id: 'minimalist',
    label: 'Minimalista',
    description: 'Fondo grafito puro y tipografía limpia sin distracciones',
    previewBg: '#0B0D11',
    previewAccent: '#CBD5E1',
    patch: { backgroundColor: '#0B0D11', textColor: '#F8FAFC', fontFamily: 'sans' },
    designPatch: {
      stylePreset: 'minimalist',
      backgroundGradient: '',
      lightingEffect: 'none',
      textShadow: 'none',
      textOutline: 'none',
      mediaFilter: 'none',
      bold: false,
    },
  },
  {
    id: 'elegant',
    label: 'Elegante',
    description: 'Azul nocturno solemne con foco central y letras doradas',
    previewBg: 'linear-gradient(145deg, #090D16 0%, #172554 100%)',
    previewAccent: '#E5C158',
    patch: { backgroundColor: '#0F172A', textColor: '#E5C158', fontFamily: 'serif' },
    designPatch: {
      stylePreset: 'elegant',
      backgroundGradient: 'linear-gradient(145deg, #090D16 0%, #172554 100%)',
      lightingEffect: 'spotlight',
      textShadow: 'soft',
      mediaFilter: 'cinematic',
    },
  },
  {
    id: 'modern',
    label: 'Moderno',
    description: 'Estética contemporánea limpia con espaciado amplio',
    previewBg: 'linear-gradient(135deg, #111827 0%, #1E293B 100%)',
    previewAccent: '#F8FAFC',
    patch: { backgroundColor: '#111827', textColor: '#F8FAFC', fontFamily: 'sans' },
    designPatch: {
      stylePreset: 'modern',
      backgroundGradient: 'linear-gradient(135deg, #111827 0%, #1E293B 100%)',
      lightingEffect: 'soft_duotone',
      textSpacing: 'wide',
      textShadow: 'soft',
      bold: true,
    },
  },
  {
    id: 'inspirational',
    label: 'Inspiracional',
    description: 'Resplandor dorado suave ideal para llamados y citas',
    previewBg: 'linear-gradient(135deg, #0B0D11 0%, #422006 100%)',
    previewAccent: '#E5C158',
    patch: { backgroundColor: '#1C1917', textColor: '#F8FAFC', fontFamily: 'serif' },
    designPatch: {
      stylePreset: 'inspirational',
      backgroundGradient: 'linear-gradient(135deg, #0B0D11 0%, #422006 100%)',
      lightingEffect: 'golden_rays',
      textShadow: 'strong',
      italic: true,
    },
  },
  {
    id: 'dark',
    label: 'Oscuro',
    description: 'Máxima legibilidad en auditorios con proyección brillante',
    previewBg: '#050608',
    previewAccent: '#D4AF37',
    patch: { backgroundColor: '#050608', textColor: '#F8FAFC', fontFamily: 'sans' },
    designPatch: {
      stylePreset: 'dark',
      backgroundGradient: '',
      lightingEffect: 'vignette',
      textShadow: 'strong',
      mediaFilter: 'dramatic',
    },
  },
  {
    id: 'luminous',
    label: 'Luminoso',
    description: 'Fondo claro de alto contraste con texto grafito oscuro',
    previewBg: 'linear-gradient(135deg, #F8FAFC 0%, #E2E8F0 100%)',
    previewAccent: '#0B0D11',
    patch: { backgroundColor: '#F8FAFC', textColor: '#0B0D11', fontFamily: 'serif' },
    designPatch: {
      stylePreset: 'luminous',
      backgroundGradient: 'linear-gradient(135deg, #F8FAFC 0%, #E2E8F0 100%)',
      lightingEffect: 'none',
      textShadow: 'none',
      textOutline: 'none',
    },
  },
];

const TEXT_POSITION_GRID: {
  id: SlideTextPosition;
  label: string;
  shortLabel: string;
  dotAlign: string;
}[] = [
  { id: 'top-left', label: 'Arriba izquierda', shortLabel: 'Arr. izq.', dotAlign: 'items-start justify-start' },
  { id: 'top-center', label: 'Arriba centro', shortLabel: 'Arriba', dotAlign: 'items-start justify-center' },
  { id: 'top-right', label: 'Arriba derecha', shortLabel: 'Arr. der.', dotAlign: 'items-start justify-end' },
  { id: 'middle-left', label: 'Centro izquierda', shortLabel: 'Izquierda', dotAlign: 'items-center justify-start' },
  { id: 'center', label: 'Centro exacto', shortLabel: 'Centro', dotAlign: 'items-center justify-center' },
  { id: 'middle-right', label: 'Centro derecha', shortLabel: 'Derecha', dotAlign: 'items-center justify-end' },
  { id: 'bottom-left', label: 'Abajo izquierda', shortLabel: 'Ab. izq.', dotAlign: 'items-end justify-start' },
  { id: 'bottom-center', label: 'Abajo centro', shortLabel: 'Abajo', dotAlign: 'items-end justify-center' },
  { id: 'bottom-right', label: 'Abajo derecha', shortLabel: 'Ab. der.', dotAlign: 'items-end justify-end' },
];

const getDefaultTextPosition = (template: SlideTemplate): SlideTextPosition => {
  if (template === 'explanatory_text' || template === 'image_with_text') return 'middle-left';
  if (template === 'fullscreen_photo') return 'bottom-left';
  return 'center';
};

const isLikelyImageUrl = (url: string) =>
  /\.(jpg|jpeg|png|webp|gif|avif)(\?|$)/i.test(url) || url.startsWith('data:image/');

const isLikelyVideoUrl = (url: string) =>
  /\.(mp4|webm|mov|m4v)(\?|$)/i.test(url) || url.startsWith('data:video/');

const resolveMediaTypeForTemplate = (
  tpl: SlideTemplate,
  mediaUrl: string,
  currentType: Slide['mediaType']
): Slide['mediaType'] => {
  if (!mediaUrl.trim()) return 'none';
  if (isLikelyVideoUrl(mediaUrl)) return 'video';
  if (isLikelyImageUrl(mediaUrl)) return 'image';
  if (tpl === 'fullscreen_video') return 'video';
  return currentType === 'none' ? 'image' : currentType;
};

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
  activeSession = null,
  activeSessionPin = null,
  onSelectPresentation,
  onUpdatePresentation,
  onAddSlide,
  onUpdateSlide,
  onDuplicateSlide,
  onDeleteSlide,
  onReorderSlides,
  onUpdateActiveSession,
  onOpenBiblePicker,
  onOpenMediaPicker,
  onOpenPreacherView,
  onStartProjection,
  onShowNotice,
}) => {
  const deviceUploadRef = useRef<HTMLInputElement | null>(null);
  const aiPromptRef = useRef<HTMLTextAreaElement | null>(null);

  const [selectedSlideId, setSelectedSlideId] = useState<string | null>(null);
  const [draft, setDraft] = useState<Slide | null>(null);
  const [dirty, setDirty] = useState(false);
  const [draggedId, setDraggedId] = useState<string | null>(null);

  // Direct Visual Canvas state
  const [activeTab, setActiveTab] = useState<CentralEditorTab>('text');
  const [selectedElement, setSelectedElement] = useState<SelectedCanvasElement>('text');
  const [layerFocus, setLayerFocus] = useState<'text' | 'media' | 'background'>('text');
  const [showGrid, setShowGrid] = useState(false);
  const [mobileWorkspaceView, setMobileWorkspaceView] = useState<'cabin' | 'editor'>('editor');

  // Undo / Redo history per slide
  const [undoStack, setUndoStack] = useState<Slide[]>([]);
  const [redoStack, setRedoStack] = useState<Slide[]>([]);

  const [showTemplateModal, setShowTemplateModal] = useState(false);
  const [showFullscreenPreview, setShowFullscreenPreview] = useState(false);
  const [showQuickBibleModal, setShowQuickBibleModal] = useState(false);

  // Gallery & Video controls
  const [gallerySearch, setGallerySearch] = useState('');
  const [galleryFilter, setGalleryFilter] = useState<'all' | 'image' | 'video' | 'background'>('all');
  const [uploadTarget, setUploadTarget] = useState<'media' | 'background' | 'bgVideo'>('media');
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);

  // Gemini AI Image & Composition Studio state
  const [aiMode, setAiMode] = useState<'images' | 'compositions' | 'biblical_slides'>('images');
  const [aiPrompt, setAiPrompt] = useState('');
  const [aiStyle, setAiStyle] = useState<'cinematic' | 'oil_painting' | 'minimalist' | 'illustration'>('cinematic');
  const [aiAspectRatio, setAiAspectRatio] = useState<'16:9' | '4:3' | '1:1'>('16:9');
  const [aiQuality, setAiQuality] = useState<'standard' | 'hd'>('standard');
  const [aiTargetSlot, setAiTargetSlot] = useState<'media' | 'background'>('background');
  const [showAiOptions, setShowAiOptions] = useState(false);
  const [aiGenerating, setAiGenerating] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [referenceImage, setReferenceImage] = useState<ReferenceImageContext | null>(null);
  const [generatedHistory, setGeneratedHistory] = useState<GeneratedImageRecord[]>([]);
  const [imageQuota, setImageQuota] = useState<ImageQuotaStatus>({
    monthlyBudgetClp: 50000,
    estimatedSpentClp: 0,
    remainingBudgetClp: 50000,
    imagesCount: 0,
    estimatedMaxImagesRemaining: 1250,
  });

  // AI Composition & Biblical Slide Designer state
  const [compositionLoading, setCompositionLoading] = useState(false);
  const [compositionSuggestions, setCompositionSuggestions] = useState<CompositionSuggestion[]>([]);
  const [biblicalInput, setBiblicalInput] = useState('');
  const [biblicalLoading, setBiblicalLoading] = useState(false);
  const [biblicalSlidesResult, setBiblicalSlidesResult] = useState<GeneratedBiblicalSlide[]>([]);

  const sortedSlides = [...slides].sort((a, b) => a.order - b.order);
  const activeSlideIndex = sortedSlides.findIndex((s) => s.id === (selectedSlideId || sortedSlides[0]?.id));
  const activeSlide = activeSlideIndex >= 0 ? sortedSlides[activeSlideIndex] : sortedSlides[0] || null;

  useEffect(() => {
    let active = true;
    fetch('/api/gemini/image-quota')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!active || !data || typeof data.monthlyBudgetClp !== 'number') return;
        setImageQuota({
          monthlyBudgetClp: data.monthlyBudgetClp,
          estimatedSpentClp: Number(data.estimatedSpentClp || 0),
          remainingBudgetClp: Number(data.remainingBudgetClp ?? data.monthlyBudgetClp),
          imagesCount: Number(data.imagesCount || 0),
          estimatedMaxImagesRemaining: Number(data.estimatedMaxImagesRemaining || 0),
          month: data.month,
        });
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [activeTab]);

  const prevSlideIdsRef = useRef<string[]>([]);

  useEffect(() => {
    const currentIds = sortedSlides.map((s) => s.id);
    const prevIds = prevSlideIdsRef.current;
    if (prevIds.length > 0 && currentIds.length > prevIds.length) {
      const addedId = currentIds.find((id) => !prevIds.includes(id));
      if (addedId) {
        setSelectedSlideId(addedId);
      }
    }
    prevSlideIdsRef.current = currentIds;
  }, [slides]);

  useEffect(() => {
    if (activeSlide) {
      setSelectedSlideId(activeSlide.id);
      setDraft(activeSlide);
      setDirty(false);
      setUndoStack([]);
      setRedoStack([]);
    } else {
      setDraft(null);
      setDirty(false);
      setUndoStack([]);
      setRedoStack([]);
    }
  }, [activeSlide?.id, presentation?.id]);

  useEffect(() => {
    if (activeSlide && !dirty && draft && draft.id === activeSlide.id) {
      if (
        draft.scriptureRef !== activeSlide.scriptureRef ||
        draft.scriptureText !== activeSlide.scriptureText ||
        draft.title !== activeSlide.title ||
        draft.body !== activeSlide.body
      ) {
        setDraft(activeSlide);
      }
    }
  }, [activeSlide, dirty]);

  // Follow real-time slide changes triggered from the preacher's phone or tablet
  useEffect(() => {
    if (
      dirty ||
      !activeSession ||
      activeSession.status !== 'active' ||
      !presentation ||
      activeSession.presentationId !== presentation.id
    ) {
      return;
    }
    const target = sortedSlides[activeSession.currentSlideIndex];
    if (target && target.id !== selectedSlideId) {
      setSelectedSlideId(target.id);
    }
  }, [activeSession?.currentSlideIndex, activeSession?.status, activeSession?.presentationId, presentation?.id]);

  // Auto-save slide edits after 750ms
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
        textPosition: draft.textPosition || getDefaultTextPosition(draft.template),
        textOffsetX: Math.round(Math.max(-45, Math.min(45, draft.textOffsetX ?? 0))),
        textOffsetY: Math.round(Math.max(-45, Math.min(45, draft.textOffsetY ?? 0))),
        design: draft.design || {},
        speakerCabin: draft.speakerCabin || {},
      });
      setDirty(false);
    }, 750);
    return () => window.clearTimeout(timer);
  }, [dirty, draft, onUpdateSlide]);

  const patchDraft = (patch: Partial<Slide>) => {
    setDraft((prev) => {
      if (!prev) return prev;
      setUndoStack((hist) => [...hist.slice(-24), prev]);
      setRedoStack([]);
      return { ...prev, ...patch };
    });
    setDirty(true);
  };

  const patchDesign = (designPatch: Partial<SlideDesignConfig>) => {
    setDraft((prev) => {
      if (!prev) return prev;
      setUndoStack((hist) => [...hist.slice(-24), prev]);
      setRedoStack([]);
      return {
        ...prev,
        design: { ...(prev.design || {}), ...designPatch },
      };
    });
    setDirty(true);
  };

  const patchSpeakerCabin = (cabinPatch: Partial<SlideSpeakerCabin>) => {
    setDraft((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        speakerCabin: { ...(prev.speakerCabin || {}), ...cabinPatch },
      };
    });
    setDirty(true);
  };

  const handleUndo = () => {
    if (undoStack.length === 0 || !draft) return;
    const previous = undoStack[undoStack.length - 1];
    setUndoStack((hist) => hist.slice(0, -1));
    setRedoStack((hist) => [...hist, draft]);
    setDraft(previous);
    setDirty(true);
  };

  const handleRedo = () => {
    if (redoStack.length === 0 || !draft) return;
    const next = redoStack[redoStack.length - 1];
    setRedoStack((hist) => hist.slice(0, -1));
    setUndoStack((hist) => [...hist, draft]);
    setDraft(next);
    setDirty(true);
  };

  const handleSelectCanvasElement = (el: SelectedCanvasElement) => {
    setSelectedElement(el);
    if (el === 'text') {
      setLayerFocus('text');
      if (activeTab === 'media' || activeTab === 'backgrounds') setActiveTab('text');
    } else if (el === 'media') {
      setLayerFocus('media');
      if (activeTab === 'text' || activeTab === 'backgrounds') setActiveTab('media');
    } else if (el === 'background') {
      setLayerFocus('background');
      if (activeTab === 'text' || activeTab === 'media') setActiveTab('backgrounds');
    }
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

  const handleSwapSlideImages = () => {
    if (!draft || draft.mediaType !== 'image' || !draft.mediaUrl || !draft.backgroundImageUrl) return;
    patchDraft({
      mediaUrl: draft.backgroundImageUrl,
      mediaType: 'image',
      backgroundImageUrl: draft.mediaUrl,
    });
    onShowNotice?.('Se intercambiaron la imagen principal y la imagen de fondo.');
  };

  const applyMediaToSlide = (
    item: Pick<MediaItem, 'downloadUrl' | 'mediaType' | 'name'>,
    role: 'media' | 'background' | 'bgVideo'
  ) => {
    if (!draft) return;
    if (role === 'bgVideo' && item.mediaType === 'video') {
      const nextTemplate =
        draft.template === 'fullscreen_photo' || draft.template === 'fullscreen_video'
          ? 'conference_title'
          : draft.template;
      patchDraft({
        template: nextTemplate,
        design: { ...(draft.design || {}), backgroundVideoUrl: item.downloadUrl },
      });
      onShowNotice?.(`Video de fondo aplicado: ${item.name}`);
      return;
    }

    if (role === 'background' && item.mediaType === 'image') {
      const nextTemplate =
        draft.template === 'fullscreen_photo' || draft.template === 'fullscreen_video'
          ? 'conference_title'
          : draft.template;
      patchDraft({
        backgroundImageUrl: item.downloadUrl,
        template: nextTemplate,
        design: { ...(draft.design || {}), backgroundVideoUrl: '' },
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

      const resolvedRole = isVideo
        ? uploadTarget === 'bgVideo'
          ? 'bgVideo'
          : 'media'
        : uploadTarget === 'bgVideo'
        ? 'background'
        : uploadTarget;
      applyMediaToSlide(
        {
          downloadUrl,
          mediaType: isVideo ? 'video' : 'image',
          name: file.name,
        },
        resolvedRole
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
    setAiMode('images');
    setActiveTab('ai');
    setAiPrompt('');
    setAiError(null);
    window.setTimeout(() => {
      aiPromptRef.current?.focus();
    }, 60);
  };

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
      if (data?.quota && typeof data.quota.monthlyBudgetClp === 'number') {
        setImageQuota({
          monthlyBudgetClp: data.quota.monthlyBudgetClp,
          estimatedSpentClp: Number(data.quota.estimatedSpentClp || 0),
          remainingBudgetClp: Number(data.quota.remainingBudgetClp ?? 0),
          imagesCount: Number(data.quota.imagesCount || 0),
          estimatedMaxImagesRemaining: Number(data.quota.estimatedMaxImagesRemaining || 0),
          month: data.quota.month,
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

      setAiPrompt('');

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

  const handleSuggestCompositions = async () => {
    if (!draft) return;
    setAiError(null);
    setCompositionLoading(true);
    try {
      const resp = await fetch('/api/gemini/sermon-assistant', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'suggest_composition',
          topic: draft.title || presentation?.title || '',
          scripture: draft.scriptureRef || presentation?.mainScripture || '',
          sermonText: draft.body || draft.scriptureText || presentation?.centralTheme || '',
        }),
      });
      const data = await resp.json();
      if (!resp.ok || !data?.result?.suggestions) {
        throw new Error(data.error || 'No se pudieron obtener sugerencias de composición.');
      }
      setCompositionSuggestions(data.result.suggestions);
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Error al consultar composiciones IA.');
    } finally {
      setCompositionLoading(false);
    }
  };

  const applyCompositionSuggestion = (s: CompositionSuggestion) => {
    if (!draft) return;
    const preset = STYLE_PRESETS.find((p) => p.id === s.stylePreset) || STYLE_PRESETS[0];
    patchDraft({
      template: s.template,
      textPosition: s.textPosition,
      textOffsetX: 0,
      textOffsetY: 0,
      ...preset.patch,
      design: { ...(draft.design || {}), ...preset.designPatch },
    });
    onShowNotice?.(`Composición "${s.name}" aplicada.`);
  };

  const handleDesignFromBiblicalContent = async (e: React.FormEvent) => {
    e.preventDefault();
    const content = biblicalInput.trim();
    if (!content) return;
    setAiError(null);
    setBiblicalLoading(true);
    try {
      const resp = await fetch('/api/gemini/sermon-assistant', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'convert_to_slides',
          sermonText: content,
        }),
      });
      const data = await resp.json();
      if (!resp.ok || !data?.result?.slides) {
        throw new Error(data.error || 'No se pudieron diseñar diapositivas desde el contenido.');
      }
      setBiblicalSlidesResult(data.result.slides);
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Error al diseñar diapositivas con IA.');
    } finally {
      setBiblicalLoading(false);
    }
  };

  const handleInsertGeneratedBiblicalSlides = async () => {
    if (biblicalSlidesResult.length === 0) return;
    for (const s of biblicalSlidesResult) {
      await onAddSlide(s.template || 'explanatory_text', {
        title: s.title || '',
        subtitle: s.subtitle || '',
        body: s.body || '',
        scriptureRef: s.scriptureRef || '',
        scriptureText: s.scriptureText || '',
      });
    }
    onShowNotice?.(`Se agregaron ${biblicalSlidesResult.length} diapositivas diseñadas por IA.`);
    setBiblicalSlidesResult([]);
  };

  if (!presentation) {
    return (
      <div className="bg-[#12161E] border border-white/10 rounded-2xl p-10 text-center space-y-4">
        <h2 className="font-display text-3xl text-white">Cabina y Editor de Presentaciones 16:9</h2>
        <p className="text-sm text-slate-400 max-w-md mx-auto">
          Selecciona una prédica o conferencia existente para editar sus diapositivas junto a tu cabina del predicador.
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

  const design: SlideDesignConfig = draft?.design || {};
  const mediaIsVideo = Boolean(
    draft && draft.mediaType === 'video' && !isLikelyImageUrl(draft.mediaUrl)
  );
  const isLiveThisPresentation =
    activeSession &&
    activeSession.status === 'active' &&
    activeSession.presentationId === presentation.id;

  const activeLayerLocked =
    layerFocus === 'background'
      ? Boolean(design.lockBg)
      : layerFocus === 'media'
      ? Boolean(design.lockMedia)
      : Boolean(design.lockText);

  const effectiveMediaFit: 'cover' | 'contain' =
    design.mediaFit ??
    (draft?.template === 'image_with_text' || draft?.template === 'fullscreen_photo'
      ? 'contain'
      : 'cover');

  const hasVisualBackground = Boolean(draft && (draft.backgroundImageUrl || design.backgroundVideoUrl));

  return (
    <div className="space-y-3">
      {/* Compact Studio Control Bar */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-2.5 bg-[#12161E] border border-white/10 rounded-2xl px-4 py-3">
        <div className="flex flex-wrap items-center gap-2.5 min-w-0">
          <select
            value={presentation.id}
            onChange={(e) => onSelectPresentation(e.target.value)}
            aria-label="Seleccionar presentación"
            className="h-10 px-3 py-0 rounded-xl bg-[#0B0D11] border border-white/15 text-sm font-semibold text-white max-w-xs sm:max-w-sm truncate focus:outline-none focus:border-[#D4AF37]"
          >
            {presentations.map((p) => (
              <option key={p.id} value={p.id}>
                {p.title}
              </option>
            ))}
          </select>
          <span className="text-xs font-mono-ui text-slate-400 whitespace-nowrap tabular-nums">
            {sortedSlides.length} diapositivas · 16:9 · {dirty ? 'Guardando...' : 'Sincronizado'}
          </span>
          {isLiveThisPresentation && (
            <span className="text-xs font-mono-ui text-emerald-300 flex items-center gap-1 whitespace-nowrap">
              <Monitor className="w-3.5 h-3.5" />
              <span>Proyectando en vivo · {activeSession?.id}</span>
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {/* Undo / Redo + Grid */}
          <button
            type="button"
            onClick={handleUndo}
            disabled={undoStack.length === 0}
            title="Deshacer cambio"
            className="min-h-[38px] px-2.5 rounded-xl bg-[#0B0D11] border border-white/10 text-xs text-slate-200 hover:border-white/25 disabled:opacity-35 flex items-center gap-1 whitespace-nowrap shrink-0"
          >
            <Undo2 className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Deshacer</span>
          </button>
          <button
            type="button"
            onClick={handleRedo}
            disabled={redoStack.length === 0}
            title="Rehacer cambio"
            className="min-h-[38px] px-2.5 rounded-xl bg-[#0B0D11] border border-white/10 text-xs text-slate-200 hover:border-white/25 disabled:opacity-35 flex items-center gap-1 whitespace-nowrap shrink-0"
          >
            <Redo2 className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Rehacer</span>
          </button>
          <button
            type="button"
            onClick={() => setShowGrid((v) => !v)}
            title="Mostrar u ocultar cuadrícula de alineación"
            className={`min-h-[38px] px-2.5 rounded-xl border text-xs flex items-center gap-1 whitespace-nowrap shrink-0 ${
              showGrid
                ? 'bg-[#D4AF37]/20 border-[#D4AF37] text-[#E5C158]'
                : 'bg-[#0B0D11] border-white/10 text-slate-300 hover:text-white'
            }`}
          >
            <Grid className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Cuadrícula</span>
          </button>

          <button
            type="button"
            onClick={() => setShowTemplateModal(true)}
            className="min-h-[38px] px-3.5 rounded-xl bg-[#D4AF37] text-[#0B0D11] text-xs font-semibold flex items-center gap-1.5 hover:bg-[#E5C158] whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>Nueva diapositiva</span>
          </button>
          <button
            type="button"
            onClick={() => setShowQuickBibleModal(true)}
            className="min-h-[38px] px-3 rounded-xl bg-white/8 hover:bg-white/15 border border-white/10 text-xs font-medium text-white flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <BookOpen className="w-3.5 h-3.5 text-[#D4AF37]" />
            <span>Versículo</span>
          </button>
          <button
            type="button"
            onClick={() => setShowFullscreenPreview(true)}
            disabled={!draft}
            className="min-h-[38px] px-3 rounded-xl bg-white/8 hover:bg-white/15 border border-white/10 text-xs font-medium text-white flex items-center gap-1.5 whitespace-nowrap shrink-0 disabled:opacity-40"
          >
            <Eye className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Previsualizar</span>
          </button>
          <button
            type="button"
            onClick={() => onStartProjection(presentation.id)}
            className="min-h-[38px] px-3.5 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/35 text-xs font-semibold text-emerald-200 flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Play className="w-3.5 h-3.5" />
            <span>Proyectar</span>
          </button>
        </div>
      </div>

      {/* Compact Horizontal Filmstrip of Slides */}
      <div className="bg-[#12161E] border border-white/10 rounded-2xl px-3 py-2.5 flex items-center gap-2 overflow-x-auto">
        {sortedSlides.length === 0 ? (
          <div className="flex items-center justify-between w-full py-1 px-2">
            <span className="text-xs text-slate-400">Sin diapositivas todavía.</span>
            <button
              type="button"
              onClick={() => setShowTemplateModal(true)}
              className="min-h-[34px] px-3 rounded-lg bg-[#D4AF37] text-[#0B0D11] text-xs font-semibold whitespace-nowrap"
            >
              Agregar primera diapositiva
            </button>
          </div>
        ) : (
          <>
            {sortedSlides.map((slide, idx) => {
              const isSelected = draft?.id === slide.id;
              return (
                <div
                  key={slide.id}
                  draggable
                  onDragStart={() => setDraggedId(slide.id)}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={() => handleDropOnSlide(slide.id)}
                  onClick={() => setSelectedSlideId(slide.id)}
                  className={`w-36 shrink-0 rounded-xl p-1.5 border cursor-pointer transition-colors ${
                    isSelected
                      ? 'bg-[#181E2A] border-[#D4AF37]'
                      : 'bg-[#0B0D11]/75 border-white/8 hover:border-white/25'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1 mb-1 px-0.5">
                    <span className="text-[10px] font-mono-ui text-slate-400 tabular-nums">
                      {String(idx + 1).padStart(2, '0')}
                    </span>
                    <div className="flex items-center gap-0.5">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleMove(idx, -1);
                        }}
                        disabled={idx === 0}
                        className="p-0.5 text-slate-500 hover:text-white disabled:opacity-25"
                        aria-label="Mover atrás"
                      >
                        <ChevronLeft className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleMove(idx, 1);
                        }}
                        disabled={idx === sortedSlides.length - 1}
                        className="p-0.5 text-slate-500 hover:text-white disabled:opacity-25"
                        aria-label="Mover adelante"
                      >
                        <ChevronRight className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onDuplicateSlide(slide);
                        }}
                        className="p-0.5 text-slate-500 hover:text-[#D4AF37]"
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
                        className="p-0.5 text-slate-500 hover:text-red-400"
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
            })}
            <button
              type="button"
              onClick={() => setShowTemplateModal(true)}
              className="w-24 h-[92px] shrink-0 rounded-xl border border-dashed border-white/15 hover:border-[#D4AF37] text-xs text-slate-400 hover:text-[#E5C158] flex flex-col items-center justify-center gap-1 transition-colors"
            >
              <Plus className="w-4 h-4" />
              <span>Agregar</span>
            </button>
          </>
        )}
      </div>

      {/* Mobile Priority Switcher (Phone: Preacher Cabin vs Visual Editor) */}
      <div className="lg:hidden grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#12161E] border border-white/10">
        <button
          type="button"
          onClick={() => setMobileWorkspaceView('cabin')}
          className={`min-h-[42px] rounded-lg text-xs font-semibold transition-colors ${
            mobileWorkspaceView === 'cabin'
              ? 'bg-[#D4AF37] text-[#0B0D11]'
              : 'text-slate-300 hover:text-white'
          }`}
        >
          Predicador
        </button>
        <button
          type="button"
          onClick={() => setMobileWorkspaceView('editor')}
          className={`min-h-[42px] rounded-lg text-xs font-semibold transition-colors ${
            mobileWorkspaceView === 'editor'
              ? 'bg-[#D4AF37] text-[#0B0D11]'
              : 'text-slate-300 hover:text-white'
          }`}
        >
          Diapositiva y Edición
        </button>
      </div>

      {/* TOP 2-ZONE STAGE: LEFT = 16:9 PROJECTED SLIDE | RIGHT = PRIVATE PREACHER CABIN */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
        {/* ZONA IZQUIERDA: DIAPOSITIVA PROYECTADA (7/12 width on desktop) */}
        <div
          className={`lg:col-span-7 bg-[#12161E] border border-white/10 rounded-2xl p-4 flex flex-col justify-between gap-3 ${
            mobileWorkspaceView === 'cabin' ? 'hidden lg:flex' : 'flex'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 text-slate-300 min-w-0">
              <Monitor className="w-3.5 h-3.5 text-[#D4AF37] shrink-0" />
              <span className="font-semibold text-white whitespace-nowrap">
                Diapositiva Proyectada 16:9
              </span>
              <span className="hidden sm:inline text-slate-400 truncate">
                · Vista exacta del público
              </span>
            </div>

            {draft && (
              <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-400">
                <div className="inline-flex items-center rounded-lg bg-[#0B0D11] border border-white/10 p-0.5">
                  <button
                    type="button"
                    onClick={() => handleSelectCanvasElement('text')}
                    className={`px-2 py-0.5 rounded-md font-medium whitespace-nowrap transition-colors ${
                      selectedElement === 'text'
                        ? 'bg-[#D4AF37] text-[#0B0D11]'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    Texto
                  </button>
                  {draft.mediaUrl && (
                    <button
                      type="button"
                      onClick={() => handleSelectCanvasElement('media')}
                      className={`px-2 py-0.5 rounded-md font-medium whitespace-nowrap transition-colors ${
                        selectedElement === 'media'
                          ? 'bg-[#D4AF37] text-[#0B0D11]'
                          : 'text-slate-300 hover:text-white'
                      }`}
                    >
                      Imagen
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => handleSelectCanvasElement('background')}
                    className={`px-2 py-0.5 rounded-md font-medium whitespace-nowrap transition-colors ${
                      selectedElement === 'background'
                        ? 'bg-[#D4AF37] text-[#0B0D11]'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    Fondo
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    layerFocus === 'background'
                      ? patchDesign({ lockBg: !design.lockBg })
                      : layerFocus === 'media'
                      ? patchDesign({ lockMedia: !design.lockMedia })
                      : patchDesign({ lockText: !design.lockText })
                  }
                  className="hover:text-white flex items-center gap-1 whitespace-nowrap px-1.5 py-0.5 rounded-md border border-white/10 bg-[#0B0D11]"
                >
                  {activeLayerLocked ? (
                    <>
                      <Lock className="w-3 h-3 text-amber-300" />
                      <span>Desbloquear</span>
                    </>
                  ) : (
                    <>
                      <Unlock className="w-3 h-3" />
                      <span>Bloquear</span>
                    </>
                  )}
                </button>
              </div>
            )}
          </div>

          {draft ? (
            <div className="rounded-xl overflow-hidden border border-white/15 shadow-2xl">
              <SlideCanvas
                slide={draft}
                interactive
                selectedElement={selectedElement}
                onSelectElement={handleSelectCanvasElement}
                showGrid={showGrid}
                onChangeTextOffset={(x, y) => patchDraft({ textOffsetX: x, textOffsetY: y })}
                onChangeDesign={patchDesign}
              />
            </div>
          ) : (
            <div className="aspect-video rounded-xl bg-[#0B0D11] border border-white/10 flex items-center justify-center text-sm text-slate-500">
              Crea o selecciona una diapositiva para comenzar a diseñar.
            </div>
          )}

          {/* Direct Canvas Action Strip */}
          {draft && (
            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/10 text-[11px]">
              {selectedElement === 'background' ? (
                hasVisualBackground ? (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[#E5C158] font-medium whitespace-nowrap">
                      Fondo: arrastra en pantalla
                    </span>
                    <div className="inline-flex items-center rounded-lg bg-[#0B0D11] border border-white/10 overflow-hidden">
                      <button
                        type="button"
                        onClick={() =>
                          patchDesign({
                            bgScale: Number(Math.max(0.4, (design.bgScale ?? 1) - 0.1).toFixed(2)),
                          })
                        }
                        title="Alejar fondo"
                        className="px-2 min-h-[30px] text-slate-200 hover:bg-white/10 font-mono-ui"
                      >
                        -
                      </button>
                      <span className="px-1.5 font-mono-ui text-slate-300 tabular-nums">
                        {Math.round((design.bgScale ?? 1) * 100)}%
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          patchDesign({
                            bgScale: Number(Math.min(2.2, (design.bgScale ?? 1) + 0.1).toFixed(2)),
                          })
                        }
                        title="Acercar fondo"
                        className="px-2 min-h-[30px] text-slate-200 hover:bg-white/10 font-mono-ui"
                      >
                        +
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        patchDesign({
                          bgFit: (design.bgFit ?? 'cover') === 'cover' ? 'contain' : 'cover',
                        })
                      }
                      className="min-h-[30px] px-2.5 rounded-lg bg-[#0B0D11] border border-white/10 hover:border-[#D4AF37] text-slate-200 whitespace-nowrap"
                    >
                      {(design.bgFit ?? 'cover') === 'cover' ? 'Ver fondo completo' : 'Llenar 16:9'}
                    </button>
                    {draft.backgroundImageUrl && (
                      <button
                        type="button"
                        onClick={() => {
                          setAiTargetSlot('background');
                          startEditingImageWithGemini(
                            draft.backgroundImageUrl,
                            draft.title || 'Fondo de diapositiva',
                            'Fondo 16:9'
                          );
                        }}
                        className="min-h-[30px] px-2.5 rounded-lg bg-[#D4AF37]/15 border border-[#D4AF37]/40 hover:bg-[#D4AF37]/25 text-[#E5C158] flex items-center gap-1 whitespace-nowrap"
                      >
                        <Wand2 className="w-3 h-3" />
                        <span>Editar fondo IA</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        patchDesign({
                          bgScale: 1,
                          bgOffsetX: 0,
                          bgOffsetY: 0,
                          bgFit: 'cover',
                          bgBlur: 0,
                          bgOverlayOpacity: 0.45,
                        })
                      }
                      className="min-h-[30px] px-2 rounded-lg bg-white/6 hover:bg-white/12 text-slate-300 flex items-center gap-1 whitespace-nowrap"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>Restablecer</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        patchDraft({
                          backgroundImageUrl: '',
                          design: {
                            ...(draft.design || {}),
                            backgroundVideoUrl: '',
                            bgScale: 1,
                            bgOffsetX: 0,
                            bgOffsetY: 0,
                          },
                        })
                      }
                      className="min-h-[30px] px-2 rounded-lg bg-red-500/10 hover:bg-red-500/20 text-red-200 whitespace-nowrap"
                    >
                      Quitar fondo
                    </button>
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-slate-400">
                      Elige una imagen, color o degradado en la pestaña Fondos para personalizar esta pantalla.
                    </span>
                    <button
                      type="button"
                      onClick={() => setActiveTab('backgrounds')}
                      className="min-h-[30px] px-2.5 rounded-lg bg-[#D4AF37]/15 border border-[#D4AF37]/40 text-[#E5C158] whitespace-nowrap"
                    >
                      Abrir Fondos
                    </button>
                  </div>
                )
              ) : selectedElement === 'media' && draft.mediaUrl ? (
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[#E5C158] font-medium whitespace-nowrap">
                    Imagen:
                  </span>
                  <div className="inline-flex items-center rounded-lg bg-[#0B0D11] border border-white/10 overflow-hidden">
                    <button
                      type="button"
                      onClick={() =>
                        patchDesign({
                          mediaScale: Number(Math.max(0.4, (design.mediaScale ?? 1) - 0.1).toFixed(2)),
                        })
                      }
                      title="Reducir escala para ver más contexto"
                      className="px-2 min-h-[30px] text-slate-200 hover:bg-white/10 font-mono-ui"
                    >
                      -
                    </button>
                    <span className="px-1.5 font-mono-ui text-slate-300 tabular-nums">
                      {Math.round((design.mediaScale ?? 1) * 100)}%
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        patchDesign({
                          mediaScale: Number(Math.min(2.2, (design.mediaScale ?? 1) + 0.1).toFixed(2)),
                        })
                      }
                      title="Aumentar escala"
                      className="px-2 min-h-[30px] text-slate-200 hover:bg-white/10 font-mono-ui"
                    >
                      +
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      patchDesign({
                        mediaFit: effectiveMediaFit === 'contain' ? 'cover' : 'contain',
                        mediaScale: 1,
                        mediaOffsetX: 0,
                        mediaOffsetY: 0,
                      })
                    }
                    className="min-h-[30px] px-2.5 rounded-lg bg-[#0B0D11] border border-white/10 hover:border-[#D4AF37] text-slate-200 whitespace-nowrap"
                  >
                    {effectiveMediaFit === 'contain' ? 'Llenar marco' : 'Ver completa (más contexto)'}
                  </button>
                  {!mediaIsVideo && (
                    <button
                      type="button"
                      onClick={() => {
                        setAiTargetSlot('media');
                        startEditingImageWithGemini(
                          draft.mediaUrl,
                          draft.title || 'Imagen de diapositiva',
                          'Imagen principal'
                        );
                      }}
                      className="min-h-[30px] px-2.5 rounded-lg bg-[#D4AF37]/15 border border-[#D4AF37]/40 hover:bg-[#D4AF37]/25 text-[#E5C158] flex items-center gap-1 whitespace-nowrap"
                    >
                      <Wand2 className="w-3 h-3" />
                      <span>Editar imagen IA</span>
                    </button>
                  )}
                </div>
              ) : (
                <span className="text-slate-400">
                  Haz clic sobre texto, imagen o fondo en la pantalla para mover, escalar o rotar directamente.
                </span>
              )}
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => onDuplicateSlide(draft)}
                  className="min-h-[30px] px-2.5 rounded-lg bg-white/6 hover:bg-white/12 text-slate-200 flex items-center gap-1 whitespace-nowrap"
                >
                  <Copy className="w-3 h-3" />
                  <span>Duplicar</span>
                </button>
                <button
                  type="button"
                  onClick={() => onDeleteSlide(draft.id)}
                  className="min-h-[30px] px-2.5 rounded-lg bg-red-500/10 hover:bg-red-500/20 text-red-200 flex items-center gap-1 whitespace-nowrap"
                >
                  <Trash2 className="w-3 h-3" />
                  <span>Eliminar</span>
                </button>
              </div>
            </div>
          )}
        </div>

        {/* ZONA DERECHA: CABINA DEL PREDICADOR (5/12 width on desktop, priority on mobile when toggled) */}
        <div
          className={`lg:col-span-5 ${
            mobileWorkspaceView === 'editor' ? 'hidden lg:block' : 'block'
          }`}
        >
          <PreacherCabinPanel
            presentation={presentation}
            slides={sortedSlides}
            currentSlide={draft}
            currentIndex={activeSlideIndex >= 0 ? activeSlideIndex : 0}
            activeSession={activeSession}
            activeSessionPin={activeSessionPin}
            onSelectSlide={(id) => setSelectedSlideId(id)}
            onUpdateSlideCabin={patchSpeakerCabin}
            onUpdatePresentation={onUpdatePresentation}
            onSyncSessionSlideIndex={(nextIdx) => {
              onUpdateActiveSession?.({ currentSlideIndex: nextIdx });
            }}
            onStartProjection={onStartProjection}
            onOpenPreacherView={onOpenPreacherView}
          />
        </div>
      </div>

      {/* ZONA INFERIOR: MENÚ CENTRAL DE EDICIÓN (6 PESTAÑAS CONTEXTUALES) */}
      <div className="bg-[#12161E] border border-white/10 rounded-2xl p-4 space-y-4">
        {!draft ? (
          <p className="text-xs text-slate-500 py-6 text-center">
            Selecciona o agrega una diapositiva para habilitar las herramientas de edición.
          </p>
        ) : (
          <>
            {/* 6-Tab Central Navigation */}
            <div className="flex items-center gap-1.5 p-1.5 rounded-xl bg-[#0B0D11] border border-white/10 overflow-x-auto">
              {(
                [
                  { id: 'text', label: 'Texto', icon: TypeIcon },
                  { id: 'media', label: 'Imágenes y Videos', icon: Film },
                  { id: 'styles', label: 'Estilos', icon: Palette },
                  { id: 'layers', label: 'Posición y Capas', icon: Layers },
                  { id: 'backgrounds', label: 'Fondos', icon: Sun },
                  { id: 'ai', label: 'Inteligencia Artificial', icon: Sparkles },
                ] as const
              ).map((t) => {
                const Icon = t.icon;
                const active = activeTab === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setActiveTab(t.id)}
                    className={`flex-1 min-w-fit min-h-[40px] px-3 py-2 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                      active
                        ? 'bg-[#D4AF37] text-[#0B0D11]'
                        : 'text-slate-300 hover:text-white hover:bg-white/5'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5 shrink-0" />
                    <span>{t.label}</span>
                  </button>
                );
              })}
            </div>

            {/* TAB 1: TEXTO */}
            {activeTab === 'text' && (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
                {/* Text Content Inputs */}
                <div className="lg:col-span-7 space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-300 mb-1">
                        Título principal
                      </label>
                      <input
                        type="text"
                        value={draft.title}
                        onChange={(e) => patchDraft({ title: e.target.value })}
                        maxLength={300}
                        placeholder="Título claro para proyectar..."
                        className="w-full h-11 px-3.5 py-0 rounded-xl bg-[#0B0D11] border border-white/12 text-sm text-white focus:outline-none focus:border-[#D4AF37]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-300 mb-1">
                        Subtítulo o encabezado
                      </label>
                      <input
                        type="text"
                        value={draft.subtitle}
                        onChange={(e) => patchDraft({ subtitle: e.target.value })}
                        maxLength={400}
                        placeholder="Ej. Serie · Conferencia"
                        className="w-full h-11 px-3.5 py-0 rounded-xl bg-[#0B0D11] border border-white/12 text-sm text-white focus:outline-none focus:border-[#D4AF37]"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1">
                      Texto explicativo / Cuerpo
                    </label>
                    <textarea
                      rows={2}
                      value={draft.body}
                      onChange={(e) => patchDraft({ body: e.target.value })}
                      maxLength={4000}
                      placeholder="Contenido breve y legible para toda la congregación..."
                      className="w-full px-3.5 py-2 rounded-xl bg-[#0B0D11] border border-white/12 text-sm leading-relaxed text-white focus:outline-none focus:border-[#D4AF37]"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="text-xs font-medium text-slate-300">
                          Referencia bíblica
                        </label>
                        <button
                          type="button"
                          onClick={() => setShowQuickBibleModal(true)}
                          className="text-[11px] font-medium text-[#E5C158] hover:underline"
                        >
                          Buscar versículo
                        </button>
                      </div>
                      <input
                        type="text"
                        value={draft.scriptureRef}
                        onChange={(e) => patchDraft({ scriptureRef: e.target.value })}
                        placeholder="Ej. Lucas 2:41-49"
                        maxLength={200}
                        className="w-full h-11 px-3.5 py-0 rounded-xl bg-[#0B0D11] border border-white/12 text-sm text-[#E5C158] focus:outline-none focus:border-[#D4AF37]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-300 mb-1">
                        Agregar texto adicional en pantalla
                      </label>
                      <input
                        type="text"
                        value={design.extraNotesText ?? ''}
                        onChange={(e) => patchDesign({ extraNotesText: e.target.value })}
                        maxLength={220}
                        placeholder="Llamado breve, fecha o pie de diapositiva..."
                        className="w-full h-11 px-3.5 py-0 rounded-xl bg-[#0B0D11] border border-white/12 text-sm text-white focus:outline-none focus:border-[#D4AF37]"
                      />
                    </div>
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="text-xs font-medium text-slate-300">
                        Texto del versículo (visible en la diapositiva)
                      </label>
                      <div className="flex items-center gap-3">
                        <button
                          type="button"
                          onClick={() => setShowQuickBibleModal(true)}
                          className="text-[11px] font-medium text-[#E5C158] hover:underline"
                        >
                          Elegir de la Biblia
                        </button>
                        {(draft.scriptureText || draft.scriptureRef) && (
                          <button
                            type="button"
                            onClick={() => patchDraft({ scriptureText: '', scriptureRef: '' })}
                            className="text-[11px] text-slate-400 hover:text-red-300"
                          >
                            Quitar versículo
                          </button>
                        )}
                      </div>
                    </div>
                    <textarea
                      rows={2}
                      value={draft.scriptureText}
                      onChange={(e) => patchDraft({ scriptureText: e.target.value })}
                      maxLength={3000}
                      placeholder="Escribe o busca un versículo para mostrarlo directamente sobre esta diapositiva..."
                      className="w-full px-3.5 py-2 rounded-xl bg-[#0B0D11] border border-white/12 text-sm text-white focus:outline-none focus:border-[#D4AF37]"
                    />
                  </div>
                </div>

                {/* Typography & Visual Text Styling */}
                <div className="lg:col-span-5 bg-[#0B0D11] border border-white/10 rounded-xl p-3.5 space-y-3">
                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label className="block text-[11px] text-slate-400 mb-1">Tipografía</label>
                      <select
                        value={draft.fontFamily}
                        onChange={(e) => patchDraft({ fontFamily: e.target.value })}
                        className="w-full h-10 px-2.5 rounded-lg bg-[#12161E] border border-white/12 text-xs text-white"
                      >
                        <option value="sans">Moderna (Plus Jakarta)</option>
                        <option value="serif">Editorial (Cormorant)</option>
                        <option value="mono">Monoespacio</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-400 mb-1">Tamaño base</label>
                      <select
                        value={draft.fontSize}
                        onChange={(e) => patchDraft({ fontSize: e.target.value as SlideFontSize })}
                        className="w-full h-10 px-2.5 rounded-lg bg-[#12161E] border border-white/12 text-xs text-white"
                      >
                        <option value="sm">Pequeño</option>
                        <option value="md">Mediano</option>
                        <option value="lg">Grande</option>
                        <option value="xl">Extra Grande</option>
                      </select>
                    </div>
                  </div>

                  {/* Bold / Italic / Alignment */}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => patchDesign({ bold: !design.bold })}
                        title="Negrita"
                        className={`w-9 h-9 rounded-lg border flex items-center justify-center ${
                          design.bold
                            ? 'bg-[#D4AF37] border-[#D4AF37] text-[#0B0D11]'
                            : 'bg-[#12161E] border-white/12 text-slate-300 hover:text-white'
                        }`}
                      >
                        <Bold className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => patchDesign({ italic: !design.italic })}
                        title="Cursiva"
                        className={`w-9 h-9 rounded-lg border flex items-center justify-center ${
                          design.italic
                            ? 'bg-[#D4AF37] border-[#D4AF37] text-[#0B0D11]'
                            : 'bg-[#12161E] border-white/12 text-slate-300 hover:text-white'
                        }`}
                      >
                        <Italic className="w-4 h-4" />
                      </button>
                    </div>

                    <div className="flex items-center gap-1">
                      {(
                        [
                          { id: 'left', icon: AlignLeft, label: 'Izquierda' },
                          { id: 'center', icon: AlignCenter, label: 'Centro' },
                          { id: 'right', icon: AlignRight, label: 'Derecha' },
                        ] as const
                      ).map((al) => {
                        const Icon = al.icon;
                        const active = design.textAlign === al.id;
                        return (
                          <button
                            key={al.id}
                            type="button"
                            onClick={() => patchDesign({ textAlign: al.id })}
                            title={`Alinear a ${al.label}`}
                            className={`w-9 h-9 rounded-lg border flex items-center justify-center ${
                              active
                                ? 'bg-[#D4AF37] border-[#D4AF37] text-[#0B0D11]'
                                : 'bg-[#12161E] border-white/12 text-slate-300 hover:text-white'
                            }`}
                          >
                            <Icon className="w-4 h-4" />
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Text Color */}
                  <div className="flex flex-wrap items-center gap-1.5">
                    {TEXT_COLORS.map((c) => (
                      <button
                        key={c.hex}
                        type="button"
                        onClick={() => patchDraft({ textColor: c.hex })}
                        className={`h-8 px-2.5 rounded-lg border text-[11px] font-medium flex items-center gap-1.5 ${
                          draft.textColor === c.hex
                            ? 'border-[#D4AF37] bg-[#D4AF37]/15 text-white'
                            : 'border-white/12 bg-[#12161E] text-slate-300'
                        }`}
                      >
                        <span
                          className="w-3 h-3 rounded-full border border-white/25"
                          style={{ backgroundColor: c.hex }}
                        />
                        <span>{c.label}</span>
                      </button>
                    ))}
                    <input
                      type="color"
                      value={draft.textColor}
                      onChange={(e) => patchDraft({ textColor: e.target.value })}
                      title="Color personalizado"
                      className="w-8 h-8 rounded bg-transparent cursor-pointer border border-white/15"
                    />
                  </div>

                  {/* Shadow / Outline / Spacing */}
                  <div className="grid grid-cols-3 gap-2">
                    <div>
                      <label className="block text-[11px] text-slate-400 mb-1">Sombra</label>
                      <select
                        value={design.textShadow ?? 'soft'}
                        onChange={(e) =>
                          patchDesign({ textShadow: e.target.value as SlideDesignConfig['textShadow'] })
                        }
                        className="w-full h-9 px-2 rounded-lg bg-[#12161E] border border-white/12 text-[11px] text-white"
                      >
                        <option value="none">Ninguna</option>
                        <option value="soft">Suave</option>
                        <option value="strong">Fuerte</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-400 mb-1">Contorno</label>
                      <select
                        value={design.textOutline ?? 'none'}
                        onChange={(e) =>
                          patchDesign({ textOutline: e.target.value as SlideDesignConfig['textOutline'] })
                        }
                        className="w-full h-9 px-2 rounded-lg bg-[#12161E] border border-white/12 text-[11px] text-white"
                      >
                        <option value="none">Ninguno</option>
                        <option value="subtle">Sutil</option>
                        <option value="bold">Marcado</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-400 mb-1">Espaciado</label>
                      <select
                        value={design.textSpacing ?? 'normal'}
                        onChange={(e) =>
                          patchDesign({ textSpacing: e.target.value as SlideDesignConfig['textSpacing'] })
                        }
                        className="w-full h-9 px-2 rounded-lg bg-[#12161E] border border-white/12 text-[11px] text-white"
                      >
                        <option value="tight">Compacto</option>
                        <option value="normal">Normal</option>
                        <option value="wide">Amplio</option>
                      </select>
                    </div>
                  </div>

                  {/* Opacity & Scale Sliders */}
                  <div className="grid grid-cols-2 gap-3 pt-1">
                    <div>
                      <div className="flex justify-between text-[11px] text-slate-400 mb-1">
                        <span>Transparencia</span>
                        <span className="font-mono-ui">{Math.round((design.textOpacity ?? 1) * 100)}%</span>
                      </div>
                      <input
                        type="range"
                        min={0.2}
                        max={1}
                        step={0.05}
                        value={design.textOpacity ?? 1}
                        onChange={(e) => patchDesign({ textOpacity: Number(e.target.value) })}
                        className="w-full accent-[#D4AF37]"
                      />
                    </div>
                    <div>
                      <div className="flex justify-between text-[11px] text-slate-400 mb-1">
                        <span>Escala libre</span>
                        <span className="font-mono-ui">{(design.textScale ?? 1).toFixed(2)}x</span>
                      </div>
                      <input
                        type="range"
                        min={0.6}
                        max={1.65}
                        step={0.05}
                        value={design.textScale ?? 1}
                        onChange={(e) => patchDesign({ textScale: Number(e.target.value) })}
                        className="w-full accent-[#D4AF37]"
                      />
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* TAB 2: IMÁGENES Y VIDEOS */}
            {activeTab === 'media' && (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
                {/* Left: Active Media Layers, Upload, Adjustments & Filters */}
                <div className="lg:col-span-5 space-y-3">
                  {/* Active Layers Cards */}
                  <div className="bg-[#0B0D11] border border-white/10 rounded-xl p-3 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-white">
                        Subir o reemplazar archivo
                      </span>
                      {draft.mediaType === 'image' && draft.mediaUrl && draft.backgroundImageUrl && (
                        <button
                          type="button"
                          onClick={handleSwapSlideImages}
                          className="text-[11px] font-medium text-[#E5C158] hover:underline flex items-center gap-1"
                        >
                          <ArrowLeftRight className="w-3 h-3" />
                          <span>Intercambiar capas</span>
                        </button>
                      )}
                    </div>

                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() => setUploadTarget('media')}
                        className={`min-h-[36px] px-2.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                          uploadTarget === 'media'
                            ? 'bg-[#D4AF37] text-[#0B0D11]'
                            : 'bg-[#12161E] text-slate-300 border border-white/10'
                        }`}
                      >
                        Imagen principal / Video
                      </button>
                      <button
                        type="button"
                        onClick={() => setUploadTarget('background')}
                        className={`min-h-[36px] px-2.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                          uploadTarget === 'background'
                            ? 'bg-[#D4AF37] text-[#0B0D11]'
                            : 'bg-[#12161E] text-slate-300 border border-white/10'
                        }`}
                      >
                        Imagen de fondo 16:9
                      </button>
                    </div>

                    <input
                      ref={deviceUploadRef}
                      type="file"
                      accept="image/*,video/*"
                      onChange={handleDeviceGalleryUpload}
                      className="hidden"
                    />
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={uploading}
                        onClick={() => deviceUploadRef.current?.click()}
                        className="flex-1 min-h-[40px] px-3 rounded-xl bg-[#D4AF37] text-[#0B0D11] text-xs font-semibold flex items-center justify-center gap-1.5 hover:bg-[#E5C158] disabled:opacity-60"
                      >
                        {uploading ? (
                          <>
                            <Loader2 className="w-4 h-4 animate-spin" />
                            <span>Subiendo {uploadProgress ?? 0}%</span>
                          </>
                        ) : (
                          <>
                            <Upload className="w-4 h-4" />
                            <span>Subir foto o video</span>
                          </>
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={onOpenMediaPicker}
                        className="min-h-[40px] px-3 rounded-xl bg-white/8 hover:bg-white/15 border border-white/10 text-xs text-white whitespace-nowrap"
                      >
                        Biblioteca
                      </button>
                    </div>

                    {uploadError && <p className="text-xs text-red-300">{uploadError}</p>}

                    {/* Active Media Quick Actions */}
                    <div className="grid grid-cols-2 gap-2 pt-1">
                      {draft.mediaUrl && (
                        <div className="flex items-center justify-between gap-1.5 p-2 rounded-lg bg-[#12161E] border border-white/10">
                          <span className="text-[11px] text-slate-200 truncate">
                            {mediaIsVideo ? 'Video principal' : 'Imagen principal'}
                          </span>
                          <div className="flex items-center gap-1 shrink-0">
                            {!mediaIsVideo && (
                              <button
                                type="button"
                                onClick={() =>
                                  startEditingImageWithGemini(
                                    draft.mediaUrl,
                                    draft.title || 'Imagen principal',
                                    'Imagen principal'
                                  )
                                }
                                className="px-1.5 py-0.5 rounded bg-[#D4AF37]/20 text-[10px] font-semibold text-[#E5C158]"
                              >
                                IA
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => patchDraft({ mediaUrl: '', mediaType: 'none' })}
                              className="p-1 text-slate-400 hover:text-red-300"
                              aria-label="Quitar media principal"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </div>
                        </div>
                      )}
                      {draft.backgroundImageUrl && (
                        <div className="flex items-center justify-between gap-1.5 p-2 rounded-lg bg-[#12161E] border border-white/10">
                          <span className="text-[11px] text-slate-200 truncate">Fondo 16:9</span>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() =>
                                startEditingImageWithGemini(
                                  draft.backgroundImageUrl,
                                  draft.title || 'Fondo de diapositiva',
                                  'Fondo 16:9'
                                )
                              }
                              className="px-1.5 py-0.5 rounded bg-[#D4AF37]/20 text-[10px] font-semibold text-[#E5C158]"
                            >
                              IA
                            </button>
                            <button
                              type="button"
                              onClick={() => patchDraft({ backgroundImageUrl: '' })}
                              className="p-1 text-slate-400 hover:text-red-300"
                              aria-label="Quitar fondo"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Direct URL & Video Playback */}
                    <div className="space-y-2 pt-1 border-t border-white/10">
                      <input
                        type="text"
                        value={draft.mediaUrl}
                        onChange={(e) => {
                          const val = e.target.value;
                          patchDraft({
                            mediaUrl: val,
                            mediaType: resolveMediaTypeForTemplate(draft.template, val, draft.mediaType),
                          });
                        }}
                        placeholder="Enlace directo MP4 o imagen..."
                        className="w-full h-9 px-3 rounded-lg bg-[#12161E] border border-white/12 text-xs font-mono-ui text-slate-200 focus:outline-none focus:border-[#D4AF37]"
                      />
                      <label className="flex items-center gap-2 text-[11px] text-slate-300 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={draft.autoPlayVideo}
                          onChange={(e) => patchDraft({ autoPlayVideo: e.target.checked })}
                          className="w-3.5 h-3.5 accent-[#D4AF37] rounded"
                        />
                        <span>Reproducir video automáticamente al proyectar</span>
                      </label>
                    </div>
                  </div>

                  {/* Image Adjustments, Crop/Fit, Filters */}
                  <div className="bg-[#0B0D11] border border-white/10 rounded-xl p-3 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-white">
                        Ajustes de imagen, color y filtros
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          patchDesign({
                            mediaScale: 1,
                            mediaOffsetX: 0,
                            mediaOffsetY: 0,
                            mediaRotation: 0,
                            mediaBrightness: 100,
                            mediaContrast: 100,
                            mediaSaturation: 100,
                            mediaTemperature: 0,
                            mediaOpacity: 1,
                            mediaFilter: 'none',
                          })
                        }
                        className="text-[11px] text-[#E5C158] hover:underline"
                      >
                        Restablecer
                      </button>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          patchDesign({
                            mediaFit: 'contain',
                            mediaScale: 1,
                            mediaOffsetX: 0,
                            mediaOffsetY: 0,
                          })
                        }
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-medium border whitespace-nowrap ${
                          effectiveMediaFit === 'contain'
                            ? 'bg-[#D4AF37] border-[#D4AF37] text-[#0B0D11]'
                            : 'bg-[#12161E] border-white/10 text-slate-300'
                        }`}
                      >
                        Ver más contexto (Completa)
                      </button>
                      <button
                        type="button"
                        onClick={() => patchDesign({ mediaFit: 'cover' })}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-medium border whitespace-nowrap ${
                          effectiveMediaFit === 'cover'
                            ? 'bg-[#D4AF37] border-[#D4AF37] text-[#0B0D11]'
                            : 'bg-[#12161E] border-white/10 text-slate-300'
                        }`}
                      >
                        Llenar marco (Recortar)
                      </button>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 text-[11px]">
                      <div>
                        <div className="flex justify-between text-slate-400">
                          <span>Escala</span>
                          <span className="font-mono-ui">{(design.mediaScale ?? 1).toFixed(2)}x</span>
                        </div>
                        <input
                          type="range"
                          min={0.4}
                          max={2.2}
                          step={0.05}
                          value={design.mediaScale ?? 1}
                          onChange={(e) => patchDesign({ mediaScale: Number(e.target.value) })}
                          className="w-full accent-[#D4AF37]"
                        />
                      </div>
                      <div>
                        <div className="flex justify-between text-slate-400">
                          <span>Brillo</span>
                          <span className="font-mono-ui">{design.mediaBrightness ?? 100}%</span>
                        </div>
                        <input
                          type="range"
                          min={50}
                          max={150}
                          step={5}
                          value={design.mediaBrightness ?? 100}
                          onChange={(e) => patchDesign({ mediaBrightness: Number(e.target.value) })}
                          className="w-full accent-[#D4AF37]"
                        />
                      </div>
                      <div>
                        <div className="flex justify-between text-slate-400">
                          <span>Contraste</span>
                          <span className="font-mono-ui">{design.mediaContrast ?? 100}%</span>
                        </div>
                        <input
                          type="range"
                          min={50}
                          max={160}
                          step={5}
                          value={design.mediaContrast ?? 100}
                          onChange={(e) => patchDesign({ mediaContrast: Number(e.target.value) })}
                          className="w-full accent-[#D4AF37]"
                        />
                      </div>
                      <div>
                        <div className="flex justify-between text-slate-400">
                          <span>Saturación</span>
                          <span className="font-mono-ui">{design.mediaSaturation ?? 100}%</span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={180}
                          step={5}
                          value={design.mediaSaturation ?? 100}
                          onChange={(e) => patchDesign({ mediaSaturation: Number(e.target.value) })}
                          className="w-full accent-[#D4AF37]"
                        />
                      </div>
                      <div>
                        <div className="flex justify-between text-slate-400">
                          <span>Temperatura</span>
                          <span className="font-mono-ui">{design.mediaTemperature ?? 0}</span>
                        </div>
                        <input
                          type="range"
                          min={-40}
                          max={40}
                          step={5}
                          value={design.mediaTemperature ?? 0}
                          onChange={(e) => patchDesign({ mediaTemperature: Number(e.target.value) })}
                          className="w-full accent-[#D4AF37]"
                        />
                      </div>
                      <div>
                        <div className="flex justify-between text-slate-400">
                          <span>Opacidad</span>
                          <span className="font-mono-ui">{Math.round((design.mediaOpacity ?? 1) * 100)}%</span>
                        </div>
                        <input
                          type="range"
                          min={0.15}
                          max={1}
                          step={0.05}
                          value={design.mediaOpacity ?? 1}
                          onChange={(e) => patchDesign({ mediaOpacity: Number(e.target.value) })}
                          className="w-full accent-[#D4AF37]"
                        />
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-1 pt-1">
                      {MEDIA_FILTERS.map((f) => (
                        <button
                          key={f.id}
                          type="button"
                          onClick={() => patchDesign({ mediaFilter: f.id })}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-medium ${
                            (design.mediaFilter ?? 'none') === f.id
                              ? 'bg-[#D4AF37] text-[#0B0D11]'
                              : 'bg-[#12161E] text-slate-300 border border-white/10 hover:text-white'
                          }`}
                        >
                          {f.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Right: Searchable Gallery Grid */}
                <div className="lg:col-span-7 bg-[#0B0D11] border border-white/10 rounded-xl p-3 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="relative flex-1 min-w-[180px]">
                      <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={gallerySearch}
                        onChange={(e) => setGallerySearch(e.target.value)}
                        placeholder="Buscar foto, video o fondo..."
                        className="w-full h-9 pl-8 pr-3 rounded-lg bg-[#12161E] border border-white/12 text-xs text-white focus:outline-none focus:border-[#D4AF37]"
                      />
                    </div>
                    <div className="flex items-center gap-1">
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
                          className={`px-2.5 py-1.5 rounded-lg text-[11px] font-medium whitespace-nowrap ${
                            galleryFilter === f.id
                              ? 'bg-[#D4AF37] text-[#0B0D11]'
                              : 'bg-[#12161E] text-slate-300 border border-white/10'
                          }`}
                        >
                          {f.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2 max-h-[260px] overflow-y-auto pr-1">
                    {filteredGallery.map((item) => (
                      <div
                        key={item.id}
                        className="rounded-xl overflow-hidden bg-[#12161E] border border-white/10 flex flex-col"
                      >
                        <div className="aspect-video bg-black relative overflow-hidden">
                          {item.mediaType === 'video' ? (
                            <div className="w-full h-full flex flex-col items-center justify-center bg-slate-950 gap-1">
                              <Film className="w-5 h-5 text-[#D4AF37]" />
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
                        <div className="p-1.5 space-y-1">
                          <p className="text-[10px] font-medium text-white truncate">{item.name}</p>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() =>
                                applyMediaToSlide(
                                  item,
                                  item.mediaType === 'video' ? 'media' : uploadTarget
                                )
                              }
                              className="flex-1 min-h-[28px] px-1.5 rounded bg-[#D4AF37] hover:bg-[#E5C158] text-[10px] font-semibold text-[#0B0D11] whitespace-nowrap"
                            >
                              {item.mediaType === 'video'
                                ? 'Video'
                                : uploadTarget === 'background'
                                ? 'Fondo'
                                : 'Principal'}
                            </button>
                            {item.mediaType === 'image' && (
                              <>
                                <button
                                  type="button"
                                  onClick={() =>
                                    applyMediaToSlide(
                                      item,
                                      uploadTarget === 'background' ? 'media' : 'background'
                                    )
                                  }
                                  className="min-h-[28px] px-1.5 rounded bg-white/8 hover:bg-white/15 text-[10px] text-slate-200"
                                >
                                  {uploadTarget === 'background' ? 'Princ.' : 'Fondo'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    startEditingImageWithGemini(item.downloadUrl, item.name, item.name)
                                  }
                                  className="min-h-[28px] px-1.5 rounded bg-[#D4AF37]/15 text-[10px] text-[#E5C158]"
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

            {/* TAB 3: ESTILOS */}
            {activeTab === 'styles' && (
              <div className="space-y-4">
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-xs font-semibold text-white">
                      Estilos visuales curados (1 clic)
                    </span>
                    <span className="text-[11px] text-slate-400">
                      Aplica paleta, iluminación y tipografía armonizada
                    </span>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2">
                    {STYLE_PRESETS.map((preset) => {
                      const active = design.stylePreset === preset.id;
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() =>
                            patchDraft({
                              ...preset.patch,
                              design: { ...(draft.design || {}), ...preset.designPatch },
                            })
                          }
                          title={preset.description}
                          className={`rounded-xl p-2 border text-left space-y-1.5 transition-colors ${
                            active
                              ? 'border-[#D4AF37] bg-[#D4AF37]/15'
                              : 'border-white/10 bg-[#0B0D11] hover:border-white/25'
                          }`}
                        >
                          <div
                            className="h-9 rounded-lg flex items-center justify-center border border-white/10"
                            style={{ background: preset.previewBg }}
                          >
                            <span
                              className="text-xs font-semibold"
                              style={{ color: preset.previewAccent }}
                            >
                              Aa
                            </span>
                          </div>
                          <span className="block text-[11px] font-semibold text-white truncate">
                            {preset.label}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Slide Layout Templates & Transition */}
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 pt-3 border-t border-white/10">
                  <div className="lg:col-span-9 space-y-2">
                    <span className="block text-xs font-semibold text-slate-200">
                      Formato de esta diapositiva
                    </span>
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
                                mediaType: resolveMediaTypeForTemplate(
                                  tpl.id,
                                  draft.mediaUrl,
                                  draft.mediaType
                                ),
                              })
                            }
                            className={`min-h-[40px] px-3 py-2 rounded-xl border text-left text-xs font-medium leading-tight transition-colors ${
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
                  <div className="lg:col-span-3 space-y-2">
                    <label className="block text-xs font-semibold text-slate-200">
                      Transición al proyectar
                    </label>
                    <select
                      value={draft.transition}
                      onChange={(e) => patchDraft({ transition: e.target.value as SlideTransition })}
                      className="w-full h-11 px-3 rounded-xl bg-[#0B0D11] border border-white/12 text-xs text-white"
                    >
                      <option value="fade">Desvanecimiento suave</option>
                      <option value="slide">Deslizamiento</option>
                      <option value="zoom">Acercamiento</option>
                      <option value="none">Sin transición</option>
                    </select>
                  </div>
                </div>
              </div>
            )}

            {/* TAB 4: POSICIÓN Y CAPAS */}
            {activeTab === 'layers' && (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
                {/* 9-Zone Snap Grid + Quick Center & Align */}
                <div className="lg:col-span-5 bg-[#0B0D11] border border-white/10 rounded-xl p-3.5 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-white">
                      Ubicación de zona en pantalla 16:9
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        patchDraft({
                          textPosition: getDefaultTextPosition(draft.template),
                          textOffsetX: 0,
                          textOffsetY: 0,
                          design: {
                            ...(draft.design || {}),
                            textScale: 1,
                            textRotation: 0,
                            mediaOffsetX: 0,
                            mediaOffsetY: 0,
                            mediaScale: 1,
                            mediaRotation: 0,
                            bgOffsetX: 0,
                            bgOffsetY: 0,
                            bgScale: 1,
                          },
                        })
                      }
                      className="text-[11px] text-[#E5C158] hover:underline flex items-center gap-1"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>Centrar todo</span>
                    </button>
                  </div>

                  <div className="grid grid-cols-3 gap-1.5">
                    {TEXT_POSITION_GRID.map((zone) => {
                      const currentPos = draft.textPosition || getDefaultTextPosition(draft.template);
                      const active =
                        currentPos === zone.id &&
                        (draft.textOffsetX ?? 0) === 0 &&
                        (draft.textOffsetY ?? 0) === 0;
                      return (
                        <button
                          key={zone.id}
                          type="button"
                          onClick={() =>
                            patchDraft({
                              textPosition: zone.id,
                              textOffsetX: 0,
                              textOffsetY: 0,
                            })
                          }
                          title={zone.label}
                          className={`min-h-[40px] p-1.5 rounded-lg border flex flex-col gap-1 transition-colors ${
                            active
                              ? 'bg-[#D4AF37]/20 border-[#D4AF37] text-[#E5C158]'
                              : 'bg-[#12161E] border-white/10 text-slate-300 hover:border-white/25'
                          }`}
                        >
                          <div className={`w-full h-2.5 flex ${zone.dotAlign}`}>
                            <span
                              className={`w-3.5 h-1 rounded-full ${
                                active ? 'bg-[#D4AF37]' : 'bg-slate-500'
                              }`}
                            />
                          </div>
                          <span className="text-[10px] font-medium leading-none truncate w-full text-center">
                            {zone.shortLabel}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Transform, Layer Ordering & Locking Controls */}
                <div className="lg:col-span-7 bg-[#0B0D11] border border-white/10 rounded-xl p-3.5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setLayerFocus('text');
                          setSelectedElement('text');
                        }}
                        className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap ${
                          layerFocus === 'text'
                            ? 'bg-[#D4AF37] text-[#0B0D11]'
                            : 'bg-[#12161E] text-slate-300 border border-white/10'
                        }`}
                      >
                        Capa: Texto
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setLayerFocus('media');
                          setSelectedElement('media');
                        }}
                        className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap ${
                          layerFocus === 'media'
                            ? 'bg-[#D4AF37] text-[#0B0D11]'
                            : 'bg-[#12161E] text-slate-300 border border-white/10'
                        }`}
                      >
                        Capa: Imagen
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setLayerFocus('background');
                          setSelectedElement('background');
                        }}
                        className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap ${
                          layerFocus === 'background'
                            ? 'bg-[#D4AF37] text-[#0B0D11]'
                            : 'bg-[#12161E] text-slate-300 border border-white/10'
                        }`}
                      >
                        Capa: Fondo
                      </button>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => patchDesign({ textLayerOrder: 'front' })}
                        className={`px-2.5 py-1.5 rounded-lg border text-[11px] flex items-center gap-1 whitespace-nowrap ${
                          (design.textLayerOrder ?? 'front') === 'front'
                            ? 'bg-[#D4AF37]/20 border-[#D4AF37] text-[#E5C158]'
                            : 'bg-[#12161E] border-white/10 text-slate-300'
                        }`}
                      >
                        <BringToFront className="w-3.5 h-3.5" />
                        <span>Texto al frente</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => patchDesign({ textLayerOrder: 'back' })}
                        className={`px-2.5 py-1.5 rounded-lg border text-[11px] flex items-center gap-1 whitespace-nowrap ${
                          design.textLayerOrder === 'back'
                            ? 'bg-[#D4AF37]/20 border-[#D4AF37] text-[#E5C158]'
                            : 'bg-[#12161E] border-white/10 text-slate-300'
                        }`}
                      >
                        <SendToBack className="w-3.5 h-3.5" />
                        <span>Imagen al frente</span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          layerFocus === 'background'
                            ? patchDesign({ lockBg: !design.lockBg })
                            : layerFocus === 'media'
                            ? patchDesign({ lockMedia: !design.lockMedia })
                            : patchDesign({ lockText: !design.lockText })
                        }
                        className={`px-2.5 py-1.5 rounded-lg border text-[11px] flex items-center gap-1 whitespace-nowrap ${
                          activeLayerLocked
                            ? 'bg-amber-500/20 border-amber-400/50 text-amber-200'
                            : 'bg-[#12161E] border-white/10 text-slate-300'
                        }`}
                      >
                        {activeLayerLocked ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
                        <span>{activeLayerLocked ? 'Bloqueado' : 'Bloquear'}</span>
                      </button>
                    </div>
                  </div>

                  {/* Sliders for X, Y, Scale, Rotation/Overlay */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-[11px]">
                    <div>
                      <div className="flex justify-between text-slate-400">
                        <span>Posición X</span>
                        <span className="font-mono-ui">
                          {layerFocus === 'background'
                            ? design.bgOffsetX ?? 0
                            : layerFocus === 'media'
                            ? design.mediaOffsetX ?? 0
                            : draft.textOffsetX ?? 0}
                          %
                        </span>
                      </div>
                      <input
                        type="range"
                        min={-45}
                        max={45}
                        step={1}
                        value={
                          layerFocus === 'background'
                            ? design.bgOffsetX ?? 0
                            : layerFocus === 'media'
                            ? design.mediaOffsetX ?? 0
                            : draft.textOffsetX ?? 0
                        }
                        onChange={(e) =>
                          layerFocus === 'background'
                            ? patchDesign({ bgOffsetX: Number(e.target.value) })
                            : layerFocus === 'media'
                            ? patchDesign({ mediaOffsetX: Number(e.target.value) })
                            : patchDraft({ textOffsetX: Number(e.target.value) })
                        }
                        className="w-full accent-[#D4AF37]"
                      />
                    </div>
                    <div>
                      <div className="flex justify-between text-slate-400">
                        <span>Posición Y</span>
                        <span className="font-mono-ui">
                          {layerFocus === 'background'
                            ? design.bgOffsetY ?? 0
                            : layerFocus === 'media'
                            ? design.mediaOffsetY ?? 0
                            : draft.textOffsetY ?? 0}
                          %
                        </span>
                      </div>
                      <input
                        type="range"
                        min={-45}
                        max={45}
                        step={1}
                        value={
                          layerFocus === 'background'
                            ? design.bgOffsetY ?? 0
                            : layerFocus === 'media'
                            ? design.mediaOffsetY ?? 0
                            : draft.textOffsetY ?? 0
                        }
                        onChange={(e) =>
                          layerFocus === 'background'
                            ? patchDesign({ bgOffsetY: Number(e.target.value) })
                            : layerFocus === 'media'
                            ? patchDesign({ mediaOffsetY: Number(e.target.value) })
                            : patchDraft({ textOffsetY: Number(e.target.value) })
                        }
                        className="w-full accent-[#D4AF37]"
                      />
                    </div>
                    <div>
                      <div className="flex justify-between text-slate-400">
                        <span>Tamaño</span>
                        <span className="font-mono-ui">
                          {(layerFocus === 'background'
                            ? design.bgScale ?? 1
                            : layerFocus === 'media'
                            ? design.mediaScale ?? 1
                            : design.textScale ?? 1
                          ).toFixed(2)}
                          x
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0.4}
                        max={2.2}
                        step={0.05}
                        value={
                          layerFocus === 'background'
                            ? design.bgScale ?? 1
                            : layerFocus === 'media'
                            ? design.mediaScale ?? 1
                            : design.textScale ?? 1
                        }
                        onChange={(e) =>
                          layerFocus === 'background'
                            ? patchDesign({ bgScale: Number(e.target.value) })
                            : layerFocus === 'media'
                            ? patchDesign({ mediaScale: Number(e.target.value) })
                            : patchDesign({ textScale: Number(e.target.value) })
                        }
                        className="w-full accent-[#D4AF37]"
                      />
                    </div>
                    {layerFocus === 'background' ? (
                      <div>
                        <div className="flex justify-between text-slate-400">
                          <span>Oscurecer</span>
                          <span className="font-mono-ui">
                            {Math.round((design.bgOverlayOpacity ?? 0.45) * 100)}%
                          </span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={0.85}
                          step={0.05}
                          value={design.bgOverlayOpacity ?? 0.45}
                          onChange={(e) =>
                            patchDesign({ bgOverlayOpacity: Number(e.target.value) })
                          }
                          className="w-full accent-[#D4AF37]"
                        />
                      </div>
                    ) : (
                      <div>
                        <div className="flex justify-between text-slate-400">
                          <span className="flex items-center gap-1">
                            <RotateCw className="w-3 h-3" />
                            Rotar
                          </span>
                          <span className="font-mono-ui">
                            {layerFocus === 'media'
                              ? design.mediaRotation ?? 0
                              : design.textRotation ?? 0}
                            °
                          </span>
                        </div>
                        <input
                          type="range"
                          min={-45}
                          max={45}
                          step={1}
                          value={
                            layerFocus === 'media'
                              ? design.mediaRotation ?? 0
                              : design.textRotation ?? 0
                          }
                          onChange={(e) =>
                            layerFocus === 'media'
                              ? patchDesign({ mediaRotation: Number(e.target.value) })
                              : patchDesign({ textRotation: Number(e.target.value) })
                          }
                          className="w-full accent-[#D4AF37]"
                        />
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* TAB 5: FONDOS */}
            {activeTab === 'backgrounds' && (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
                <div className="lg:col-span-5 bg-[#0B0D11] border border-white/10 rounded-xl p-3.5 space-y-3">
                  <div>
                    <span className="block text-xs font-semibold text-white mb-2">
                      Colores sólidos
                    </span>
                    <div className="flex flex-wrap items-center gap-2">
                      {PRESET_COLORS.map((hex) => (
                        <button
                          key={hex}
                          type="button"
                          onClick={() =>
                            patchDraft({
                              backgroundColor: hex,
                              textColor: hex === '#F8FAFC' ? '#0B0D11' : '#F8FAFC',
                              design: { ...(draft.design || {}), backgroundGradient: '' },
                            })
                          }
                          style={{ backgroundColor: hex }}
                          className={`w-8 h-8 rounded-lg border ${
                            draft.backgroundColor === hex && !design.backgroundGradient
                              ? 'border-[#D4AF37] ring-2 ring-[#D4AF37]/40'
                              : 'border-white/20'
                          }`}
                          aria-label={`Color ${hex}`}
                        />
                      ))}
                      <input
                        type="color"
                        value={draft.backgroundColor}
                        onChange={(e) =>
                          patchDraft({
                            backgroundColor: e.target.value,
                            design: { ...(draft.design || {}), backgroundGradient: '' },
                          })
                        }
                        className="w-8 h-8 rounded bg-transparent cursor-pointer border border-white/15"
                      />
                    </div>
                  </div>

                  <div className="pt-2 border-t border-white/10">
                    <span className="block text-xs font-semibold text-white mb-2">
                      Degradados
                    </span>
                    <div className="grid grid-cols-4 gap-1.5">
                      {GRADIENT_PRESETS.map((g) => {
                        const active = (design.backgroundGradient || '') === g.value;
                        return (
                          <button
                            key={g.id}
                            type="button"
                            onClick={() =>
                              patchDraft({
                                textColor: g.id === 'luminous-ivory' ? '#0B0D11' : '#F8FAFC',
                                design: { ...(draft.design || {}), backgroundGradient: g.value },
                              })
                            }
                            className={`rounded-lg p-1 border text-center space-y-1 ${
                              active ? 'border-[#D4AF37]' : 'border-white/10 hover:border-white/25'
                            }`}
                          >
                            <div
                              className="h-6 rounded"
                              style={{ background: g.value || '#0B0D11' }}
                            />
                            <span className="block text-[9px] text-slate-300 truncate">{g.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="pt-2 border-t border-white/10">
                    <span className="block text-xs font-semibold text-white mb-2">
                      Efectos de iluminación
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {LIGHTING_EFFECTS.map((ef) => (
                        <button
                          key={ef.id}
                          type="button"
                          onClick={() => patchDesign({ lightingEffect: ef.id })}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-medium ${
                            (design.lightingEffect ?? 'none') === ef.id
                              ? 'bg-[#D4AF37] text-[#0B0D11]'
                              : 'bg-[#12161E] text-slate-300 border border-white/10'
                          }`}
                        >
                          {ef.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Background Images, Direct Background Editor & Ambient Loop Videos */}
                <div className="lg:col-span-7 bg-[#0B0D11] border border-white/10 rounded-xl p-3.5 space-y-3">
                  {hasVisualBackground && (
                    <div className="bg-[#12161E] border border-[#D4AF37]/30 rounded-xl p-3 space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-white">
                          Editar fondo actual
                        </span>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => patchDesign({ bgFit: 'cover' })}
                            className={`px-2 py-1 rounded-lg text-[11px] font-medium border whitespace-nowrap ${
                              (design.bgFit ?? 'cover') === 'cover'
                                ? 'bg-[#D4AF37] border-[#D4AF37] text-[#0B0D11]'
                                : 'bg-[#0B0D11] border-white/10 text-slate-300'
                            }`}
                          >
                            Llenar 16:9
                          </button>
                          <button
                            type="button"
                            onClick={() => patchDesign({ bgFit: 'contain' })}
                            className={`px-2 py-1 rounded-lg text-[11px] font-medium border whitespace-nowrap ${
                              design.bgFit === 'contain'
                                ? 'bg-[#D4AF37] border-[#D4AF37] text-[#0B0D11]'
                                : 'bg-[#0B0D11] border-white/10 text-slate-300'
                            }`}
                          >
                            Imagen completa
                          </button>
                          {draft.backgroundImageUrl && (
                            <button
                              type="button"
                              onClick={() => {
                                setAiTargetSlot('background');
                                startEditingImageWithGemini(
                                  draft.backgroundImageUrl,
                                  draft.title || 'Fondo de diapositiva',
                                  'Fondo 16:9'
                                );
                              }}
                              className="px-2.5 py-1 rounded-lg text-[11px] font-medium bg-[#D4AF37]/15 border border-[#D4AF37]/40 text-[#E5C158] hover:bg-[#D4AF37]/25 flex items-center gap-1 whitespace-nowrap"
                            >
                              <Wand2 className="w-3 h-3" />
                              <span>Editar fondo con IA</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() =>
                              patchDesign({
                                bgScale: 1,
                                bgOffsetX: 0,
                                bgOffsetY: 0,
                                bgFit: 'cover',
                                bgOverlayOpacity: 0.45,
                                bgBlur: 0,
                              })
                            }
                            className="text-[11px] text-[#E5C158] hover:underline whitespace-nowrap"
                          >
                            Restablecer
                          </button>
                        </div>
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 text-[11px]">
                        <div>
                          <div className="flex justify-between text-slate-400">
                            <span>Zoom</span>
                            <span className="font-mono-ui">{(design.bgScale ?? 1).toFixed(2)}x</span>
                          </div>
                          <input
                            type="range"
                            min={0.4}
                            max={2.2}
                            step={0.05}
                            value={design.bgScale ?? 1}
                            onChange={(e) => patchDesign({ bgScale: Number(e.target.value) })}
                            className="w-full accent-[#D4AF37]"
                          />
                        </div>
                        <div>
                          <div className="flex justify-between text-slate-400">
                            <span>Mover X</span>
                            <span className="font-mono-ui">{design.bgOffsetX ?? 0}%</span>
                          </div>
                          <input
                            type="range"
                            min={-45}
                            max={45}
                            step={1}
                            value={design.bgOffsetX ?? 0}
                            onChange={(e) => patchDesign({ bgOffsetX: Number(e.target.value) })}
                            className="w-full accent-[#D4AF37]"
                          />
                        </div>
                        <div>
                          <div className="flex justify-between text-slate-400">
                            <span>Mover Y</span>
                            <span className="font-mono-ui">{design.bgOffsetY ?? 0}%</span>
                          </div>
                          <input
                            type="range"
                            min={-45}
                            max={45}
                            step={1}
                            value={design.bgOffsetY ?? 0}
                            onChange={(e) => patchDesign({ bgOffsetY: Number(e.target.value) })}
                            className="w-full accent-[#D4AF37]"
                          />
                        </div>
                        <div>
                          <div className="flex justify-between text-slate-400">
                            <span>Oscurecer</span>
                            <span className="font-mono-ui">
                              {Math.round((design.bgOverlayOpacity ?? 0.45) * 100)}%
                            </span>
                          </div>
                          <input
                            type="range"
                            min={0}
                            max={0.85}
                            step={0.05}
                            value={design.bgOverlayOpacity ?? 0.45}
                            onChange={(e) =>
                              patchDesign({ bgOverlayOpacity: Number(e.target.value) })
                            }
                            className="w-full accent-[#D4AF37]"
                          />
                        </div>
                        <div>
                          <div className="flex justify-between text-slate-400">
                            <span>Desenfoque</span>
                            <span className="font-mono-ui">{design.bgBlur ?? 0}px</span>
                          </div>
                          <input
                            type="range"
                            min={0}
                            max={12}
                            step={1}
                            value={design.bgBlur ?? 0}
                            onChange={(e) => patchDesign({ bgBlur: Number(e.target.value) })}
                            className="w-full accent-[#D4AF37]"
                          />
                        </div>
                      </div>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-white">
                      Imágenes y videos de fondo 16:9
                    </span>
                    <div className="flex items-center gap-2">
                      {hasVisualBackground && (
                        <button
                          type="button"
                          onClick={() =>
                            patchDraft({
                              backgroundImageUrl: '',
                              design: {
                                ...(draft.design || {}),
                                backgroundVideoUrl: '',
                                bgScale: 1,
                                bgOffsetX: 0,
                                bgOffsetY: 0,
                              },
                            })
                          }
                          className="text-[11px] text-red-300 hover:underline"
                        >
                          Quitar fondo visual
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setUploadTarget('background');
                          setActiveTab('media');
                        }}
                        className="text-[11px] text-[#E5C158] hover:underline"
                      >
                        Subir imagen o video
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                    {allAvailableMedia
                      .filter((a) => a.mediaType === 'image')
                      .slice(0, 12)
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
                          title={bg.name}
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

                  {/* Ambient Videos if available */}
                  {allAvailableMedia.some((m) => m.mediaType === 'video') && (
                    <div className="pt-2 border-t border-white/10 space-y-1.5">
                      <span className="block text-[11px] font-medium text-slate-300">
                        Videos disponibles para fondo ambiental en bucle
                      </span>
                      <div className="flex flex-wrap gap-1.5">
                        {allAvailableMedia
                          .filter((m) => m.mediaType === 'video')
                          .slice(0, 6)
                          .map((vid) => (
                            <button
                              key={vid.id}
                              type="button"
                              onClick={() => applyMediaToSlide(vid, 'bgVideo')}
                              className={`px-2.5 py-1.5 rounded-lg border text-[11px] flex items-center gap-1.5 ${
                                design.backgroundVideoUrl === vid.downloadUrl
                                  ? 'bg-[#D4AF37] border-[#D4AF37] text-[#0B0D11] font-semibold'
                                  : 'bg-[#12161E] border-white/10 text-slate-200'
                              }`}
                            >
                              <Video className="w-3 h-3" />
                              <span className="max-w-[140px] truncate">{vid.name}</span>
                            </button>
                          ))}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* TAB 6: INTELIGENCIA ARTIFICIAL */}
            {activeTab === 'ai' && (
              <div className="space-y-3.5">
                {/* AI Studio Mode Switcher */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setAiMode('images')}
                      className={`min-h-[36px] px-3 rounded-lg text-xs font-semibold ${
                        aiMode === 'images'
                          ? 'bg-[#D4AF37] text-[#0B0D11]'
                          : 'bg-[#0B0D11] border border-white/10 text-slate-300 hover:text-white'
                      }`}
                    >
                      Crear / Editar Imágenes y Fondos
                    </button>
                    <button
                      type="button"
                      onClick={() => setAiMode('compositions')}
                      className={`min-h-[36px] px-3 rounded-lg text-xs font-semibold ${
                        aiMode === 'compositions'
                          ? 'bg-[#D4AF37] text-[#0B0D11]'
                          : 'bg-[#0B0D11] border border-white/10 text-slate-300 hover:text-white'
                      }`}
                    >
                      Sugerir Composiciones
                    </button>
                    <button
                      type="button"
                      onClick={() => setAiMode('biblical_slides')}
                      className={`min-h-[36px] px-3 rounded-lg text-xs font-semibold ${
                        aiMode === 'biblical_slides'
                          ? 'bg-[#D4AF37] text-[#0B0D11]'
                          : 'bg-[#0B0D11] border border-white/10 text-slate-300 hover:text-white'
                      }`}
                    >
                      Diseñar desde Contenido Bíblico
                    </button>
                  </div>

                  <span className="text-[11px] font-mono-ui text-slate-400 tabular-nums">
                    Tope mensual: {formatClp(imageQuota.estimatedSpentClp)} /{' '}
                    {formatClp(imageQuota.monthlyBudgetClp)} · {imageQuota.imagesCount} creadas
                  </span>
                </div>

                {aiMode === 'images' && (() => {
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
                    <form onSubmit={handleGenerateWithGemini} className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                      <div className="lg:col-span-7 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => setAiTargetSlot('background')}
                              className={`px-2.5 py-1 rounded-lg text-[11px] font-medium ${
                                aiTargetSlot === 'background'
                                  ? 'bg-[#D4AF37]/20 border border-[#D4AF37] text-[#E5C158]'
                                  : 'bg-[#0B0D11] border border-white/10 text-slate-300'
                              }`}
                            >
                              Destino: Fondo 16:9
                            </button>
                            <button
                              type="button"
                              onClick={() => setAiTargetSlot('media')}
                              className={`px-2.5 py-1 rounded-lg text-[11px] font-medium ${
                                aiTargetSlot === 'media'
                                  ? 'bg-[#D4AF37]/20 border border-[#D4AF37] text-[#E5C158]'
                                  : 'bg-[#0B0D11] border border-white/10 text-slate-300'
                              }`}
                            >
                              Destino: Imagen principal
                            </button>
                          </div>
                          <div className="flex items-center gap-1.5">
                            {referenceImage && (
                              <button
                                type="button"
                                onClick={() => {
                                  setReferenceImage(null);
                                  setAiPrompt('');
                                }}
                                className="px-2.5 py-1 rounded-lg bg-white/8 text-[11px] text-slate-200 flex items-center gap-1"
                              >
                                <RotateCcw className="w-3 h-3" />
                                <span>Nueva</span>
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => setShowAiOptions((v) => !v)}
                              className="px-2.5 py-1 rounded-lg bg-[#0B0D11] border border-white/12 text-[11px] text-slate-300 flex items-center gap-1"
                            >
                              <SlidersHorizontal className="w-3 h-3" />
                              <span>Ajustes</span>
                            </button>
                          </div>
                        </div>

                        {showAiOptions && (
                          <div className="grid grid-cols-3 gap-2 p-2.5 rounded-xl bg-[#0B0D11] border border-white/10">
                            <select
                              value={aiStyle}
                              onChange={(e) => setAiStyle(e.target.value as typeof aiStyle)}
                              className="h-9 px-2 rounded-lg bg-[#12161E] border border-white/12 text-xs text-white"
                            >
                              <option value="cinematic">Fotografía real</option>
                              <option value="minimalist">Minimalista</option>
                              <option value="oil_painting">Óleo</option>
                              <option value="illustration">Ilustración</option>
                            </select>
                            <select
                              value={aiAspectRatio}
                              onChange={(e) => setAiAspectRatio(e.target.value as typeof aiAspectRatio)}
                              className="h-9 px-2 rounded-lg bg-[#12161E] border border-white/12 text-xs text-white"
                            >
                              <option value="16:9">16:9 Panorámica</option>
                              <option value="4:3">4:3</option>
                              <option value="1:1">1:1</option>
                            </select>
                            <select
                              value={aiQuality}
                              onChange={(e) => setAiQuality(e.target.value as typeof aiQuality)}
                              className="h-9 px-2 rounded-lg bg-[#12161E] border border-white/12 text-xs text-white"
                            >
                              <option value="standard">Rápida (Bajo costo)</option>
                              <option value="hd">Alta calidad</option>
                            </select>
                          </div>
                        )}

                        <textarea
                          ref={aiPromptRef}
                          rows={2}
                          value={aiPrompt}
                          onChange={(e) => setAiPrompt(e.target.value)}
                          placeholder={
                            referenceImage
                              ? '¿Qué cambio quieres aplicar manteniendo esta misma imagen?'
                              : 'Describe la escena o fondo bíblico que deseas crear...'
                          }
                          className="w-full px-3.5 py-2 rounded-xl bg-[#0B0D11] border border-white/12 text-sm text-white focus:outline-none focus:border-[#D4AF37]"
                        />

                        <div className="flex flex-wrap gap-1.5">
                          {(referenceImage ? GEMINI_QUICK_EDITS : GEMINI_QUICK_IDEAS).map((item) => (
                            <button
                              key={item.label}
                              type="button"
                              onClick={() => setAiPrompt(item.prompt)}
                              className="px-2.5 py-1 rounded-lg bg-[#0B0D11] hover:bg-white/10 border border-white/10 text-[11px] text-slate-300 hover:text-white"
                            >
                              {item.label}
                            </button>
                          ))}
                        </div>

                        <button
                          type="submit"
                          disabled={
                            aiGenerating || !aiPrompt.trim() || imageQuota.remainingBudgetClp < 40
                          }
                          className="w-full min-h-[42px] px-4 rounded-xl bg-[#D4AF37] text-[#0B0D11] text-xs font-bold flex items-center justify-center gap-2 hover:bg-[#E5C158] disabled:opacity-50"
                        >
                          {aiGenerating ? (
                            <>
                              <Loader2 className="w-4 h-4 animate-spin" />
                              <span>{referenceImage ? 'Aplicando cambio...' : 'Creando imagen...'}</span>
                            </>
                          ) : (
                            <>
                              <Wand2 className="w-4 h-4" />
                              <span>
                                {referenceImage
                                  ? 'Aplicar cambio conservando contexto'
                                  : 'Crear imagen con Gemini'}
                              </span>
                            </>
                          )}
                        </button>
                      </div>

                      {/* Right: Reference / Active Preview & Version Thread */}
                      <div className="lg:col-span-5 bg-[#0B0D11] border border-white/10 rounded-xl p-3 space-y-2.5">
                        {referenceImage ? (
                          <>
                            <div className="aspect-video rounded-lg overflow-hidden bg-black relative">
                              <img
                                src={referenceImage.url}
                                alt={referenceImage.label}
                                referrerPolicy="no-referrer"
                                className="w-full h-full object-cover"
                              />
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
                                className="min-h-[34px] rounded-lg bg-[#D4AF37] text-[#0B0D11] text-[11px] font-semibold"
                              >
                                Usar principal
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
                                className="min-h-[34px] rounded-lg bg-white/10 text-[11px] text-white"
                              >
                                Usar como fondo
                              </button>
                            </div>
                            {threadVersions.length > 1 && (
                              <div className="flex items-center gap-1.5 overflow-x-auto pt-1">
                                {threadVersions.map((ver, idx) => (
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
                                    className={`relative w-12 aspect-video rounded overflow-hidden border shrink-0 ${
                                      ver.url === referenceImage.url
                                        ? 'border-[#D4AF37]'
                                        : 'border-white/15 opacity-70'
                                    }`}
                                  >
                                    <img
                                      src={ver.url}
                                      alt={`v${idx + 1}`}
                                      referrerPolicy="no-referrer"
                                      className="w-full h-full object-cover"
                                    />
                                    <span className="absolute bottom-0 right-0 px-1 bg-black/75 text-[9px] text-white">
                                      v{idx + 1}
                                    </span>
                                  </button>
                                ))}
                              </div>
                            )}
                          </>
                        ) : activeSlideImg ? (
                          <div className="space-y-2">
                            <p className="text-xs text-slate-300">
                              Selecciona una imagen actual para seguir editándola con IA sin perder su contexto:
                            </p>
                            <div className="flex flex-wrap gap-2">
                              {draft.mediaType === 'image' && draft.mediaUrl && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    startEditingImageWithGemini(
                                      draft.mediaUrl,
                                      draft.title || 'Imagen principal',
                                      'Imagen principal'
                                    )
                                  }
                                  className="px-3 py-2 rounded-lg bg-[#12161E] border border-white/15 hover:border-[#D4AF37] text-xs text-white"
                                >
                                  Editar imagen principal
                                </button>
                              )}
                              {draft.backgroundImageUrl && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    startEditingImageWithGemini(
                                      draft.backgroundImageUrl,
                                      draft.title || 'Fondo 16:9',
                                      'Fondo 16:9'
                                    )
                                  }
                                  className="px-3 py-2 rounded-lg bg-[#12161E] border border-white/15 hover:border-[#D4AF37] text-xs text-white"
                                >
                                  Editar fondo 16:9
                                </button>
                              )}
                            </div>
                          </div>
                        ) : (
                          <p className="text-xs text-slate-400 py-6 text-center">
                            Aquí aparecerán tus imágenes generadas y su historial de versiones para iterar.
                          </p>
                        )}

                        {otherHistory.length > 0 && (
                          <div className="grid grid-cols-4 gap-1.5 pt-2 border-t border-white/10">
                            {otherHistory.slice(0, 4).map((item) => (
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
                                className="aspect-video rounded overflow-hidden border border-white/12 hover:border-[#D4AF37]"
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
                        )}
                      </div>
                    </form>
                  );
                })()}

                {aiMode === 'compositions' && (
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2 bg-[#0B0D11] border border-white/10 rounded-xl p-3">
                      <p className="text-xs text-slate-300">
                        Analiza el título y pasaje de esta diapositiva para sugerir ubicación, estilo y escena recomendada.
                      </p>
                      <button
                        type="button"
                        onClick={handleSuggestCompositions}
                        disabled={compositionLoading}
                        className="min-h-[38px] px-4 rounded-xl bg-[#D4AF37] text-[#0B0D11] text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap"
                      >
                        {compositionLoading ? (
                          <>
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            <span>Analizando...</span>
                          </>
                        ) : (
                          <>
                            <Sparkles className="w-3.5 h-3.5" />
                            <span>Sugerir composiciones</span>
                          </>
                        )}
                      </button>
                    </div>

                    {compositionSuggestions.length > 0 && (
                      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                        {compositionSuggestions.map((s, idx) => (
                          <div
                            key={`${s.name}_${idx}`}
                            className="bg-[#0B0D11] border border-white/12 rounded-xl p-3 flex flex-col justify-between gap-2.5"
                          >
                            <div className="space-y-1">
                              <p className="text-xs font-semibold text-white">{s.name}</p>
                              <p className="text-[11px] text-slate-400 leading-relaxed">{s.rationale}</p>
                            </div>
                            <div className="flex flex-wrap gap-1.5">
                              <button
                                type="button"
                                onClick={() => applyCompositionSuggestion(s)}
                                className="flex-1 min-h-[34px] px-2.5 rounded-lg bg-[#D4AF37] text-[#0B0D11] text-[11px] font-semibold"
                              >
                                Aplicar diseño
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setReferenceImage(null);
                                  setAiPrompt(s.suggestedImagePrompt);
                                  setAiMode('images');
                                }}
                                className="min-h-[34px] px-2.5 rounded-lg bg-white/8 text-[11px] text-[#E5C158]"
                              >
                                Crear fondo IA
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {aiMode === 'biblical_slides' && (
                  <form onSubmit={handleDesignFromBiblicalContent} className="space-y-3">
                    <div className="flex flex-col sm:flex-row gap-2.5">
                      <textarea
                        rows={2}
                        value={biblicalInput}
                        onChange={(e) => setBiblicalInput(e.target.value)}
                        placeholder="Pega un pasaje bíblico o bosquejo breve y Gemini diseñará las diapositivas listas para proyectar..."
                        className="flex-1 px-3.5 py-2 rounded-xl bg-[#0B0D11] border border-white/12 text-xs text-white focus:outline-none focus:border-[#D4AF37]"
                      />
                      <button
                        type="submit"
                        disabled={biblicalLoading || !biblicalInput.trim()}
                        className="min-h-[44px] px-4 rounded-xl bg-[#D4AF37] text-[#0B0D11] text-xs font-bold flex items-center justify-center gap-1.5 whitespace-nowrap disabled:opacity-50"
                      >
                        {biblicalLoading ? (
                          <>
                            <Loader2 className="w-4 h-4 animate-spin" />
                            <span>Diseñando...</span>
                          </>
                        ) : (
                          <>
                            <Sparkles className="w-4 h-4" />
                            <span>Diseñar diapositivas</span>
                          </>
                        )}
                      </button>
                    </div>

                    {biblicalSlidesResult.length > 0 && (
                      <div className="bg-[#0B0D11] border border-white/10 rounded-xl p-3 space-y-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-white">
                            {biblicalSlidesResult.length} diapositivas diseñadas listas para agregar
                          </span>
                          <button
                            type="button"
                            onClick={handleInsertGeneratedBiblicalSlides}
                            className="min-h-[34px] px-3 rounded-lg bg-[#D4AF37] text-[#0B0D11] text-xs font-semibold"
                          >
                            Agregar todas a la presentación
                          </button>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                          {biblicalSlidesResult.map((s, idx) => (
                            <div
                              key={`${s.title}_${idx}`}
                              className="p-2.5 rounded-lg bg-[#12161E] border border-white/10 space-y-1"
                            >
                              <p className="text-xs font-semibold text-white truncate">{s.title}</p>
                              {(s.scriptureRef || s.body) && (
                                <p className="text-[11px] text-slate-400 line-clamp-2">
                                  {s.scriptureRef || s.body}
                                </p>
                              )}
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </form>
                )}

                {aiError && (
                  <div className="bg-red-500/12 border border-red-500/35 rounded-xl p-3 text-xs text-red-200">
                    {aiError}
                  </div>
                )}
              </div>
            )}
          </>
        )}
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

      {/* Fullscreen Clean Public Preview Modal */}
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
            <SlideCanvas slide={draft} isPublicDisplay />
          </div>
        </div>
      )}

      {/* In-Editor Quick Bible Picker Modal */}
      <QuickBiblePickerModal
        open={showQuickBibleModal}
        hasActiveSlide={Boolean(draft)}
        initialQuery={draft?.scriptureRef || draft?.title || ''}
        onClose={() => setShowQuickBibleModal(false)}
        onInsertIntoCurrentSlide={async ({ reference, text, fontSize }) => {
          if (!draft) return;
          patchDraft({
            scriptureRef: reference.slice(0, 200),
            scriptureText: text.slice(0, 3000),
            fontSize,
          });
          onShowNotice?.(`Versículo ${reference} agregado a esta diapositiva.`);
        }}
        onCreateVerseSlide={async ({ reference, text, fontSize }) => {
          await onAddSlide('bible_verse', {
            title: reference.slice(0, 300),
            scriptureRef: reference.slice(0, 200),
            scriptureText: text.slice(0, 3000),
            fontSize,
          });
          onShowNotice?.(`Nueva diapositiva creada con ${reference}.`);
        }}
        onOpenFullBibleLibrary={onOpenBiblePicker}
      />
    </div>
  );
};
