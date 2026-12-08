import React, { useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import {
  Cast,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  Monitor,
  Play,
  Power,
  Smartphone,
} from 'lucide-react';
import { SlideCanvas } from '../components/SlideCanvas';
import { Presentation, ProjectionSession, Slide } from '../types';

interface ProjectionManagerModuleProps {
  presentations: Presentation[];
  selectedPresentationId: string | null;
  slides: Slide[];
  activeSession: ProjectionSession | null;
  activeSessionPin: string | null;
  onSelectPresentation: (id: string) => void;
  onStartSession: (presentationId: string) => Promise<void>;
  onUpdateSession: (patch: Record<string, unknown>) => Promise<void>;
  onOpenDisplayWindow: (sessionId: string) => void;
  onOpenRemoteView: (sessionId: string, pin: string | null) => void;
  onDownloadOffline: (presentationId: string) => Promise<void>;
}

export const ProjectionManagerModule: React.FC<ProjectionManagerModuleProps> = ({
  presentations,
  selectedPresentationId,
  slides,
  activeSession,
  activeSessionPin,
  onSelectPresentation,
  onStartSession,
  onUpdateSession,
  onOpenDisplayWindow,
  onOpenRemoteView,
  onDownloadOffline,
}) => {
  const [starting, setStarting] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [copied, setCopied] = useState(false);
  const [castNotice, setCastNotice] = useState<string | null>(null);

  const selectedPres =
    presentations.find((p) => p.id === selectedPresentationId) || presentations[0] || null;

  const remoteUrl = activeSession
    ? `${window.location.origin}/predicador?session=${encodeURIComponent(activeSession.id)}${
        activeSessionPin ? `&pin=${encodeURIComponent(activeSessionPin)}` : ''
      }`
    : '';

  const displayUrl = activeSession
    ? `${window.location.origin}/display?session=${encodeURIComponent(activeSession.id)}`
    : '';

  const handleStart = async () => {
    if (!selectedPres) return;
    setStarting(true);
    try {
      await onStartSession(selectedPres.id);
    } finally {
      setStarting(false);
    }
  };

  const handleDownload = async () => {
    if (!selectedPres) return;
    setDownloading(true);
    try {
      await onDownloadOffline(selectedPres.id);
    } finally {
      setDownloading(false);
    }
  };

  const handleGoogleCast = async () => {
    setCastNotice(null);
    if (!displayUrl) return;
    const PresentationCtor = (
      window as unknown as {
        PresentationRequest?: new (urls: string[]) => { start: () => Promise<unknown> };
      }
    ).PresentationRequest;
    if (PresentationCtor) {
      try {
        const req = new PresentationCtor([displayUrl]);
        await req.start();
        return;
      } catch {
        setCastNotice(
          'Transmisión cancelada o no se detectaron receptores Google Cast activos en esta red.'
        );
        return;
      }
    }
    setCastNotice(
      'Este navegador no soporta Presentation API / Google Cast directamente. Puedes usar cable HDMI con "Abrir pantalla de proyección" o abrir la URL de proyección en tu Smart TV.'
    );
  };

  const copyDisplayLink = () => {
    if (!displayUrl) return;
    navigator.clipboard.writeText(displayUrl);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  };

  const currentSlide = activeSession?.slidesSummary?.[activeSession.currentSlideIndex];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-3xl font-semibold text-white">
          Proyección en Pantalla y Conexión QR
        </h1>
        <p className="text-sm text-slate-400 mt-0.5">
          Inicia una sesión en tiempo real para proyectar en tu televisor o proyector y controlar todo desde tu iPhone escaneando el código QR.
        </p>
      </div>

      {/* Session Launcher */}
      <div className="bg-[#12161E] border border-white/10 rounded-2xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex-1 space-y-1">
          <label className="block text-xs text-slate-400">Presentación a proyectar</label>
          <select
            value={selectedPres?.id || ''}
            onChange={(e) => onSelectPresentation(e.target.value)}
            className="w-full max-w-xl px-4 py-2.5 rounded-xl bg-[#0B0D11] border border-white/15 text-sm font-semibold text-white focus:outline-none focus:border-[#D4AF37]"
          >
            {presentations.length === 0 ? (
              <option value="">Crea primero una prédica o conferencia</option>
            ) : (
              presentations.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.title} ({p.slideCount} diapositivas)
                </option>
              ))
            )}
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={handleDownload}
            disabled={!selectedPres || downloading}
            className="min-h-[44px] px-4 rounded-xl bg-white/8 hover:bg-white/15 border border-white/10 text-xs font-medium text-white flex items-center gap-2 disabled:opacity-40 whitespace-nowrap"
          >
            <Download className="w-4 h-4 text-[#D4AF37]" />
            <span>{downloading ? 'Descargando...' : 'Descargar sin internet'}</span>
          </button>
          <button
            type="button"
            onClick={handleStart}
            disabled={!selectedPres || starting || slides.length === 0}
            className="min-h-[44px] px-6 rounded-xl bg-[#D4AF37] hover:bg-[#E5C158] text-[#0B0D11] text-sm font-bold flex items-center gap-2 disabled:opacity-40 whitespace-nowrap"
          >
            <Play className="w-4 h-4" />
            <span>{starting ? 'Iniciando...' : 'INICIAR PROYECCIÓN'}</span>
          </button>
        </div>
      </div>

      {selectedPres && slides.length === 0 && (
        <div className="bg-amber-500/10 border border-amber-500/30 rounded-xl p-4 text-xs text-amber-200">
          Esta presentación aún no tiene diapositivas. Agrega al menos una en el Editor de Presentaciones antes de iniciar la proyección.
        </div>
      )}

      {/* Active Session Console */}
      {activeSession && activeSession.status === 'active' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* QR & Pairing Card */}
          <div className="lg:col-span-5 bg-[#12161E] border border-[#D4AF37]/35 rounded-2xl p-6 space-y-5">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-xs font-mono-ui uppercase tracking-wider text-[#E5C158]">
                  Cabina del Predicador vs Pantalla Pública
                </p>
                <h2 className="font-display text-2xl font-semibold text-white mt-0.5">
                  Conectar Teléfono / Televisor
                </h2>
              </div>
              <Smartphone className="w-6 h-6 text-[#D4AF37]" />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px]">
              <div className="p-2.5 rounded-xl bg-[#0B0D11] border border-white/10">
                <p className="font-semibold text-white">Pantalla Pública (/display)</p>
                <p className="text-slate-400 mt-0.5">Televisor o proyector. Solo muestra la diapositiva 16:9 limpia.</p>
              </div>
              <div className="p-2.5 rounded-xl bg-[#0B0D11] border border-[#D4AF37]/30">
                <p className="font-semibold text-[#E5C158]">Predicador (/predicador)</p>
                <p className="text-slate-400 mt-0.5">Tu teléfono o tablet. Notas privadas, desarrollo y cambio de diapositivas.</p>
              </div>
            </div>

            <div className="flex flex-col items-center bg-white p-5 rounded-2xl">
              <QRCodeSVG value={remoteUrl} size={196} level="M" />
            </div>

            <div className="grid grid-cols-2 gap-3 text-center">
              <div className="p-3 rounded-xl bg-[#0B0D11] border border-white/10">
                <p className="text-[11px] text-slate-400">Código de sesión</p>
                <p className="font-mono-ui text-xl font-bold tracking-widest text-[#E5C158] mt-0.5">
                  {activeSession.id}
                </p>
              </div>
              <div className="p-3 rounded-xl bg-[#0B0D11] border border-white/10">
                <p className="text-[11px] text-slate-400">PIN de control</p>
                <p className="font-mono-ui text-xl font-bold tracking-widest text-white mt-0.5">
                  {activeSessionPin || 'Autor'}
                </p>
              </div>
            </div>

            <div className="space-y-2.5">
              <a
                href={displayUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full min-h-[44px] rounded-xl bg-[#D4AF37] hover:bg-[#E5C158] text-[#0B0D11] text-sm font-semibold flex items-center justify-center gap-2"
              >
                <Monitor className="w-4 h-4" />
                <span>Abrir Pantalla Pública (/display)</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>

              <button
                type="button"
                onClick={() => onOpenDisplayWindow(activeSession.id)}
                className="w-full min-h-[40px] rounded-xl bg-white/10 hover:bg-white/15 border border-white/10 text-xs font-semibold text-white flex items-center justify-center gap-2"
              >
                <Monitor className="w-3.5 h-3.5 text-[#D4AF37]" />
                <span>Proyectar aquí (HDMI / Pantalla completa)</span>
              </button>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={copyDisplayLink}
                  className="min-h-[40px] px-3 rounded-xl bg-white/8 hover:bg-white/15 border border-white/10 text-xs font-medium text-white flex items-center justify-center gap-1.5"
                >
                  {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copied ? 'Copiado' : 'Copiar link TV'}</span>
                </button>
                <button
                  type="button"
                  onClick={handleGoogleCast}
                  className="min-h-[40px] px-3 rounded-xl bg-white/8 hover:bg-white/15 border border-white/10 text-xs font-medium text-white flex items-center justify-center gap-1.5"
                >
                  <Cast className="w-3.5 h-3.5 text-[#D4AF37]" />
                  <span>Google Cast</span>
                </button>
              </div>

              <button
                type="button"
                onClick={() => onOpenRemoteView(activeSession.id, activeSessionPin)}
                className="w-full min-h-[40px] rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-medium text-slate-200"
              >
                Abrir ventana Predicador (/predicador) aquí
              </button>
            </div>

            {castNotice && (
              <p className="text-xs text-slate-300 bg-[#0B0D11] border border-white/10 rounded-xl p-3 leading-relaxed">
                {castNotice}
              </p>
            )}
          </div>

          {/* Live Monitor & Quick Controls */}
          <div className="lg:col-span-7 bg-[#12161E] border border-white/10 rounded-2xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-xs text-slate-400">Monitor en vivo</p>
                <p className="text-sm font-semibold text-white">
                  Diapositiva {activeSession.currentSlideIndex + 1} de{' '}
                  {activeSession.slidesSummary.length}
                </p>
              </div>
              <button
                type="button"
                onClick={() => onUpdateSession({ status: 'ended', isPlaying: false })}
                className="px-3.5 py-2 rounded-lg bg-red-500/15 hover:bg-red-500/25 border border-red-500/30 text-xs font-semibold text-red-200 flex items-center gap-1.5"
              >
                <Power className="w-3.5 h-3.5" />
                <span>Finalizar proyección</span>
              </button>
            </div>

            <div className="rounded-xl overflow-hidden border border-white/15">
              {currentSlide && (
                <SlideCanvas
                  slide={currentSlide}
                  isBlackScreen={activeSession.isBlackScreen}
                />
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={activeSession.currentSlideIndex <= 0}
                  onClick={() =>
                    onUpdateSession({
                      currentSlideIndex: Math.max(0, activeSession.currentSlideIndex - 1),
                    })
                  }
                  className="min-h-[44px] px-4 rounded-xl bg-white/10 hover:bg-white/15 disabled:opacity-40 text-sm font-semibold text-white flex items-center gap-1.5"
                >
                  <ChevronLeft className="w-4 h-4" />
                  <span>Anterior</span>
                </button>
                <button
                  type="button"
                  disabled={
                    activeSession.currentSlideIndex >= activeSession.slidesSummary.length - 1
                  }
                  onClick={() =>
                    onUpdateSession({
                      currentSlideIndex: Math.min(
                        activeSession.slidesSummary.length - 1,
                        activeSession.currentSlideIndex + 1
                      ),
                    })
                  }
                  className="min-h-[44px] px-4 rounded-xl bg-[#D4AF37] hover:bg-[#E5C158] disabled:opacity-40 text-sm font-semibold text-[#0B0D11] flex items-center gap-1.5"
                >
                  <span>Siguiente</span>
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>

              <button
                type="button"
                onClick={() =>
                  onUpdateSession({ isBlackScreen: !activeSession.isBlackScreen })
                }
                className={`min-h-[44px] px-4 rounded-xl border text-xs font-semibold flex items-center gap-2 ${
                  activeSession.isBlackScreen
                    ? 'bg-emerald-500/20 border-emerald-500/40 text-emerald-200'
                    : 'bg-white/8 border-white/10 text-white'
                }`}
              >
                {activeSession.isBlackScreen ? (
                  <>
                    <Eye className="w-4 h-4" />
                    <span>Volver a proyectar</span>
                  </>
                ) : (
                  <>
                    <EyeOff className="w-4 h-4" />
                    <span>Pantalla negra</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
