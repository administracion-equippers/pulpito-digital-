import React, { useState } from 'react';
import {
  BookOpen,
  Image as ImageIcon,
  Layers,
  Loader2,
  Plus,
  Send,
  Wand2,
} from 'lucide-react';
import { SlideTemplate } from '../types';

interface AIAssistantModuleProps {
  hasActivePresentation: boolean;
  onCreatePresentationFromAI: (payload: {
    title: string;
    mainScripture: string;
    objective: string;
    introduction: string;
    development: string;
    conclusion: string;
  }) => Promise<void>;
  onAddSlidesFromAI: (
    slides: {
      template: SlideTemplate;
      title: string;
      subtitle?: string;
      body?: string;
      scriptureRef?: string;
      scriptureText?: string;
    }[]
  ) => Promise<void>;
}

const AI_MODES = [
  { id: 'outline', label: 'Esquema de predicación completo' },
  { id: 'develop_theme', label: 'Desarrollar tema bíblico' },
  { id: 'introduction', label: 'Proponer introducciones' },
  { id: 'main_points', label: 'Desarrollar puntos principales' },
  { id: 'cross_references', label: 'Conexiones entre pasajes bíblicos' },
  { id: 'practical_application', label: 'Aplicaciones prácticas' },
  { id: 'conclusion_prayer', label: 'Conclusión, reflexión y oración' },
  { id: 'convert_to_slides', label: 'Convertir prédica en diapositivas' },
  { id: 'propose_images', label: 'Proponer imágenes ilustrativas' },
];

export const AIAssistantModule: React.FC<AIAssistantModuleProps> = ({
  hasActivePresentation,
  onCreatePresentationFromAI,
  onAddSlidesFromAI,
}) => {
  const [action, setAction] = useState('outline');
  const [topic, setTopic] = useState('');
  const [scripture, setScripture] = useState('');
  const [audience, setAudience] = useState('Congregación general');
  const [sermonText, setSermonText] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Editable reviewed output states
  const [title, setTitle] = useState('');
  const [biblicalTextSection, setBiblicalTextSection] = useState('');
  const [interpretationSection, setInterpretationSection] = useState('');
  const [practicalSection, setPracticalSection] = useState('');
  const [outlineFields, setOutlineFields] = useState<{
    objective: string;
    introduction: string;
    development: string;
    conclusion: string;
    mainScripture: string;
  } | null>(null);

  const [generatedSlides, setGeneratedSlides] = useState<
    {
      template: SlideTemplate;
      title: string;
      subtitle?: string;
      body?: string;
      scriptureRef?: string;
      scriptureText?: string;
    }[]
  >([]);
  const [imageProposals, setImageProposals] = useState<
    {
      title: string;
      moment: string;
      visualDescription: string;
      suggestedCategory: string;
    }[]
  >([]);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    setSavedNotice(null);

    try {
      const response = await fetch('/api/gemini/sermon-assistant', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action,
          topic,
          scripture,
          audience,
          sermonText,
        }),
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || 'Error al consultar el asistente.');
      }

      if (data.mode === 'slides') {
        setGeneratedSlides(data.result?.slides || []);
        setImageProposals([]);
        setBiblicalTextSection('');
      } else if (data.mode === 'images') {
        setImageProposals(data.result?.proposals || []);
        setGeneratedSlides([]);
        setBiblicalTextSection('');
      } else {
        const res = data.result || {};
        setTitle(res.title || topic || 'Borrador de Prédica');
        setBiblicalTextSection(res.biblicalTextSection || '');
        setInterpretationSection(res.interpretationSection || '');
        setPracticalSection(res.practicalApplicationSection || '');
        setOutlineFields(
          res.outlineFields
            ? {
                objective: res.outlineFields.objective || '',
                introduction: res.outlineFields.introduction || '',
                development: res.outlineFields.development || '',
                conclusion: res.outlineFields.conclusion || '',
                mainScripture: res.outlineFields.mainScripture || scripture,
              }
            : null
        );
        setGeneratedSlides([]);
        setImageProposals([]);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo completar la consulta.');
    } finally {
      setLoading(false);
    }
  };

  const handleSaveAsPresentation = async () => {
    await onCreatePresentationFromAI({
      title: title || topic || 'Mensaje preparado con asistente',
      mainScripture: outlineFields?.mainScripture || scripture,
      objective: outlineFields?.objective || '',
      introduction: outlineFields?.introduction || '',
      development:
        outlineFields?.development ||
        `[Texto Bíblico]\n${biblicalTextSection}\n\n[Interpretación]\n${interpretationSection}\n\n[Aplicación Práctica]\n${practicalSection}`,
      conclusion: outlineFields?.conclusion || practicalSection,
    });
    setSavedNotice('Presentación creada y guardada con tu contenido revisado.');
  };

  const handleImportSlides = async () => {
    if (generatedSlides.length === 0) return;
    await onAddSlidesFromAI(generatedSlides);
    setSavedNotice(
      `${generatedSlides.length} diapositivas incorporadas a tu presentación.`
    );
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-3xl font-semibold text-white">
          Asistente de Inteligencia Artificial
        </h1>
        <p className="text-sm text-slate-400 mt-0.5">
          Herramienta homilética conectada en el servidor. Diferencia explícitamente entre texto bíblico, interpretación y aplicación práctica para tu revisión final.
        </p>
      </div>

      <form
        onSubmit={handleGenerate}
        className="bg-[#12161E] border border-white/10 rounded-2xl p-5 space-y-4"
      >
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs text-slate-400 mb-1.5">Tarea homilética</label>
            <select
              value={action}
              onChange={(e) => setAction(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#0B0D11] border border-white/15 text-sm text-white focus:outline-none focus:border-[#D4AF37]"
            >
              {AI_MODES.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs text-slate-400 mb-1.5">Audiencia / Contexto</label>
            <input
              type="text"
              value={audience}
              onChange={(e) => setAudience(e.target.value)}
              placeholder="Ej. Jóvenes, Conferencia de liderazgo, Culto dominical"
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#0B0D11] border border-white/10 text-sm text-white focus:outline-none focus:border-[#D4AF37]"
            />
          </div>
        </div>

        {action === 'convert_to_slides' ? (
          <div>
            <label className="block text-xs text-slate-400 mb-1.5">
              Pega aquí tu prédica o bosquejo escrito
            </label>
            <textarea
              rows={5}
              value={sermonText}
              onChange={(e) => setSermonText(e.target.value)}
              placeholder="Pega el texto completo o los puntos principales para estructurarlos en diapositivas 16:9..."
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#0B0D11] border border-white/10 text-sm text-white focus:outline-none focus:border-[#D4AF37]"
            />
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs text-slate-400 mb-1.5">Tema o pregunta central</label>
              <input
                type="text"
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
                required
                placeholder="Ej. La paz que sobrepasa todo entendimiento"
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#0B0D11] border border-white/10 text-sm text-white focus:outline-none focus:border-[#D4AF37]"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1.5">Pasaje bíblico base</label>
              <input
                type="text"
                value={scripture}
                onChange={(e) => setScripture(e.target.value)}
                placeholder="Ej. Filipenses 4:6-7"
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#0B0D11] border border-white/10 text-sm text-white focus:outline-none focus:border-[#D4AF37]"
              />
            </div>
          </div>
        )}

        <div className="flex items-center justify-between gap-4">
          <p className="text-xs text-slate-400">
            Revisa y edita cualquier sugerencia antes de incorporarla a tu presentación.
          </p>
          <button
            type="submit"
            disabled={loading}
            className="min-h-[44px] px-5 rounded-xl bg-[#D4AF37] hover:bg-[#E5C158] text-[#0B0D11] text-sm font-semibold flex items-center gap-2 disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
            <span>{loading ? 'Preparando...' : 'Generar borrador'}</span>
          </button>
        </div>
      </form>

      {error && (
        <div className="bg-red-500/10 border border-red-500/30 rounded-xl p-4 text-xs text-red-200">
          {error}
        </div>
      )}

      {savedNotice && (
        <div className="bg-emerald-500/15 border border-emerald-500/35 rounded-xl p-4 text-xs text-emerald-200">
          {savedNotice}
        </div>
      )}

      {/* Structured Sermon Review Editor */}
      {biblicalTextSection && (
        <div className="bg-[#12161E] border border-white/10 rounded-2xl p-5 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-white/10">
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="font-display text-2xl font-semibold text-white bg-transparent border-b border-transparent focus:border-[#D4AF37] focus:outline-none flex-1"
            />
            <button
              type="button"
              onClick={handleSaveAsPresentation}
              className="min-h-[42px] px-4 rounded-xl bg-[#D4AF37] text-[#0B0D11] text-xs font-semibold flex items-center gap-1.5 hover:bg-[#E5C158] shrink-0"
            >
              <Plus className="w-4 h-4" />
              <span>Crear prédica con este borrador</span>
            </button>
          </div>

          <div className="grid grid-cols-1 gap-4">
            <div className="p-4 rounded-xl bg-[#0B0D11] border border-[#D4AF37]/30 space-y-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#E5C158]">
                <BookOpen className="w-4 h-4" />
                <span>1. Texto Bíblico (editable — verifica las citas en tu Biblia)</span>
              </div>
              <textarea
                rows={4}
                value={biblicalTextSection}
                onChange={(e) => setBiblicalTextSection(e.target.value)}
                className="w-full bg-transparent text-sm text-slate-100 leading-relaxed focus:outline-none"
              />
            </div>

            <div className="p-4 rounded-xl bg-[#0B0D11] border border-white/10 space-y-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-sky-300">
                <Wand2 className="w-4 h-4" />
                <span>2. Interpretación y Contexto (editable)</span>
              </div>
              <textarea
                rows={5}
                value={interpretationSection}
                onChange={(e) => setInterpretationSection(e.target.value)}
                className="w-full bg-transparent text-sm text-slate-100 leading-relaxed focus:outline-none"
              />
            </div>

            <div className="p-4 rounded-xl bg-[#0B0D11] border border-white/10 space-y-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-emerald-300">
                <Layers className="w-4 h-4" />
                <span>3. Aplicación Práctica (editable)</span>
              </div>
              <textarea
                rows={4}
                value={practicalSection}
                onChange={(e) => setPracticalSection(e.target.value)}
                className="w-full bg-transparent text-sm text-slate-100 leading-relaxed focus:outline-none"
              />
            </div>
          </div>
        </div>
      )}

      {/* Converted Slides Review */}
      {generatedSlides.length > 0 && (
        <div className="bg-[#12161E] border border-white/10 rounded-2xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="font-display text-2xl font-semibold text-white">
              Diapositivas propuestas ({generatedSlides.length})
            </h3>
            <button
              type="button"
              onClick={handleImportSlides}
              className="min-h-[42px] px-4 rounded-xl bg-[#D4AF37] text-[#0B0D11] text-xs font-semibold flex items-center gap-1.5 hover:bg-[#E5C158]"
            >
              <Plus className="w-4 h-4" />
              <span>
                {hasActivePresentation
                  ? 'Incorporar a la presentación activa'
                  : 'Crear presentación con estas diapositivas'}
              </span>
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {generatedSlides.map((s, idx) => (
              <div
                key={idx}
                className="p-4 rounded-xl bg-[#0B0D11] border border-white/10 space-y-2"
              >
                <p className="text-[11px] font-mono-ui text-[#E5C158]">
                  Diapositiva {idx + 1} · {s.template}
                </p>
                <input
                  type="text"
                  value={s.title}
                  onChange={(e) => {
                    const next = [...generatedSlides];
                    next[idx] = { ...next[idx], title: e.target.value };
                    setGeneratedSlides(next);
                  }}
                  className="w-full bg-transparent text-sm font-semibold text-white border-b border-white/10 pb-1 focus:outline-none focus:border-[#D4AF37]"
                />
                {(s.body !== undefined || s.scriptureText !== undefined) && (
                  <textarea
                    rows={2}
                    value={s.scriptureText || s.body || ''}
                    onChange={(e) => {
                      const next = [...generatedSlides];
                      if (s.template === 'bible_verse') {
                        next[idx] = { ...next[idx], scriptureText: e.target.value };
                      } else {
                        next[idx] = { ...next[idx], body: e.target.value };
                      }
                      setGeneratedSlides(next);
                    }}
                    className="w-full bg-transparent text-xs text-slate-300 focus:outline-none"
                  />
                )}
                {s.scriptureRef && (
                  <p className="text-xs font-mono-ui text-slate-400">{s.scriptureRef}</p>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Visual Image Proposals */}
      {imageProposals.length > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {imageProposals.map((prop, idx) => (
            <div
              key={idx}
              className="bg-[#12161E] border border-white/10 rounded-2xl p-5 space-y-2"
            >
              <div className="flex items-center gap-2 text-xs text-[#E5C158] font-mono-ui">
                <ImageIcon className="w-4 h-4" />
                <span>{prop.suggestedCategory}</span>
              </div>
              <h4 className="font-semibold text-base text-white">{prop.title}</h4>
              <p className="text-xs text-slate-400">Momento sugerido: {prop.moment}</p>
              <p className="text-sm text-slate-200 leading-relaxed pt-1">
                {prop.visualDescription}
              </p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
