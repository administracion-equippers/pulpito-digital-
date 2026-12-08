import React, { useEffect, useRef, useState } from 'react';
import {
  BookOpen,
  Check,
  Edit3,
  Image as ImageIcon,
  Lightbulb,
  Loader2,
  MessageSquareQuote,
  Plus,
  RefreshCw,
  Sparkles,
  Trash2,
  Wand2,
  X,
} from 'lucide-react';
import { QuickBiblePickerModal } from './QuickBiblePickerModal';
import { Presentation, Slide, SlideTemplate } from '../types';

export interface StudioGeneratedItem {
  id: string;
  category:
    | 'portada'
    | 'versiculo'
    | 'texto_importante'
    | 'contexto_biblico'
    | 'ejemplo_vida_diaria'
    | 'llamado';
  template: SlideTemplate;
  placement: 'background' | 'media';
  title: string;
  subtitle: string;
  importantText: string;
  scriptureRef: string;
  scriptureText: string;
  biblicalContext: string;
  dailyLifeExample: string;
  rememberPhrase: string;
  imagePrompt: string;
  imageUrl?: string;
  imageGenerating?: boolean;
  imageError?: string;
  addedToPresentation?: boolean;
}

export interface StudioPresentationSummary {
  presentationTitle: string;
  centralTheme: string;
  mainScripture: string;
  objective: string;
  introduction: string;
  development: string;
  conclusion: string;
}

interface CreateWithAIModalProps {
  open: boolean;
  onClose: () => void;
  activePresentation: Presentation | null;
  defaultBibleTranslation?: string;
  onAddStudioItems: (payload: {
    items: StudioGeneratedItem[];
    summary: StudioPresentationSummary | null;
    updatePresentationOutline: boolean;
    createNewPresentationTitle?: string;
  }) => Promise<void>;
}

const VALID_TEMPLATES = new Set<SlideTemplate>([
  'conference_title',
  'bible_verse',
  'image_with_text',
  'impact_quote',
  'explanatory_text',
  'conclusion',
  'congregation_question',
  'fullscreen_photo',
]);

const CATEGORY_LABELS: Record<StudioGeneratedItem['category'], string> = {
  portada: 'Portada',
  versiculo: 'Versículo bíblico',
  texto_importante: 'Texto importante',
  contexto_biblico: 'Contexto bíblico',
  ejemplo_vida_diaria: 'Ejemplo de vida diaria',
  llamado: 'Conclusión y llamado',
};

const VISUAL_STYLES: { id: 'cinematic' | 'oil_painting' | 'minimalist' | 'illustration'; label: string }[] = [
  { id: 'cinematic', label: 'Cinematográfico' },
  { id: 'oil_painting', label: 'Pintura al óleo' },
  { id: 'minimalist', label: 'Minimalista' },
  { id: 'illustration', label: 'Ilustración bíblica' },
];

const TEMPLATE_OPTIONS: { id: SlideTemplate; label: string }[] = [
  { id: 'conference_title', label: 'Portada de conferencia' },
  { id: 'bible_verse', label: 'Versículo bíblico' },
  { id: 'image_with_text', label: 'Imagen con texto' },
  { id: 'impact_quote', label: 'Frase de impacto' },
  { id: 'explanatory_text', label: 'Texto explicativo' },
  { id: 'conclusion', label: 'Conclusión y llamado' },
];

function formatClp(amount: number): string {
  return `$${Math.max(0, Math.round(amount)).toLocaleString('es-CL')} CLP`;
}

export function studioItemToSlideFields(item: StudioGeneratedItem): {
  template: SlideTemplate;
  fields: Partial<Slide>;
} {
  const safeTemplate: SlideTemplate = VALID_TEMPLATES.has(item.template)
    ? item.template
    : item.placement === 'media' && item.imageUrl
    ? 'image_with_text'
    : 'explanatory_text';

  const resolvedTemplate: SlideTemplate =
    item.placement === 'media' && item.imageUrl && safeTemplate !== 'image_with_text'
      ? 'image_with_text'
      : safeTemplate;

  const isMediaSlot = item.placement === 'media' && Boolean(item.imageUrl);
  const bodyLines = [item.importantText?.trim()];
  if (item.category === 'ejemplo_vida_diaria' && item.dailyLifeExample?.trim() && !item.importantText?.includes(item.dailyLifeExample.slice(0, 20))) {
    bodyLines.push(item.dailyLifeExample.trim());
  }

  return {
    template: resolvedTemplate,
    fields: {
      title: (item.title || '').slice(0, 300),
      subtitle: (item.subtitle || CATEGORY_LABELS[item.category] || '').slice(0, 400),
      body: bodyLines.filter(Boolean).join('\n\n').slice(0, 4000),
      scriptureRef: (item.scriptureRef || '').slice(0, 200),
      scriptureText: (item.scriptureText || '').slice(0, 3000),
      mediaUrl: isMediaSlot ? item.imageUrl || '' : '',
      mediaType: isMediaSlot ? 'image' : 'none',
      backgroundImageUrl: !isMediaSlot && item.imageUrl ? item.imageUrl : '',
      fontFamily:
        resolvedTemplate === 'conference_title' ||
        resolvedTemplate === 'bible_verse' ||
        resolvedTemplate === 'impact_quote'
          ? 'serif'
          : 'sans',
      fontSize: resolvedTemplate === 'bible_verse' || resolvedTemplate === 'conference_title' ? 'lg' : 'md',
      design: isMediaSlot ? { mediaFit: 'contain' } : { bgFit: 'cover', bgOverlayOpacity: 0.48 },
      speakerCabin: {
        topic: (item.title || '').slice(0, 250),
        biblicalContext: (item.biblicalContext || '').slice(0, 3000),
        keyIdeas: (
          item.dailyLifeExample
            ? `Ejemplo de vida diaria:\n${item.dailyLifeExample}`
            : item.importantText || ''
        ).slice(0, 2000),
        rememberPhrases: (item.rememberPhrase || '').slice(0, 1500),
        privateSlideNotes: '',
      },
    },
  };
}

export const CreateWithAIModal: React.FC<CreateWithAIModalProps> = ({
  open,
  onClose,
  activePresentation,
  defaultBibleTranslation = 'RV1960',
  onAddStudioItems,
}) => {
  const [title, setTitle] = useState('');
  const [context, setContext] = useState('');
  const [scriptureRef, setScriptureRef] = useState('');
  const [scriptureText, setScriptureText] = useState('');
  const [visualStyle, setVisualStyle] = useState<'cinematic' | 'oil_painting' | 'minimalist' | 'illustration'>('cinematic');
  const [slideCount, setSlideCount] = useState<4 | 6 | 8>(6);
  const [autoGenerateImages, setAutoGenerateImages] = useState(true);
  const [applyOutlineToPreacher, setApplyOutlineToPreacher] = useState(true);

  const [generatingPlan, setGeneratingPlan] = useState(false);
  const [planError, setPlanError] = useState<string | null>(null);
  const [summary, setSummary] = useState<StudioPresentationSummary | null>(null);
  const [items, setItems] = useState<StudioGeneratedItem[]>([]);

  const [editingItemId, setEditingItemId] = useState<string | null>(null);
  const [imageEditPromptById, setImageEditPromptById] = useState<Record<string, string>>({});
  const [imageEditOpenId, setImageEditOpenId] = useState<string | null>(null);
  const [addingAll, setAddingAll] = useState(false);
  const [addingSingleId, setAddingSingleId] = useState<string | null>(null);
  const [showBiblePicker, setShowBiblePicker] = useState(false);
  const [remainingBudgetClp, setRemainingBudgetClp] = useState<number | null>(null);

  const cancelledRef = useRef(false);

  useEffect(() => {
    if (!open) return;
    cancelledRef.current = false;
    if (!title && activePresentation?.title) {
      setTitle(activePresentation.title);
    }
    if (!scriptureRef && activePresentation?.mainScripture) {
      setScriptureRef(activePresentation.mainScripture);
    }
    fetch('/api/gemini/image-quota')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data && typeof data.remainingBudgetClp === 'number') {
          setRemainingBudgetClp(data.remainingBudgetClp);
        }
      })
      .catch(() => undefined);

    return () => {
      cancelledRef.current = true;
    };
  }, [open]);

  if (!open) return null;

  const generateSingleImage = async (
    itemId: string,
    promptText: string,
    referenceImageUrl?: string
  ) => {
    setItems((prev) =>
      prev.map((it) =>
        it.id === itemId ? { ...it, imageGenerating: true, imageError: undefined } : it
      )
    );
    try {
      const resp = await fetch('/api/gemini/generate-image', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: promptText,
          style: visualStyle,
          aspectRatio: '16:9',
          quality: 'standard',
          referenceImageUrl: referenceImageUrl || undefined,
        }),
      });
      const data = await resp.json();
      if (data?.quota && typeof data.quota.remainingBudgetClp === 'number') {
        setRemainingBudgetClp(data.quota.remainingBudgetClp);
      }
      if (!resp.ok || !data.imageUrl) {
        throw new Error(data.error || 'No se pudo generar esta imagen.');
      }
      if (cancelledRef.current) return;
      setItems((prev) =>
        prev.map((it) =>
          it.id === itemId
            ? { ...it, imageUrl: String(data.imageUrl), imageGenerating: false, imageError: undefined }
            : it
        )
      );
    } catch (err) {
      if (cancelledRef.current) return;
      setItems((prev) =>
        prev.map((it) =>
          it.id === itemId
            ? {
                ...it,
                imageGenerating: false,
                imageError: err instanceof Error ? err.message : 'Error al generar la imagen.',
              }
            : it
        )
      );
    }
  };

  const handleGenerateStudioPackage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() && !context.trim() && !scriptureRef.trim()) {
      setPlanError('Escribe al menos un título, contexto o versículo bíblico.');
      return;
    }

    setPlanError(null);
    setGeneratingPlan(true);
    setEditingItemId(null);
    setImageEditOpenId(null);

    try {
      const resp = await fetch('/api/gemini/create-presentation-studio', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: title.trim(),
          context: context.trim(),
          scriptureRef: scriptureRef.trim(),
          scriptureText: scriptureText.trim(),
          slideCount,
          visualStyle,
        }),
      });
      const data = await resp.json();
      if (!resp.ok || !data.result) {
        throw new Error(data.error || 'No se pudo generar el contenido con IA.');
      }

      const resObj = data.result as {
        presentationTitle?: string;
        centralTheme?: string;
        mainScripture?: string;
        objective?: string;
        introduction?: string;
        development?: string;
        conclusion?: string;
        items?: Array<Partial<StudioGeneratedItem>>;
      };

      const nextSummary: StudioPresentationSummary = {
        presentationTitle: resObj.presentationTitle || title.trim() || 'Nueva Presentación',
        centralTheme: resObj.centralTheme || '',
        mainScripture: resObj.mainScripture || scriptureRef.trim(),
        objective: resObj.objective || '',
        introduction: resObj.introduction || '',
        development: resObj.development || '',
        conclusion: resObj.conclusion || '',
      };

      const rawItems = Array.isArray(resObj.items) ? resObj.items : [];
      const createdItems: StudioGeneratedItem[] = rawItems.map((raw, idx) => {
        const category = (
          raw.category && raw.category in CATEGORY_LABELS ? raw.category : 'texto_importante'
        ) as StudioGeneratedItem['category'];
        const template = (
          raw.template && VALID_TEMPLATES.has(raw.template as SlideTemplate)
            ? raw.template
            : category === 'portada'
            ? 'conference_title'
            : category === 'versiculo'
            ? 'bible_verse'
            : category === 'ejemplo_vida_diaria' || category === 'contexto_biblico'
            ? 'image_with_text'
            : category === 'llamado'
            ? 'conclusion'
            : 'impact_quote'
        ) as SlideTemplate;
        const placement: 'background' | 'media' =
          raw.placement === 'media' || template === 'image_with_text' ? 'media' : 'background';

        return {
          id: `st_${Date.now().toString(36)}_${idx}`,
          category,
          template,
          placement,
          title: String(raw.title || `Escena ${idx + 1}`),
          subtitle: String(raw.subtitle || CATEGORY_LABELS[category]),
          importantText: String(raw.importantText || ''),
          scriptureRef: String(raw.scriptureRef || (category === 'versiculo' ? scriptureRef.trim() : '')),
          scriptureText: String(
            raw.scriptureText || (category === 'versiculo' ? scriptureText.trim() : '')
          ),
          biblicalContext: String(raw.biblicalContext || ''),
          dailyLifeExample: String(raw.dailyLifeExample || ''),
          rememberPhrase: String(raw.rememberPhrase || ''),
          imagePrompt: String(raw.imagePrompt || `${raw.title || title}, peaceful warm biblical light`),
          imageGenerating: autoGenerateImages,
        };
      });

      setSummary(nextSummary);
      setItems(createdItems);
      setGeneratingPlan(false);

      if (autoGenerateImages && createdItems.length > 0) {
        // Generate professional images in clean pairs so cards populate rapidly and reliably
        for (let i = 0; i < createdItems.length; i += 2) {
          if (cancelledRef.current) break;
          const batch = createdItems.slice(i, i + 2);
          await Promise.all(
            batch.map((card) => generateSingleImage(card.id, card.imagePrompt))
          );
        }
      }
    } catch (err) {
      setPlanError(err instanceof Error ? err.message : 'Error al generar con IA.');
      setGeneratingPlan(false);
    }
  };

  const patchItem = (id: string, patch: Partial<StudioGeneratedItem>) => {
    setItems((prev) => prev.map((it) => (it.id === id ? { ...it, ...patch } : it)));
  };

  const removeItem = (id: string) => {
    setItems((prev) => prev.filter((it) => it.id !== id));
    if (editingItemId === id) setEditingItemId(null);
    if (imageEditOpenId === id) setImageEditOpenId(null);
  };

  const handleAddSingleItem = async (item: StudioGeneratedItem) => {
    setAddingSingleId(item.id);
    try {
      await onAddStudioItems({
        items: [item],
        summary: null,
        updatePresentationOutline: false,
        createNewPresentationTitle: !activePresentation
          ? summary?.presentationTitle || title.trim() || 'Nueva Presentación IA'
          : undefined,
      });
      patchItem(item.id, { addedToPresentation: true });
    } finally {
      setAddingSingleId(null);
    }
  };

  const handleAddAllItems = async () => {
    const pendingItems = items.filter((it) => !it.addedToPresentation);
    const toAdd = pendingItems.length > 0 ? pendingItems : items;
    if (toAdd.length === 0) return;

    setAddingAll(true);
    try {
      await onAddStudioItems({
        items: toAdd,
        summary,
        updatePresentationOutline: applyOutlineToPreacher,
        createNewPresentationTitle: !activePresentation
          ? summary?.presentationTitle || title.trim() || 'Nueva Presentación IA'
          : undefined,
      });
      setItems((prev) => prev.map((it) => ({ ...it, addedToPresentation: true })));
      onClose();
    } finally {
      setAddingAll(false);
    }
  };

  const readyImagesCount = items.filter((it) => Boolean(it.imageUrl)).length;
  const generatingImagesCount = items.filter((it) => Boolean(it.imageGenerating)).length;
  const pendingAddCount = items.filter((it) => !it.addedToPresentation).length;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-2 sm:p-5"
      onClick={onClose}
    >
      <div
        className="w-full max-w-6xl h-[94vh] sm:h-[90vh] bg-[#0F131A] border border-white/15 rounded-2xl flex flex-col overflow-hidden shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Studio Header */}
        <div className="px-5 py-3.5 bg-[#12161E] border-b border-white/10 flex items-center justify-between gap-4 shrink-0">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-[#D4AF37] shrink-0" />
              <h2 className="font-display text-xl sm:text-2xl font-semibold text-white truncate">
                Crear con IA
              </h2>
            </div>
            <p className="text-xs text-slate-400 truncate mt-0.5">
              Genera imágenes profesionales, textos clave, contexto bíblico y ejemplos de vida diaria listos para editar y agregar a tu presentación.
            </p>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            {remainingBudgetClp !== null && (
              <span className="hidden md:inline text-xs font-mono-ui text-slate-400 tabular-nums whitespace-nowrap">
                Disponible mes: {formatClp(remainingBudgetClp)}
              </span>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Cerrar Crear con IA"
              className="min-h-[40px] min-w-[40px] rounded-xl bg-white/6 hover:bg-white/12 text-slate-300 hover:text-white flex items-center justify-center"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Main Two-Column Studio Workspace */}
        <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-hidden">
          {/* LEFT BRIEF FORM */}
          <form
            onSubmit={handleGenerateStudioPackage}
            className="w-full lg:w-[370px] shrink-0 bg-[#12161E]/75 border-b lg:border-b-0 lg:border-r border-white/10 p-4 sm:p-5 space-y-3.5 overflow-y-auto max-h-[42vh] lg:max-h-none"
          >
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Título del mensaje o conferencia
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                maxLength={200}
                placeholder="Ej. En los negocios de mi Padre"
                className="w-full h-11 px-3.5 rounded-xl bg-[#0B0D11] border border-white/15 text-sm text-white focus:outline-none focus:border-[#D4AF37]"
              />
            </div>

            <div>
              <div className="flex items-center justify-between gap-2 mb-1.5">
                <label className="text-xs font-medium text-slate-300">
                  Versículo bíblico
                </label>
                <button
                  type="button"
                  onClick={() => setShowBiblePicker(true)}
                  className="text-[11px] font-semibold text-[#E5C158] hover:underline flex items-center gap-1 whitespace-nowrap"
                >
                  <BookOpen className="w-3.5 h-3.5" />
                  <span>Buscar en la Biblia</span>
                </button>
              </div>
              <input
                type="text"
                value={scriptureRef}
                onChange={(e) => setScriptureRef(e.target.value)}
                maxLength={200}
                placeholder="Ej. Lucas 2:49 (RV1960)"
                className="w-full h-11 px-3.5 rounded-xl bg-[#0B0D11] border border-white/15 text-sm text-[#E5C158] focus:outline-none focus:border-[#D4AF37]"
              />
              {scriptureText && (
                <div className="mt-1.5 p-2.5 rounded-xl bg-[#0B0D11] border border-[#D4AF37]/25 flex items-start justify-between gap-2">
                  <p className="text-[11px] text-slate-300 leading-relaxed line-clamp-3">
                    “{scriptureText}”
                  </p>
                  <button
                    type="button"
                    onClick={() => setScriptureText('')}
                    className="text-slate-500 hover:text-white shrink-0"
                    aria-label="Quitar texto del versículo"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Contexto, enfoque y audiencia
              </label>
              <textarea
                rows={4}
                value={context}
                onChange={(e) => setContext(e.target.value)}
                maxLength={2000}
                placeholder="Explica de qué trata tu enseñanza, a quién va dirigida y qué ejemplos cotidianos o énfasis deseas destacar..."
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#0B0D11] border border-white/15 text-sm text-white leading-relaxed focus:outline-none focus:border-[#D4AF37]"
              />
            </div>

            {/* Visual Style Selector */}
            <div>
              <span className="block text-xs font-medium text-slate-300 mb-1.5">
                Estilo de imágenes profesionales
              </span>
              <div className="grid grid-cols-2 gap-1.5">
                {VISUAL_STYLES.map((st) => (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => setVisualStyle(st.id)}
                    className={`min-h-[38px] px-2.5 rounded-xl border text-xs font-medium transition-colors whitespace-nowrap ${
                      visualStyle === st.id
                        ? 'bg-[#D4AF37] border-[#D4AF37] text-[#0B0D11] font-semibold'
                        : 'bg-[#0B0D11] border-white/10 text-slate-300 hover:border-white/25'
                    }`}
                  >
                    {st.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Slide Count + Auto Images */}
            <div className="flex items-center justify-between gap-2 pt-1">
              <span className="text-xs font-medium text-slate-300">Cantidad de escenas</span>
              <div className="inline-flex items-center p-0.5 rounded-xl bg-[#0B0D11] border border-white/10">
                {([4, 6, 8] as const).map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => setSlideCount(n)}
                    className={`min-h-[34px] px-3 rounded-lg text-xs font-semibold tabular-nums transition-colors ${
                      slideCount === n
                        ? 'bg-[#D4AF37] text-[#0B0D11]'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    {n}
                  </button>
                ))}
              </div>
            </div>

            <label className="flex items-center gap-2.5 text-xs text-slate-300 cursor-pointer select-none pt-1">
              <input
                type="checkbox"
                checked={autoGenerateImages}
                onChange={(e) => setAutoGenerateImages(e.target.checked)}
                className="w-4 h-4 accent-[#D4AF37] rounded"
              />
              <span>Generar imágenes profesionales 16:9 automáticamente</span>
            </label>

            {planError && (
              <p className="text-xs text-red-200 bg-red-500/10 border border-red-500/30 rounded-xl p-3">
                {planError}
              </p>
            )}

            <button
              type="submit"
              disabled={generatingPlan || generatingImagesCount > 0}
              className="w-full min-h-[48px] px-4 rounded-xl bg-[#D4AF37] hover:bg-[#E5C158] disabled:opacity-50 text-[#0B0D11] text-sm font-bold flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
            >
              {generatingPlan ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Creando textos y escenas...</span>
                </>
              ) : (
                <>
                  <Wand2 className="w-4 h-4" />
                  <span>Generar con IA</span>
                </>
              )}
            </button>
          </form>

          {/* RIGHT RESULTS STUDIO */}
          <div className="flex-1 min-w-0 flex flex-col overflow-hidden bg-[#0B0D11]">
            {items.length > 0 && (
              <div className="px-5 py-3 bg-[#12161E]/85 border-b border-white/10 flex flex-wrap items-center justify-between gap-3 shrink-0">
                <div className="min-w-0 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-300">
                    <span className="font-semibold text-white">
                      {items.length} diapositivas listas
                    </span>
                    <span className="text-slate-500">·</span>
                    <span className="font-mono-ui tabular-nums text-[#E5C158]">
                      {readyImagesCount}/{items.length} imágenes
                    </span>
                    {generatingImagesCount > 0 && (
                      <>
                        <span className="text-slate-500">·</span>
                        <span className="text-slate-400 flex items-center gap-1">
                          <Loader2 className="w-3 h-3 animate-spin text-[#D4AF37]" />
                          Generando visuales...
                        </span>
                      </>
                    )}
                  </div>
                  {summary && (
                    <label className="inline-flex items-center gap-2 text-[11px] text-slate-400 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={applyOutlineToPreacher}
                        onChange={(e) => setApplyOutlineToPreacher(e.target.checked)}
                        className="w-3.5 h-3.5 accent-[#D4AF37]"
                      />
                      <span>Guardar también el desarrollo completo en la ventana Predicador</span>
                    </label>
                  )}
                </div>

                <button
                  type="button"
                  disabled={addingAll || items.length === 0}
                  onClick={handleAddAllItems}
                  className="min-h-[42px] px-4 rounded-xl bg-[#D4AF37] hover:bg-[#E5C158] disabled:opacity-50 text-[#0B0D11] text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0"
                >
                  {addingAll ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Agregando...</span>
                    </>
                  ) : (
                    <>
                      <Plus className="w-4 h-4" />
                      <span>
                        {activePresentation
                          ? `Agregar todas (${pendingAddCount || items.length}) a la presentación`
                          : `Crear presentación con ${items.length} diapositivas`}
                      </span>
                    </>
                  )}
                </button>
              </div>
            )}

            <div className="flex-1 overflow-y-auto p-4 sm:p-5">
              {items.length === 0 && !generatingPlan ? (
                <div className="h-full flex flex-col items-center justify-center text-center max-w-xl mx-auto py-8 space-y-6">
                  <div className="space-y-2">
                    <div className="w-12 h-12 rounded-2xl bg-[#D4AF37]/15 border border-[#D4AF37]/35 flex items-center justify-center mx-auto">
                      <Sparkles className="w-6 h-6 text-[#D4AF37]" />
                    </div>
                    <h3 className="font-display text-2xl sm:text-3xl font-semibold text-white text-balance">
                      Estudio Completo de Presentación con IA
                    </h3>
                    <p className="text-sm text-slate-400 leading-relaxed">
                      Escribe a la izquierda el título, el contexto y el versículo bíblico. La IA creará un paquete editable con imágenes profesionales 16:9, textos clave para proyectar, contexto bíblico y ejemplos de la vida diaria.
                    </p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 w-full text-left">
                    <div className="p-3.5 rounded-xl bg-[#12161E] border border-white/10 space-y-1">
                      <ImageIcon className="w-4 h-4 text-[#D4AF37]" />
                      <p className="text-xs font-semibold text-white">Imágenes profesionales</p>
                      <p className="text-[11px] text-slate-400 leading-relaxed">
                        Visuales 16:9 limpios sin texto, listos para fondo o junto al contenido, editables con IA.
                      </p>
                    </div>
                    <div className="p-3.5 rounded-xl bg-[#12161E] border border-white/10 space-y-1">
                      <BookOpen className="w-4 h-4 text-[#D4AF37]" />
                      <p className="text-xs font-semibold text-white">Textos y contexto</p>
                      <p className="text-[11px] text-slate-400 leading-relaxed">
                        Frases claras para proyectar y trasfondo bíblico privado para tu ventana Predicador.
                      </p>
                    </div>
                    <div className="p-3.5 rounded-xl bg-[#12161E] border border-white/10 space-y-1">
                      <Lightbulb className="w-4 h-4 text-[#D4AF37]" />
                      <p className="text-xs font-semibold text-white">Ejemplos cotidianos</p>
                      <p className="text-[11px] text-slate-400 leading-relaxed">
                        Ilustraciones reales de vida diaria que conectan el pasaje con tu congregación.
                      </p>
                    </div>
                  </div>
                </div>
              ) : generatingPlan ? (
                <div className="h-full flex flex-col items-center justify-center text-center py-12 space-y-3">
                  <Loader2 className="w-8 h-8 animate-spin text-[#D4AF37]" />
                  <p className="text-sm font-semibold text-white">
                    Estructurando textos clave, contexto bíblico y ejemplos de vida diaria...
                  </p>
                  <p className="text-xs text-slate-400 max-w-md">
                    Enseguida se generarán automáticamente las imágenes profesionales 16:9 para cada escena.
                  </p>
                </div>
              ) : (
                <div className="space-y-4">
                  {/* Presentation Summary Strip */}
                  {summary && (
                    <div className="p-4 rounded-2xl bg-[#12161E] border border-[#D4AF37]/25 space-y-1.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h3 className="font-display text-lg font-semibold text-white">
                          {summary.presentationTitle}
                        </h3>
                        {summary.mainScripture && (
                          <span className="text-xs font-mono-ui text-[#E5C158]">
                            {summary.mainScripture}
                          </span>
                        )}
                      </div>
                      {summary.centralTheme && (
                        <p className="text-xs text-slate-300 leading-relaxed">
                          {summary.centralTheme}
                        </p>
                      )}
                    </div>
                  )}

                  {/* Generated Cards Grid */}
                  <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
                    {items.map((item, idx) => {
                      const isEditing = editingItemId === item.id;
                      const isImgEditOpen = imageEditOpenId === item.id;
                      const editImgInstruction = imageEditPromptById[item.id] || '';

                      return (
                        <div
                          key={item.id}
                          className="bg-[#12161E] border border-white/10 rounded-2xl overflow-hidden flex flex-col"
                        >
                          {/* Card Top Toolbar */}
                          <div className="px-3.5 py-2.5 border-b border-white/10 flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2 text-xs min-w-0">
                              <span className="font-mono-ui text-slate-400 tabular-nums">
                                {String(idx + 1).padStart(2, '0')}
                              </span>
                              <span className="text-slate-600">·</span>
                              <span className="font-semibold text-[#E5C158] truncate">
                                {CATEGORY_LABELS[item.category]}
                              </span>
                            </div>

                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={() =>
                                  patchItem(item.id, {
                                    placement:
                                      item.placement === 'background' ? 'media' : 'background',
                                    template:
                                      item.placement === 'background'
                                        ? 'image_with_text'
                                        : item.template === 'image_with_text'
                                        ? 'explanatory_text'
                                        : item.template,
                                  })
                                }
                                className="min-h-[30px] px-2 rounded-lg bg-[#0B0D11] border border-white/10 hover:border-white/25 text-[11px] text-slate-300 whitespace-nowrap"
                              >
                                {item.placement === 'background' ? 'Fondo 16:9' : 'Imagen + texto'}
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingItemId(isEditing ? null : item.id)}
                                className={`min-h-[30px] px-2 rounded-lg border text-[11px] font-medium flex items-center gap-1 whitespace-nowrap ${
                                  isEditing
                                    ? 'bg-[#D4AF37] border-[#D4AF37] text-[#0B0D11]'
                                    : 'bg-[#0B0D11] border-white/10 text-slate-200 hover:border-white/25'
                                }`}
                              >
                                <Edit3 className="w-3 h-3" />
                                <span>{isEditing ? 'Listo' : 'Editar'}</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => removeItem(item.id)}
                                aria-label="Eliminar escena"
                                className="min-h-[30px] min-w-[30px] rounded-lg bg-red-500/10 hover:bg-red-500/20 text-red-300 flex items-center justify-center"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>

                          {/* 16:9 Image Stage */}
                          <div className="relative aspect-video bg-[#0B0D11] border-b border-white/10 overflow-hidden">
                            {item.imageUrl ? (
                              <>
                                <img
                                  src={item.imageUrl}
                                  alt={item.title}
                                  referrerPolicy="no-referrer"
                                  className="w-full h-full object-cover"
                                />
                                <div className="absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-black/85 via-black/40 to-transparent pointer-events-none" />
                                <div className="absolute inset-x-3 bottom-2.5 flex items-end justify-between gap-2">
                                  <p className="font-display text-base font-semibold text-white drop-shadow line-clamp-1">
                                    {item.title}
                                  </p>
                                  {item.imageGenerating && (
                                    <Loader2 className="w-4 h-4 animate-spin text-[#D4AF37] shrink-0" />
                                  )}
                                </div>
                              </>
                            ) : item.imageGenerating ? (
                              <div className="w-full h-full flex flex-col items-center justify-center gap-2 text-xs text-slate-300">
                                <Loader2 className="w-6 h-6 animate-spin text-[#D4AF37]" />
                                <span>Generando imagen profesional 16:9...</span>
                              </div>
                            ) : (
                              <div className="w-full h-full flex flex-col items-center justify-center gap-2 p-4 text-center">
                                <ImageIcon className="w-6 h-6 text-slate-500" />
                                <p className="text-xs text-slate-400">
                                  {item.imageError || 'Sin imagen generada todavía'}
                                </p>
                                <button
                                  type="button"
                                  onClick={() => generateSingleImage(item.id, item.imagePrompt)}
                                  className="min-h-[34px] px-3 rounded-lg bg-[#D4AF37]/15 border border-[#D4AF37]/40 text-xs font-semibold text-[#E5C158] hover:bg-[#D4AF37]/25"
                                >
                                  Generar imagen 16:9
                                </button>
                              </div>
                            )}
                          </div>

                          {/* Image Action Strip */}
                          <div className="px-3.5 py-2 bg-[#0B0D11]/60 border-b border-white/10 flex flex-wrap items-center justify-between gap-1.5 text-[11px]">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <button
                                type="button"
                                disabled={item.imageGenerating}
                                onClick={() =>
                                  setImageEditOpenId(isImgEditOpen ? null : item.id)
                                }
                                className="min-h-[30px] px-2.5 rounded-lg bg-[#D4AF37]/15 border border-[#D4AF37]/35 hover:bg-[#D4AF37]/25 disabled:opacity-40 text-[#E5C158] font-medium flex items-center gap-1 whitespace-nowrap"
                              >
                                <Wand2 className="w-3 h-3" />
                                <span>{item.imageUrl ? 'Editar imagen IA' : 'Crear con instrucción'}</span>
                              </button>
                              <button
                                type="button"
                                disabled={item.imageGenerating}
                                onClick={() => generateSingleImage(item.id, item.imagePrompt)}
                                className="min-h-[30px] px-2.5 rounded-lg bg-white/6 hover:bg-white/12 disabled:opacity-40 text-slate-200 flex items-center gap-1 whitespace-nowrap"
                              >
                                <RefreshCw className="w-3 h-3" />
                                <span>Regenerar</span>
                              </button>
                            </div>
                            {item.imageUrl && (
                              <button
                                type="button"
                                onClick={() => patchItem(item.id, { imageUrl: undefined })}
                                className="text-slate-400 hover:text-red-300 whitespace-nowrap"
                              >
                                Quitar imagen
                              </button>
                            )}
                          </div>

                          {/* Inline AI Image Edit Box */}
                          {isImgEditOpen && (
                            <div className="px-3.5 py-2.5 bg-[#0B0D11] border-b border-white/10 flex items-center gap-2">
                              <input
                                type="text"
                                value={editImgInstruction}
                                onChange={(e) =>
                                  setImageEditPromptById((prev) => ({
                                    ...prev,
                                    [item.id]: e.target.value,
                                  }))
                                }
                                placeholder="Ej. Luz más cálida, enfoque más abierto, ambiente moderno..."
                                className="flex-1 h-9 px-3 rounded-lg bg-[#12161E] border border-white/15 text-xs text-white focus:outline-none focus:border-[#D4AF37]"
                              />
                              <button
                                type="button"
                                disabled={!editImgInstruction.trim() || item.imageGenerating}
                                onClick={() => {
                                  const instruction = editImgInstruction.trim();
                                  if (!instruction) return;
                                  setImageEditOpenId(null);
                                  generateSingleImage(
                                    item.id,
                                    item.imageUrl ? instruction : `${item.imagePrompt}. ${instruction}`,
                                    item.imageUrl
                                  );
                                }}
                                className="min-h-[36px] px-3 rounded-lg bg-[#D4AF37] hover:bg-[#E5C158] disabled:opacity-40 text-[#0B0D11] text-xs font-bold whitespace-nowrap"
                              >
                                Aplicar
                              </button>
                            </div>
                          )}

                          {/* Card Body: Read Mode vs Inline Editor */}
                          <div className="p-3.5 flex-1 space-y-2.5 text-xs">
                            {isEditing ? (
                              <div className="space-y-2.5">
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                  <div>
                                    <label className="block text-[11px] text-slate-400 mb-1">Título</label>
                                    <input
                                      type="text"
                                      value={item.title}
                                      onChange={(e) => patchItem(item.id, { title: e.target.value })}
                                      className="w-full h-9 px-2.5 rounded-lg bg-[#0B0D11] border border-white/12 text-xs text-white focus:outline-none focus:border-[#D4AF37]"
                                    />
                                  </div>
                                  <div>
                                    <label className="block text-[11px] text-slate-400 mb-1">Plantilla</label>
                                    <select
                                      value={item.template}
                                      onChange={(e) =>
                                        patchItem(item.id, {
                                          template: e.target.value as SlideTemplate,
                                        })
                                      }
                                      className="w-full h-9 px-2.5 rounded-lg bg-[#0B0D11] border border-white/12 text-xs text-white focus:outline-none focus:border-[#D4AF37]"
                                    >
                                      {TEMPLATE_OPTIONS.map((t) => (
                                        <option key={t.id} value={t.id}>
                                          {t.label}
                                        </option>
                                      ))}
                                    </select>
                                  </div>
                                </div>

                                <div>
                                  <label className="block text-[11px] text-slate-400 mb-1">
                                    Texto importante (se proyecta en pantalla)
                                  </label>
                                  <textarea
                                    rows={2}
                                    value={item.importantText}
                                    onChange={(e) =>
                                      patchItem(item.id, { importantText: e.target.value })
                                    }
                                    className="w-full px-2.5 py-2 rounded-lg bg-[#0B0D11] border border-white/12 text-xs text-white focus:outline-none focus:border-[#D4AF37]"
                                  />
                                </div>

                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                  <div>
                                    <label className="block text-[11px] text-slate-400 mb-1">
                                      Cita bíblica
                                    </label>
                                    <input
                                      type="text"
                                      value={item.scriptureRef}
                                      onChange={(e) =>
                                        patchItem(item.id, { scriptureRef: e.target.value })
                                      }
                                      className="w-full h-9 px-2.5 rounded-lg bg-[#0B0D11] border border-white/12 text-xs text-[#E5C158] focus:outline-none focus:border-[#D4AF37]"
                                    />
                                  </div>
                                  <div>
                                    <label className="block text-[11px] text-slate-400 mb-1">
                                      Frase para recordar (Predicador)
                                    </label>
                                    <input
                                      type="text"
                                      value={item.rememberPhrase}
                                      onChange={(e) =>
                                        patchItem(item.id, { rememberPhrase: e.target.value })
                                      }
                                      className="w-full h-9 px-2.5 rounded-lg bg-[#0B0D11] border border-white/12 text-xs text-white focus:outline-none focus:border-[#D4AF37]"
                                    />
                                  </div>
                                </div>

                                {item.scriptureRef && (
                                  <div>
                                    <label className="block text-[11px] text-slate-400 mb-1">
                                      Texto del versículo
                                    </label>
                                    <textarea
                                      rows={2}
                                      value={item.scriptureText}
                                      onChange={(e) =>
                                        patchItem(item.id, { scriptureText: e.target.value })
                                      }
                                      className="w-full px-2.5 py-2 rounded-lg bg-[#0B0D11] border border-white/12 text-xs text-slate-100 focus:outline-none focus:border-[#D4AF37]"
                                    />
                                  </div>
                                )}

                                <div>
                                  <label className="block text-[11px] text-slate-400 mb-1">
                                    Contexto bíblico (privado Predicador)
                                  </label>
                                  <textarea
                                    rows={2}
                                    value={item.biblicalContext}
                                    onChange={(e) =>
                                      patchItem(item.id, { biblicalContext: e.target.value })
                                    }
                                    className="w-full px-2.5 py-2 rounded-lg bg-[#0B0D11] border border-white/12 text-xs text-slate-200 focus:outline-none focus:border-[#D4AF37]"
                                  />
                                </div>

                                <div>
                                  <label className="block text-[11px] text-[#E5C158] mb-1">
                                    Ejemplo de vida diaria
                                  </label>
                                  <textarea
                                    rows={2}
                                    value={item.dailyLifeExample}
                                    onChange={(e) =>
                                      patchItem(item.id, { dailyLifeExample: e.target.value })
                                    }
                                    className="w-full px-2.5 py-2 rounded-lg bg-[#0B0D11] border border-[#D4AF37]/25 text-xs text-slate-100 focus:outline-none focus:border-[#D4AF37]"
                                  />
                                </div>
                              </div>
                            ) : (
                              <>
                                {item.importantText && (
                                  <p className="text-slate-100 text-[13px] leading-relaxed font-medium">
                                    {item.importantText}
                                  </p>
                                )}

                                {(item.scriptureRef || item.scriptureText) && (
                                  <div className="p-2.5 rounded-xl bg-[#0B0D11] border border-[#D4AF37]/25 space-y-0.5">
                                    <span className="block text-[11px] font-mono-ui text-[#E5C158]">
                                      {item.scriptureRef}
                                    </span>
                                    {item.scriptureText && (
                                      <p className="text-xs text-slate-200 leading-relaxed">
                                        “{item.scriptureText}”
                                      </p>
                                    )}
                                  </div>
                                )}

                                {item.biblicalContext && (
                                  <div className="space-y-0.5">
                                    <span className="block text-[11px] font-medium text-slate-400">
                                      Contexto bíblico
                                    </span>
                                    <p className="text-slate-300 leading-relaxed">
                                      {item.biblicalContext}
                                    </p>
                                  </div>
                                )}

                                {item.dailyLifeExample && (
                                  <div className="p-2.5 rounded-xl bg-[#0B0D11] border border-white/10 space-y-0.5">
                                    <span className="block text-[11px] font-semibold text-[#E5C158]">
                                      Ejemplo de vida diaria
                                    </span>
                                    <p className="text-slate-200 leading-relaxed">
                                      {item.dailyLifeExample}
                                    </p>
                                  </div>
                                )}

                                {item.rememberPhrase && (
                                  <p className="text-[11px] text-slate-400 flex items-start gap-1.5 pt-1">
                                    <MessageSquareQuote className="w-3.5 h-3.5 text-[#D4AF37] shrink-0 mt-0.5" />
                                    <span className="italic text-slate-300">
                                      {item.rememberPhrase}
                                    </span>
                                  </p>
                                )}
                              </>
                            )}
                          </div>

                          {/* Card Footer: Individual Add Button */}
                          <div className="px-3.5 py-2.5 border-t border-white/10 bg-[#0B0D11]/50 flex items-center justify-between gap-2">
                            <span className="text-[11px] text-slate-500 truncate">
                              Incluye notas privadas en Predicador
                            </span>
                            <button
                              type="button"
                              disabled={addingSingleId === item.id || addingAll}
                              onClick={() => handleAddSingleItem(item)}
                              className={`min-h-[34px] px-3 rounded-lg text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap transition-colors ${
                                item.addedToPresentation
                                  ? 'bg-emerald-500/20 border border-emerald-500/40 text-emerald-200'
                                  : 'bg-[#D4AF37]/20 hover:bg-[#D4AF37] border border-[#D4AF37]/40 text-[#E5C158] hover:text-[#0B0D11]'
                              }`}
                            >
                              {addingSingleId === item.id ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : item.addedToPresentation ? (
                                <Check className="w-3.5 h-3.5" />
                              ) : (
                                <Plus className="w-3.5 h-3.5" />
                              )}
                              <span>
                                {item.addedToPresentation ? 'Agregada' : 'Agregar a la presentación'}
                              </span>
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Built-in Live Spanish Bible Picker */}
      <QuickBiblePickerModal
        open={showBiblePicker}
        onClose={() => setShowBiblePicker(false)}
        initialQuery={scriptureRef}
        defaultTranslation={defaultBibleTranslation}
        primaryActionLabel="Usar este versículo"
        hasActiveSlide={false}
        onInsertIntoCurrentSlide={async (payload) => {
          setScriptureRef(payload.reference);
          setScriptureText(payload.text);
          setShowBiblePicker(false);
        }}
        onCreateVerseSlide={async (payload) => {
          setScriptureRef(payload.reference);
          setScriptureText(payload.text);
          setShowBiblePicker(false);
        }}
      />
    </div>
  );
};
