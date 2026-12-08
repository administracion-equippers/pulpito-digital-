import React, { useEffect, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import {
  BookOpen,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  EyeOff,
  FileText,
  Lightbulb,
  MessageSquareQuote,
  QrCode,
  ScrollText,
  Smartphone,
  X,
} from 'lucide-react';
import { Presentation, ProjectionSession, Slide, SlideSpeakerCabin } from '../types';

interface PreacherCabinPanelProps {
  presentation: Presentation;
  slides: Slide[];
  currentSlide: Slide | null;
  currentIndex: number;
  activeSession: ProjectionSession | null;
  activeSessionPin?: string | null;
  onSelectSlide: (slideId: string) => void;
  onUpdateSlideCabin: (patch: Partial<SlideSpeakerCabin>) => void;
  onUpdatePresentation?: (presentationId: string, patch: Partial<Presentation>) => Promise<void>;
  onSyncSessionSlideIndex?: (nextIndex: number) => void;
  onStartProjection?: (presentationId: string) => Promise<void> | void;
  onOpenPreacherView?: () => void;
}

export const PreacherCabinPanel: React.FC<PreacherCabinPanelProps> = ({
  presentation,
  slides,
  currentSlide,
  currentIndex,
  activeSession,
  activeSessionPin,
  onSelectSlide,
  onUpdateSlideCabin,
  onUpdatePresentation,
  onSyncSessionSlideIndex,
  onStartProjection,
  onOpenPreacherView,
}) => {
  const [cabinTab, setCabinTab] = useState<'slide' | 'message'>('slide');
  const [showMobileModal, setShowMobileModal] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [startingLive, setStartingLive] = useState(false);
  const [presDraft, setPresDraft] = useState({
    centralTheme: presentation.centralTheme || '',
    mainScripture: presentation.mainScripture || '',
    objective: presentation.objective || '',
    introduction: presentation.introduction || '',
    development: presentation.development || '',
    conclusion: presentation.conclusion || '',
    privateNotes: presentation.privateNotes || '',
  });
  const [presDirty, setPresDirty] = useState(false);

  useEffect(() => {
    setPresDraft({
      centralTheme: presentation.centralTheme || '',
      mainScripture: presentation.mainScripture || '',
      objective: presentation.objective || '',
      introduction: presentation.introduction || '',
      development: presentation.development || '',
      conclusion: presentation.conclusion || '',
      privateNotes: presentation.privateNotes || '',
    });
    setPresDirty(false);
  }, [presentation.id]);

  useEffect(() => {
    if (!presDirty || !onUpdatePresentation) return;
    const timer = window.setTimeout(async () => {
      await onUpdatePresentation(presentation.id, presDraft);
      setPresDirty(false);
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [presDirty, presDraft, onUpdatePresentation, presentation.id]);

  const patchPresField = (field: keyof typeof presDraft, value: string) => {
    setPresDraft((prev) => ({ ...prev, [field]: value }));
    setPresDirty(true);
  };

  const totalSlides = slides.length;
  const safeIndex = Math.max(0, currentIndex);
  const progressPct = totalSlides > 0 ? Math.round(((safeIndex + 1) / totalSlides) * 100) : 0;

  const prevSlide = safeIndex > 0 ? slides[safeIndex - 1] : null;
  const nextSlide = safeIndex < totalSlides - 1 ? slides[safeIndex + 1] : null;
  const cabin: SlideSpeakerCabin = currentSlide?.speakerCabin || {};
  const isLiveThisPresentation = Boolean(
    activeSession &&
      activeSession.status === 'active' &&
      activeSession.presentationId === presentation.id
  );

  const preacherMobileUrl = isLiveThisPresentation && activeSession
    ? `${window.location.origin}/predicador?session=${encodeURIComponent(activeSession.id)}${
        activeSessionPin ? `&pin=${encodeURIComponent(activeSessionPin)}` : ''
      }`
    : `${window.location.origin}/predicador`;

  const goToSlide = (idx: number) => {
    const target = slides[idx];
    if (!target) return;
    onSelectSlide(target.id);
    if (isLiveThisPresentation) {
      onSyncSessionSlideIndex?.(idx);
    }
  };

  return (
    <div className="bg-[#12161E] border border-white/10 rounded-2xl p-4 flex flex-col gap-3.5 h-full">
      {/* Private Predicador Header */}
      <div className="flex items-start justify-between gap-2 pb-3 border-b border-white/10">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 text-[11px] font-medium text-[#E5C158]">
            <EyeOff className="w-3.5 h-3.5 shrink-0" />
            <span>Predicador · Privada (no se proyecta en TV)</span>
          </div>
          <h2 className="font-display text-xl font-semibold text-white truncate mt-0.5">
            {presentation.title}
          </h2>
          {(presDraft.centralTheme || presDraft.mainScripture) && (
            <p className="text-xs text-slate-400 truncate">
              {[presDraft.centralTheme, presDraft.mainScripture].filter(Boolean).join(' · ')}
            </p>
          )}
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setShowMobileModal(true)}
            title="Abrir vista Predicador en teléfono o tablet"
            className="min-h-[32px] px-2.5 rounded-lg bg-[#D4AF37]/15 hover:bg-[#D4AF37]/25 border border-[#D4AF37]/35 text-[11px] font-semibold text-[#E5C158] flex items-center gap-1 whitespace-nowrap shrink-0"
          >
            <Smartphone className="w-3.5 h-3.5 shrink-0" />
            <span>Teléfono</span>
          </button>
          <span className="text-xs font-mono-ui text-slate-300 tabular-nums shrink-0">
            {totalSlides > 0 ? `${safeIndex + 1} / ${totalSlides}` : '0 / 0'}
          </span>
        </div>
      </div>

      {showMobileModal && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setShowMobileModal(false)}
        >
          <div
            className="w-full max-w-sm bg-[#12161E] border border-white/15 rounded-2xl p-5 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="text-xs font-medium text-[#E5C158]">Ventana Predicador</p>
                <h3 className="font-display text-xl font-semibold text-white mt-0.5">
                  Abrir en Teléfono o Tablet
                </h3>
                <p className="text-xs text-slate-400 mt-1">
                  Escanea este código QR para leer tus notas privadas y cambiar de diapositiva en vivo desde tu celular o tablet.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowMobileModal(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10"
                aria-label="Cerrar"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {!isLiveThisPresentation && onStartProjection && (
              <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 space-y-2">
                <p className="text-xs text-amber-200">
                  Aún no hay una proyección activa en TV. Inicia la proyección para sincronizar los cambios en vivo.
                </p>
                <button
                  type="button"
                  disabled={startingLive}
                  onClick={async () => {
                    setStartingLive(true);
                    try {
                      await onStartProjection(presentation.id);
                    } finally {
                      setStartingLive(false);
                    }
                  }}
                  className="w-full min-h-[38px] rounded-lg bg-[#D4AF37] hover:bg-[#E5C158] text-[#0B0D11] text-xs font-bold"
                >
                  {startingLive ? 'Iniciando proyección...' : 'Iniciar proyección ahora'}
                </button>
              </div>
            )}

            <div className="flex flex-col items-center bg-white p-4 rounded-xl">
              <QRCodeSVG value={preacherMobileUrl} size={184} level="M" />
            </div>

            {isLiveThisPresentation && activeSession && (
              <div className="flex items-center justify-between text-xs px-3 py-2 rounded-xl bg-[#0B0D11] border border-white/10">
                <span className="text-slate-400">Sesión en vivo</span>
                <span className="font-mono-ui font-bold text-[#E5C158] tracking-wider">
                  {activeSession.id}
                  {activeSessionPin ? ` · PIN ${activeSessionPin}` : ''}
                </span>
              </div>
            )}

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard.writeText(preacherMobileUrl);
                  setCopiedLink(true);
                  window.setTimeout(() => setCopiedLink(false), 2000);
                }}
                className="min-h-[42px] px-3 rounded-xl bg-white/8 hover:bg-white/15 border border-white/10 text-xs font-medium text-white flex items-center justify-center gap-1.5 whitespace-nowrap"
              >
                {copiedLink ? (
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                <span>{copiedLink ? 'Copiado' : 'Copiar enlace'}</span>
              </button>
              {onOpenPreacherView && (
                <button
                  type="button"
                  onClick={() => {
                    setShowMobileModal(false);
                    onOpenPreacherView();
                  }}
                  className="min-h-[42px] px-3 rounded-xl bg-[#D4AF37] hover:bg-[#E5C158] text-[#0B0D11] text-xs font-bold flex items-center justify-center gap-1.5 whitespace-nowrap"
                >
                  <QrCode className="w-3.5 h-3.5" />
                  <span>Abrir aquí</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Presentation Progress + Prev / Next Slide Switcher */}
      <div className="space-y-2">
        <div className="w-full h-1.5 rounded-full bg-white/10 overflow-hidden">
          <div
            className="h-full bg-[#D4AF37] transition-all duration-200"
            style={{ width: `${progressPct}%` }}
          />
        </div>
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            disabled={!prevSlide}
            onClick={() => goToSlide(safeIndex - 1)}
            className="min-h-[40px] px-3 py-1.5 rounded-xl bg-[#0B0D11] border border-white/10 hover:border-white/25 disabled:opacity-35 flex items-center gap-2 text-left transition-colors"
          >
            <ChevronLeft className="w-4 h-4 text-slate-400 shrink-0" />
            <div className="min-w-0">
              <span className="block text-[10px] text-slate-500 leading-none">Anterior</span>
              <span className="block text-xs font-medium text-slate-200 truncate mt-0.5">
                {prevSlide ? prevSlide.title || `Diapositiva ${safeIndex}` : 'Inicio'}
              </span>
            </div>
          </button>
          <button
            type="button"
            disabled={!nextSlide}
            onClick={() => goToSlide(safeIndex + 1)}
            className="min-h-[40px] px-3 py-1.5 rounded-xl bg-[#0B0D11] border border-white/10 hover:border-[#D4AF37]/50 disabled:opacity-35 flex items-center justify-between gap-2 text-right transition-colors"
          >
            <div className="min-w-0 flex-1">
              <span className="block text-[10px] text-slate-500 leading-none">Siguiente</span>
              <span className="block text-xs font-medium text-slate-200 truncate mt-0.5">
                {nextSlide ? nextSlide.title || `Diapositiva ${safeIndex + 2}` : 'Fin del mensaje'}
              </span>
            </div>
            <ChevronRight className="w-4 h-4 text-[#D4AF37] shrink-0" />
          </button>
        </div>
      </div>

      {/* Cabin Sub-Tabs: Slide Context vs Full Teaching */}
      <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#0B0D11] border border-white/10">
        <button
          type="button"
          onClick={() => setCabinTab('slide')}
          className={`min-h-[36px] px-2.5 py-1.5 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
            cabinTab === 'slide'
              ? 'bg-[#D4AF37] text-[#0B0D11]'
              : 'text-slate-300 hover:text-white'
          }`}
        >
          <Lightbulb className="w-3.5 h-3.5 shrink-0" />
          <span>Guía de esta diapositiva</span>
        </button>
        <button
          type="button"
          onClick={() => setCabinTab('message')}
          className={`min-h-[36px] px-2.5 py-1.5 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
            cabinTab === 'message'
              ? 'bg-[#D4AF37] text-[#0B0D11]'
              : 'text-slate-300 hover:text-white'
          }`}
        >
          <ScrollText className="w-3.5 h-3.5 shrink-0" />
          <span>Desarrollo completo</span>
        </button>
      </div>

      {/* Cabin Content Area */}
      <div className="flex-1 overflow-y-auto space-y-3 pr-1 max-h-[430px]">
        {cabinTab === 'slide' ? (
          !currentSlide ? (
            <p className="text-xs text-slate-500 py-8 text-center">
              Selecciona o crea una diapositiva para escribir tus apuntes privados.
            </p>
          ) : (
            <div className="space-y-3">
              {/* Slide Theme */}
              <div>
                <label className="block text-[11px] font-medium text-slate-400 mb-1">
                  Tema de la diapositiva actual
                </label>
                <input
                  type="text"
                  value={cabin.topic ?? ''}
                  onChange={(e) => onUpdateSlideCabin({ topic: e.target.value })}
                  maxLength={250}
                  placeholder={currentSlide.title || 'Ej. Punto 1: Fidelidad en lo poco'}
                  className="w-full h-10 px-3 py-0 rounded-xl bg-[#0B0D11] border border-white/12 text-xs text-white focus:outline-none focus:border-[#D4AF37]"
                />
              </div>

              {/* Active Scripture Summary if present */}
              {(currentSlide.scriptureRef || currentSlide.scriptureText) && (
                <div className="p-2.5 rounded-xl bg-[#0B0D11] border border-[#D4AF37]/25 space-y-1">
                  <div className="flex items-center gap-1.5 text-[11px] font-mono-ui text-[#E5C158]">
                    <BookOpen className="w-3.5 h-3.5 shrink-0" />
                    <span>{currentSlide.scriptureRef || 'Versículo de referencia'}</span>
                  </div>
                  {currentSlide.scriptureText && (
                    <p className="text-xs text-slate-200 leading-relaxed">
                      “{currentSlide.scriptureText}”
                    </p>
                  )}
                </div>
              )}

              {/* Biblical Context & Explanation */}
              <div>
                <label className="block text-[11px] font-medium text-slate-400 mb-1">
                  Explicación y contexto bíblico
                </label>
                <textarea
                  rows={3}
                  value={cabin.biblicalContext ?? ''}
                  onChange={(e) => onUpdateSlideCabin({ biblicalContext: e.target.value })}
                  maxLength={3000}
                  placeholder="Contexto histórico, trasfondo del pasaje y explicación teológica para compartir..."
                  className="w-full px-3 py-2 rounded-xl bg-[#0B0D11] border border-white/12 text-xs leading-relaxed text-white focus:outline-none focus:border-[#D4AF37]"
                />
              </div>

              {/* Key Ideas */}
              <div>
                <label className="block text-[11px] font-medium text-slate-400 mb-1">
                  Ideas principales
                </label>
                <textarea
                  rows={2}
                  value={cabin.keyIdeas ?? ''}
                  onChange={(e) => onUpdateSlideCabin({ keyIdeas: e.target.value })}
                  maxLength={2000}
                  placeholder="• Verdad central · Aplicación práctica..."
                  className="w-full px-3 py-2 rounded-xl bg-[#0B0D11] border border-white/12 text-xs leading-relaxed text-white focus:outline-none focus:border-[#D4AF37]"
                />
              </div>

              {/* Phrases to Remember */}
              <div>
                <label className="flex items-center gap-1.5 text-[11px] font-medium text-[#E5C158] mb-1">
                  <MessageSquareQuote className="w-3.5 h-3.5 shrink-0" />
                  <span>Frases que debo recordar</span>
                </label>
                <textarea
                  rows={2}
                  value={cabin.rememberPhrases ?? ''}
                  onChange={(e) => onUpdateSlideCabin({ rememberPhrases: e.target.value })}
                  maxLength={1500}
                  placeholder="Frases clave, transiciones o énfasis que no quieres olvidar al hablar..."
                  className="w-full px-3 py-2 rounded-xl bg-[#0B0D11] border border-[#D4AF37]/25 text-xs leading-relaxed text-white focus:outline-none focus:border-[#D4AF37]"
                />
              </div>

              {/* Private Slide Notes */}
              <div>
                <label className="flex items-center gap-1.5 text-[11px] font-medium text-slate-400 mb-1">
                  <FileText className="w-3.5 h-3.5 shrink-0" />
                  <span>Notas personales de esta diapositiva</span>
                </label>
                <textarea
                  rows={2}
                  value={cabin.privateSlideNotes ?? ''}
                  onChange={(e) => onUpdateSlideCabin({ privateSlideNotes: e.target.value })}
                  maxLength={2500}
                  placeholder="Pausas, testimonios, indicaciones de voz o llamados personales..."
                  className="w-full px-3 py-2 rounded-xl bg-[#0B0D11] border border-white/12 text-xs leading-relaxed text-white focus:outline-none focus:border-[#D4AF37]"
                />
              </div>
            </div>
          )
        ) : (
          <div className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Pasaje principal</label>
                <input
                  type="text"
                  value={presDraft.mainScripture}
                  onChange={(e) => patchPresField('mainScripture', e.target.value)}
                  maxLength={300}
                  placeholder="Ej. Lucas 2:49"
                  className="w-full h-10 px-3 py-0 rounded-xl bg-[#0B0D11] border border-white/12 text-xs text-[#E5C158] focus:outline-none focus:border-[#D4AF37]"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Tema central</label>
                <input
                  type="text"
                  value={presDraft.centralTheme}
                  onChange={(e) => patchPresField('centralTheme', e.target.value)}
                  maxLength={300}
                  placeholder="Tema del mensaje"
                  className="w-full h-10 px-3 py-0 rounded-xl bg-[#0B0D11] border border-white/12 text-xs text-white focus:outline-none focus:border-[#D4AF37]"
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] text-slate-400 mb-1">Introducción</label>
              <textarea
                rows={2}
                value={presDraft.introduction}
                onChange={(e) => patchPresField('introduction', e.target.value)}
                maxLength={10000}
                placeholder="Cómo abrirás el mensaje..."
                className="w-full px-3 py-2 rounded-xl bg-[#0B0D11] border border-white/12 text-xs leading-relaxed text-white focus:outline-none focus:border-[#D4AF37]"
              />
            </div>

            <div>
              <label className="block text-[11px] text-slate-400 mb-1">
                Desarrollo completo de la enseñanza
              </label>
              <textarea
                rows={5}
                value={presDraft.development}
                onChange={(e) => patchPresField('development', e.target.value)}
                maxLength={30000}
                placeholder="Bosquejo completo, puntos principales y argumento bíblico..."
                className="w-full px-3 py-2 rounded-xl bg-[#0B0D11] border border-white/12 text-xs leading-relaxed text-white focus:outline-none focus:border-[#D4AF37]"
              />
            </div>

            <div>
              <label className="block text-[11px] text-slate-400 mb-1">Conclusión y llamado</label>
              <textarea
                rows={2}
                value={presDraft.conclusion}
                onChange={(e) => patchPresField('conclusion', e.target.value)}
                maxLength={10000}
                placeholder="Cierre y oración final..."
                className="w-full px-3 py-2 rounded-xl bg-[#0B0D11] border border-white/12 text-xs leading-relaxed text-white focus:outline-none focus:border-[#D4AF37]"
              />
            </div>

            <div>
              <label className="block text-[11px] font-medium text-[#E5C158] mb-1">
                Notas privadas generales del predicador
              </label>
              <textarea
                rows={3}
                value={presDraft.privateNotes}
                onChange={(e) => patchPresField('privateNotes', e.target.value)}
                maxLength={20000}
                placeholder="Apuntes personales privados de todo el mensaje..."
                className="w-full px-3 py-2 rounded-xl bg-[#0B0D11] border border-[#D4AF37]/25 text-xs leading-relaxed text-slate-100 focus:outline-none focus:border-[#D4AF37]"
              />
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
