import React, { useEffect, useState } from 'react';
import {
  BookOpen,
  Calendar,
  Copy,
  Download,
  Edit3,
  Layers,
  Play,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import { Presentation, PresentationKind } from '../types';

interface PresentationsModuleProps {
  kind: PresentationKind;
  presentations: Presentation[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  onCreate: (kind: PresentationKind) => Promise<string>;
  onUpdate: (id: string, data: Partial<Presentation>) => Promise<void>;
  onDuplicate: (pres: Presentation) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
  onOpenEditor: (id: string) => void;
  onStartProjection: (id: string) => void;
  onDownloadOffline: (id: string) => Promise<void>;
}

export const PresentationsModule: React.FC<PresentationsModuleProps> = ({
  kind,
  presentations,
  selectedId,
  onSelect,
  onCreate,
  onUpdate,
  onDuplicate,
  onDelete,
  onOpenEditor,
  onStartProjection,
  onDownloadOffline,
}) => {
  const [search, setSearch] = useState('');
  const [saving, setSaving] = useState(false);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [draft, setDraft] = useState<Presentation | null>(null);
  const [dirty, setDirty] = useState(false);

  const filtered = presentations.filter((p) => {
    if (p.kind !== kind) return false;
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      p.title.toLowerCase().includes(q) ||
      (p.centralTheme || '').toLowerCase().includes(q) ||
      (p.mainScripture || '').toLowerCase().includes(q)
    );
  });

  const activePres =
    presentations.find((p) => p.id === selectedId && p.kind === kind) || filtered[0] || null;

  useEffect(() => {
    if (activePres) {
      setDraft(activePres);
      setDirty(false);
    } else {
      setDraft(null);
      setDirty(false);
    }
  }, [activePres?.id]);

  // Debounced auto-save after 1.2 seconds of inactivity
  useEffect(() => {
    if (!dirty || !draft) return;
    const timer = window.setTimeout(async () => {
      setSaving(true);
      try {
        await onUpdate(draft.id, {
          title: draft.title.trim() || 'Mensaje sin título',
          centralTheme: draft.centralTheme,
          date: draft.date,
          description: draft.description,
          mainScripture: draft.mainScripture,
          objective: draft.objective,
          introduction: draft.introduction,
          development: draft.development,
          conclusion: draft.conclusion,
          privateNotes: draft.privateNotes,
        });
        setDirty(false);
      } finally {
        setSaving(false);
      }
    }, 1200);
    return () => window.clearTimeout(timer);
  }, [dirty, draft, onUpdate]);

  const updateField = <K extends keyof Presentation>(key: K, value: Presentation[K]) => {
    setDraft((prev) => (prev ? { ...prev, [key]: value } : prev));
    setDirty(true);
  };

  const labelSingular = kind === 'sermon' ? 'prédica' : 'conferencia';
  const labelPlural = kind === 'sermon' ? 'Mis Prédicas' : 'Mis Conferencias';

  const handleDownload = async (id: string) => {
    setDownloadingId(id);
    try {
      await onDownloadOffline(id);
    } finally {
      setDownloadingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-semibold text-white">{labelPlural}</h1>
          <p className="text-sm text-slate-400 mt-0.5">
            Prepara el bosquejo completo, notas privadas del predicador y diapositivas asociadas.
          </p>
        </div>
        <button
          type="button"
          onClick={() => onCreate(kind)}
          className="min-h-[44px] px-5 rounded-xl bg-[#D4AF37] text-[#0B0D11] font-semibold text-sm flex items-center justify-center gap-2 hover:bg-[#E5C158] transition-colors whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          <span>Nueva {labelSingular}</span>
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left List */}
        <div className="lg:col-span-4 bg-[#12161E] border border-white/10 rounded-2xl p-4 space-y-3">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={`Buscar ${labelSingular} o pasaje...`}
              className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-[#0B0D11] border border-white/10 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-[#D4AF37]"
            />
          </div>

          {filtered.length === 0 ? (
            <div className="py-10 text-center space-y-3">
              <BookOpen className="w-8 h-8 text-[#D4AF37]/60 mx-auto" />
              <p className="text-sm text-slate-400">
                Aún no tienes {kind === 'sermon' ? 'prédicas' : 'conferencias'} guardadas.
              </p>
              <button
                type="button"
                onClick={() => onCreate(kind)}
                className="px-4 py-2 rounded-lg bg-white/10 hover:bg-white/15 text-xs font-semibold text-white"
              >
                Crear la primera {labelSingular}
              </button>
            </div>
          ) : (
            <div className="space-y-1.5 max-h-[640px] overflow-y-auto pr-1">
              {filtered.map((item) => {
                const isActive = draft?.id === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onSelect(item.id)}
                    className={`w-full text-left p-3.5 rounded-xl border transition-colors ${
                      isActive
                        ? 'bg-[#181E2A] border-[#D4AF37]/60 text-white'
                        : 'bg-[#0B0D11]/60 border-white/5 text-slate-300 hover:border-white/15'
                    }`}
                  >
                    <p className="font-semibold text-sm truncate text-white">{item.title}</p>
                    <div className="mt-1 flex items-center gap-2 text-xs text-slate-400 truncate">
                      <span>{item.date || 'Sin fecha'}</span>
                      <span aria-hidden="true">·</span>
                      <span className="truncate">{item.mainScripture || item.centralTheme || 'Sin tema'}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono-ui shrink-0">{item.slideCount} diap.</span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Right Detail Editor */}
        <div className="lg:col-span-8 bg-[#12161E] border border-white/10 rounded-2xl p-5 sm:p-6">
          {!draft ? (
            <div className="py-20 text-center space-y-3">
              <Layers className="w-10 h-10 text-[#D4AF37]/50 mx-auto" />
              <p className="font-display text-2xl text-white">
                Selecciona o crea una {labelSingular}
              </p>
              <p className="text-sm text-slate-400 max-w-md mx-auto">
                Organiza tu mensaje completo con texto bíblico principal, introducción, desarrollo, conclusión y notas privadas.
              </p>
            </div>
          ) : (
            <div className="space-y-5">
              {/* Action toolbar */}
              <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-white/10">
                <div className="text-xs text-slate-400 font-mono-ui">
                  {saving ? 'Guardando cambios...' : dirty ? 'Cambios pendientes...' : 'Guardado automático activo'}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onOpenEditor(draft.id)}
                    className="min-h-[40px] px-3.5 rounded-lg bg-[#D4AF37] text-[#0B0D11] text-xs font-semibold flex items-center gap-1.5 hover:bg-[#E5C158] whitespace-nowrap"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    <span>Editor de diapositivas ({draft.slideCount})</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onStartProjection(draft.id)}
                    className="min-h-[40px] px-3.5 rounded-lg bg-white/10 hover:bg-white/15 text-white text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <Play className="w-3.5 h-3.5 text-[#D4AF37]" />
                    <span>Proyectar</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDownload(draft.id)}
                    disabled={downloadingId === draft.id}
                    className="min-h-[40px] px-3 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-slate-200 text-xs font-medium flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>{downloadingId === draft.id ? 'Descargando...' : 'Guardar offline'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onDuplicate(draft)}
                    className="min-h-[40px] px-3 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-slate-200 text-xs font-medium flex items-center gap-1.5"
                    aria-label="Duplicar presentación"
                  >
                    <Copy className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onDelete(draft.id)}
                    className="min-h-[40px] px-3 rounded-lg bg-red-500/10 hover:bg-red-500/20 border border-red-500/20 text-red-300 text-xs font-medium flex items-center gap-1.5"
                    aria-label="Eliminar presentación"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {/* 10 Structured Fields */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="sm:col-span-2">
                  <label className="block text-xs text-slate-400 mb-1.5">Nombre del mensaje</label>
                  <input
                    type="text"
                    value={draft.title}
                    onChange={(e) => updateField('title', e.target.value)}
                    maxLength={200}
                    className="w-full px-4 py-2.5 rounded-xl bg-[#0B0D11] border border-white/10 text-base font-semibold text-white focus:outline-none focus:border-[#D4AF37]"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-400 mb-1.5">Tema central</label>
                  <input
                    type="text"
                    value={draft.centralTheme}
                    onChange={(e) => updateField('centralTheme', e.target.value)}
                    maxLength={300}
                    placeholder="Ej. La fidelidad en tiempos de prueba"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#0B0D11] border border-white/10 text-sm text-white focus:outline-none focus:border-[#D4AF37]"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-400 mb-1.5 flex items-center gap-1.5">
                    <Calendar className="w-3.5 h-3.5 text-[#D4AF37]" />
                    <span>Fecha</span>
                  </label>
                  <input
                    type="date"
                    value={draft.date}
                    onChange={(e) => updateField('date', e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#0B0D11] border border-white/10 text-sm text-white focus:outline-none focus:border-[#D4AF37]"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-400 mb-1.5">Texto bíblico principal</label>
                  <input
                    type="text"
                    value={draft.mainScripture}
                    onChange={(e) => updateField('mainScripture', e.target.value)}
                    maxLength={300}
                    placeholder="Ej. Salmos 23:1-6"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#0B0D11] border border-white/10 text-sm text-white focus:outline-none focus:border-[#D4AF37]"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-400 mb-1.5">Objetivo del mensaje</label>
                  <input
                    type="text"
                    value={draft.objective}
                    onChange={(e) => updateField('objective', e.target.value)}
                    maxLength={1500}
                    placeholder="¿Qué transformación práctica busca el mensaje?"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#0B0D11] border border-white/10 text-sm text-white focus:outline-none focus:border-[#D4AF37]"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs text-slate-400 mb-1.5">Descripción</label>
                  <textarea
                    rows={2}
                    value={draft.description}
                    onChange={(e) => updateField('description', e.target.value)}
                    maxLength={2000}
                    placeholder="Contexto de la reunión, serie o audiencia..."
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#0B0D11] border border-white/10 text-sm text-white focus:outline-none focus:border-[#D4AF37]"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs text-slate-400 mb-1.5">Introducción</label>
                  <textarea
                    rows={3}
                    value={draft.introduction}
                    onChange={(e) => updateField('introduction', e.target.value)}
                    maxLength={10000}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#0B0D11] border border-white/10 text-sm text-white leading-relaxed focus:outline-none focus:border-[#D4AF37]"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs text-slate-400 mb-1.5">Desarrollo</label>
                  <textarea
                    rows={5}
                    value={draft.development}
                    onChange={(e) => updateField('development', e.target.value)}
                    maxLength={30000}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#0B0D11] border border-white/10 text-sm text-white leading-relaxed focus:outline-none focus:border-[#D4AF37]"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs text-slate-400 mb-1.5">Conclusión</label>
                  <textarea
                    rows={3}
                    value={draft.conclusion}
                    onChange={(e) => updateField('conclusion', e.target.value)}
                    maxLength={10000}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#0B0D11] border border-white/10 text-sm text-white leading-relaxed focus:outline-none focus:border-[#D4AF37]"
                  />
                </div>
                <div className="sm:col-span-2 pt-2 border-t border-white/10">
                  <label className="block text-xs font-semibold text-[#E5C158] mb-1.5">
                    Notas privadas del predicador (solo visibles para ti)
                  </label>
                  <textarea
                    rows={4}
                    value={draft.privateNotes}
                    onChange={(e) => updateField('privateNotes', e.target.value)}
                    maxLength={20000}
                    placeholder="Recordatorios personales, pausas, llamados o testimonios que nunca aparecerán en la pantalla pública..."
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#0B0D11] border border-[#D4AF37]/25 text-sm text-slate-100 leading-relaxed focus:outline-none focus:border-[#D4AF37]"
                  />
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
