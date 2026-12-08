import React, { useEffect, useRef, useState } from 'react';
import {
  doc,
  getDoc,
  onSnapshot,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { User } from 'firebase/auth';
import { Html5Qrcode } from 'html5-qrcode';
import {
  ChevronLeft,
  ChevronRight,
  Clock,
  Eye,
  EyeOff,
  FileText,
  Pause,
  Play,
  Power,
  QrCode,
  RotateCcw,
  Save,
  Smartphone,
  Volume2,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { SlideCanvas } from '../components/SlideCanvas';
import { db, handleFirestoreError, OperationType, signInWithGoogle } from '../firebase';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import { ProjectionSession, SlideSummary, VideoCommand } from '../types';
import { resolveSlideListWithOfflineMedia } from '../utils/offlineCache';

interface RemoteControlViewProps {
  user: User | null;
  initialSessionId?: string;
  initialPin?: string;
  onExit?: () => void;
}

function formatChrono(seconds: number): string {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export const RemoteControlView: React.FC<RemoteControlViewProps> = ({
  user,
  initialSessionId,
  initialPin,
  onExit,
}) => {
  const isOnline = useOnlineStatus();
  const [sessionId, setSessionId] = useState<string>(() => {
    if (initialSessionId) return initialSessionId;
    const params = new URLSearchParams(window.location.search);
    return (params.get('session') || '').toUpperCase();
  });
  const [pinCode, setPinCode] = useState<string>(() => {
    if (initialPin) return initialPin;
    const params = new URLSearchParams(window.location.search);
    return params.get('pin') || '';
  });

  const [manualCode, setManualCode] = useState(sessionId);
  const [manualPin, setManualPin] = useState(pinCode);
  const [isScanningQR, setIsScanningQR] = useState(false);
  const [scanError, setScanError] = useState<string | null>(null);
  const scannerRef = useRef<Html5Qrcode | null>(null);

  const [session, setSession] = useState<ProjectionSession | null>(null);
  const [slides, setSlides] = useState<SlideSummary[]>([]);
  const [isPaired, setIsPaired] = useState(false);
  const [pairError, setPairError] = useState<string | null>(null);
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  // Preacher private notes (ONLY visible on /remote, never on /display)
  const [privateNotes, setPrivateNotes] = useState('');
  const [notesSaving, setNotesSaving] = useState(false);
  const [activeTab, setActiveTab] = useState<'controls' | 'notes'>('controls');

  // Sermon stopwatch
  const [elapsedSec, setElapsedSec] = useState(0);
  const [timerRunning, setTimerRunning] = useState(false);

  useEffect(() => {
    if (!timerRunning) return;
    const id = window.setInterval(() => setElapsedSec((p) => p + 1), 1000);
    return () => window.clearInterval(id);
  }, [timerRunning]);

  // QR Scanner lifecycle
  useEffect(() => {
    if (!isScanningQR) {
      if (scannerRef.current) {
        scannerRef.current.stop().catch(() => undefined);
        scannerRef.current = null;
      }
      return;
    }

    const startScanner = async () => {
      setScanError(null);
      try {
        const scanner = new Html5Qrcode('pulpito-qr-reader');
        scannerRef.current = scanner;
        await scanner.start(
          { facingMode: 'environment' },
          { fps: 10, qrbox: { width: 220, height: 220 } },
          (decodedText) => {
            try {
              const url = new URL(decodedText);
              const s = (url.searchParams.get('session') || '').toUpperCase();
              const p = url.searchParams.get('pin') || '';
              if (s) {
                setSessionId(s);
                setManualCode(s);
                if (p) {
                  setPinCode(p);
                  setManualPin(p);
                }
                setIsScanningQR(false);
              }
            } catch {
              // Raw code fallback
              const clean = decodedText.trim().toUpperCase();
              if (clean.length >= 4) {
                setSessionId(clean);
                setManualCode(clean);
                setIsScanningQR(false);
              }
            }
          },
          () => undefined
        );
      } catch (err) {
        setScanError(
          err instanceof Error
            ? `No se pudo iniciar la cámara: ${err.message}`
            : 'Permite el acceso a la cámara para escanear el código QR.'
        );
      }
    };

    startScanner();
    return () => {
      if (scannerRef.current) {
        scannerRef.current.stop().catch(() => undefined);
        scannerRef.current = null;
      }
    };
  }, [isScanningQR]);

  // Pair controller and subscribe to live session + private notes
  useEffect(() => {
    if (!user || !sessionId) return;
    setPairError(null);
    let cancelled = false;

    const pairAndSubscribe = async () => {
      const sessionRef = doc(db, 'projectionSessions', sessionId);
      try {
        const snap = await getDoc(sessionRef);
        if (!snap.exists()) {
          if (!cancelled) setPairError('La sesión indicada no existe o ya expiró.');
          return;
        }
        const data = snap.data() as ProjectionSession;
        const isOwner = data.ownerId === user.uid;

        if (!isOwner) {
          if (!pinCode) {
            if (!cancelled) setPairError('Ingresa el PIN de conexión del código QR.');
            return;
          }
          const controllerRef = doc(db, 'projectionSessions', sessionId, 'controllers', user.uid);
          const ctrlSnap = await getDoc(controllerRef);
          if (!ctrlSnap.exists()) {
            await setDoc(controllerRef, {
              uid: user.uid,
              pinAttempt: pinCode,
              joinedAt: serverTimestamp(),
            });
          }
        }
        if (!cancelled) setIsPaired(true);
      } catch (err) {
        if (!cancelled) {
          setPairError(
            'PIN inválido o sin autorización para controlar esta sesión. Verifica el código QR.'
          );
          console.error(err);
        }
        return;
      }
    };

    pairAndSubscribe();

    const unsubSession = onSnapshot(
      doc(db, 'projectionSessions', sessionId),
      async (snap) => {
        if (!snap.exists()) return;
        const data = snap.data() as ProjectionSession;
        setSession(data);
        const resolved = await resolveSlideListWithOfflineMedia(data.slidesSummary || []);
        setSlides(resolved);
      },
      (err) => {
        handleFirestoreError(err, OperationType.GET, `projectionSessions/${sessionId}`);
      }
    );

    const unsubPrivate = onSnapshot(
      doc(db, 'projectionSessions', sessionId, 'privateState', 'notes'),
      (snap) => {
        if (snap.exists()) {
          setPrivateNotes((snap.data() as { notes?: string }).notes || '');
        }
      },
      () => {
        // Non-owner controllers intentionally cannot read preacher's private notes
      }
    );

    return () => {
      cancelled = true;
      unsubSession();
      unsubPrivate();
    };
  }, [user, sessionId, pinCode]);

  const sendUpdate = async (patch: Record<string, unknown>) => {
    if (!sessionId || !session) return;
    // Also broadcast locally so same-device windows respond instantly even offline
    const bc = new BroadcastChannel(`pulpito-projection-${sessionId}`);
    bc.postMessage(patch);
    bc.close();

    // Optimistic local state
    setSession((prev) => (prev ? { ...prev, ...patch } : prev));

    if (!isOnline) return;
    try {
      await updateDoc(doc(db, 'projectionSessions', sessionId), {
        ...patch,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `projectionSessions/${sessionId}`);
    }
  };

  const handlePrev = () => {
    if (!session) return;
    const prevIdx = Math.max(0, session.currentSlideIndex - 1);
    sendUpdate({ currentSlideIndex: prevIdx });
  };

  const handleNext = () => {
    if (!session) return;
    const maxIdx = Math.max(0, (slides.length || session.totalSlides) - 1);
    const nextIdx = Math.min(maxIdx, session.currentSlideIndex + 1);
    sendUpdate({ currentSlideIndex: nextIdx });
  };

  const handleTogglePlayPause = () => {
    if (!session) return;
    const nextPlay = !session.isPlaying;
    const nextCmd: VideoCommand = nextPlay ? 'play' : 'pause';
    sendUpdate({
      isPlaying: nextPlay,
      videoCommand: nextCmd,
      videoCommandSeq: (session.videoCommandSeq || 0) + 1,
    });
  };

  const handleRestartVideo = () => {
    if (!session) return;
    sendUpdate({
      isPlaying: true,
      videoCommand: 'restart',
      videoCommandSeq: (session.videoCommandSeq || 0) + 1,
    });
  };

  const handleVolumeChange = (vol: number) => {
    if (!session) return;
    sendUpdate({ videoVolume: vol });
  };

  const handleToggleBlack = () => {
    if (!session) return;
    sendUpdate({ isBlackScreen: !session.isBlackScreen });
  };

  const handleEndSession = async () => {
    if (!session) return;
    await sendUpdate({ status: 'ended', isPlaying: false });
  };

  const handleSaveNotes = async () => {
    if (!user || !sessionId || !session || session.ownerId !== user.uid) return;
    setNotesSaving(true);
    try {
      await updateDoc(doc(db, 'projectionSessions', sessionId, 'privateState', 'notes'), {
        notes: privateNotes,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(
        err,
        OperationType.UPDATE,
        `projectionSessions/${sessionId}/privateState/notes`
      );
    } finally {
      setNotesSaving(false);
    }
  };

  if (!user) {
    return (
      <div className="min-h-screen bg-[#0B0D11] text-slate-100 flex items-center justify-center p-5">
        <div className="max-w-md w-full bg-[#12161E] border border-white/10 rounded-2xl p-7 space-y-5 text-center">
          <Smartphone className="w-10 h-10 text-[#D4AF37] mx-auto" />
          <div className="space-y-2">
            <h1 className="font-display text-3xl font-semibold text-white">
              Control Remoto del Predicador
            </h1>
            <p className="text-sm text-slate-400">
              Inicia sesión con tu cuenta de Google para enlazar este dispositivo con seguridad a tu presentación.
            </p>
          </div>
          {sessionId && (
            <div className="py-2.5 px-4 rounded-xl bg-[#0B0D11] border border-white/10 text-xs font-mono-ui text-[#E5C158]">
              Sesión detectada: {sessionId}
            </div>
          )}
          {authError && (
            <p className="text-xs text-amber-200 bg-amber-500/10 border border-amber-500/30 rounded-xl p-3 text-left">
              {authError}
            </p>
          )}
          <button
            type="button"
            disabled={signingIn}
            onClick={async () => {
              setSigningIn(true);
              setAuthError(null);
              const res = await signInWithGoogle();
              if (!res.ok && res.error) setAuthError(res.error);
              setSigningIn(false);
            }}
            className="w-full min-h-[48px] rounded-xl bg-[#D4AF37] text-[#0B0D11] font-semibold text-sm hover:bg-[#E5C158] disabled:opacity-60 transition-colors"
          >
            {signingIn ? 'Abriendo Google...' : 'Conectar con Google'}
          </button>
        </div>
      </div>
    );
  }

  if (!sessionId || !isPaired) {
    return (
      <div className="min-h-full bg-[#0B0D11] text-slate-100 flex flex-col items-center justify-center p-4 sm:p-6">
        <div className="w-full max-w-md bg-[#12161E] border border-white/10 rounded-2xl p-6 space-y-5">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="font-display text-2xl font-semibold text-white">
                Enlazar Control Remoto
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Escanea el código QR de la proyección o ingresa el código numérico.
              </p>
            </div>
            {onExit && (
              <button
                type="button"
                onClick={onExit}
                className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-white/10"
              >
                <X className="w-5 h-5" />
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={() => setIsScanningQR((p) => !p)}
            className="w-full min-h-[48px] rounded-xl bg-[#D4AF37] text-[#0B0D11] font-semibold text-sm flex items-center justify-center gap-2 hover:bg-[#E5C158] transition-colors"
          >
            <QrCode className="w-5 h-5" />
            <span>{isScanningQR ? 'Cerrar escáner QR' : 'Escanear código QR con cámara'}</span>
          </button>

          {isScanningQR && (
            <div className="rounded-xl overflow-hidden bg-black border border-white/10 p-2">
              <div id="pulpito-qr-reader" className="w-full" />
              {scanError && <p className="text-xs text-amber-300 mt-2 text-center">{scanError}</p>}
            </div>
          )}

          <div className="relative flex items-center py-1">
            <div className="flex-grow border-t border-white/10" />
            <span className="px-3 text-xs text-slate-500">o ingresa el código manualmente</span>
            <div className="flex-grow border-t border-white/10" />
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (manualCode.trim()) {
                setSessionId(manualCode.trim().toUpperCase());
                setPinCode(manualPin.trim().toUpperCase());
              }
            }}
            className="space-y-3"
          >
            <div>
              <label className="block text-xs text-slate-400 mb-1">Código de sesión</label>
              <input
                type="text"
                value={manualCode}
                onChange={(e) => setManualCode(e.target.value.toUpperCase())}
                placeholder="Ej. A7K9P2"
                className="w-full px-4 py-3 rounded-xl bg-[#0B0D11] border border-white/15 font-mono-ui text-base tracking-widest text-white focus:outline-none focus:border-[#D4AF37]"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">
                PIN de seguridad (opcional si eres el autor)
              </label>
              <input
                type="text"
                value={manualPin}
                onChange={(e) => setManualPin(e.target.value.toUpperCase())}
                placeholder="Ej. 482915"
                className="w-full px-4 py-3 rounded-xl bg-[#0B0D11] border border-white/15 font-mono-ui text-base tracking-widest text-white focus:outline-none focus:border-[#D4AF37]"
              />
            </div>

            {pairError && (
              <p className="text-xs text-red-400 bg-red-500/10 border border-red-500/25 rounded-lg p-3">
                {pairError}
              </p>
            )}

            <button
              type="submit"
              className="w-full min-h-[48px] rounded-xl bg-white/10 hover:bg-white/15 text-white font-semibold text-sm transition-colors"
            >
              Conectar al púlpito
            </button>
          </form>
        </div>
      </div>
    );
  }

  const currentSlide = slides[session?.currentSlideIndex || 0];
  const nextSlide = slides[(session?.currentSlideIndex || 0) + 1];
  const isVideoSlide = currentSlide?.template === 'fullscreen_video';
  const isOwner = session?.ownerId === user.uid;

  return (
    <div className="min-h-screen bg-[#0B0D11] text-slate-100 flex flex-col pb-24 sm:pb-6">
      {/* Compact Sticky Mobile Top Bar (<= 56px) */}
      <header className="sticky top-0 z-30 h-14 px-4 bg-[#12161E]/95 backdrop-blur-md border-b border-white/10 flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm font-semibold text-white truncate">
            {session?.presentationTitle || 'Modo Predicador'}
          </p>
          <p className="text-[11px] font-mono-ui text-slate-400 flex items-center gap-1.5">
            {isOnline ? (
              <>
                <Wifi className="w-3 h-3 text-emerald-400" />
                <span>Conectado · {sessionId}</span>
              </>
            ) : (
              <>
                <WifiOff className="w-3 h-3 text-amber-400" />
                <span>Sin conexión</span>
              </>
            )}
          </p>
        </div>

        {/* Stopwatch */}
        <div className="flex items-center gap-2 shrink-0">
          <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#0B0D11] border border-white/10">
            <Clock className="w-3.5 h-3.5 text-[#D4AF37]" />
            <span className="font-mono-ui text-xs text-white">{formatChrono(elapsedSec)}</span>
          </div>
          <button
            type="button"
            onClick={() => setTimerRunning((p) => !p)}
            className="min-h-[36px] px-2.5 rounded-lg bg-white/10 text-xs font-medium text-white hover:bg-white/15"
          >
            {timerRunning ? 'Pausar' : 'Iniciar'}
          </button>
          <button
            type="button"
            onClick={() => {
              setTimerRunning(false);
              setElapsedSec(0);
            }}
            className="min-h-[36px] px-2 rounded-lg bg-white/5 text-slate-400 hover:text-white"
            aria-label="Reiniciar cronómetro"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
        </div>
      </header>

      {/* Segmented switcher: Controls vs Private Notes */}
      <div className="px-4 pt-3 max-w-4xl w-full mx-auto">
        <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#12161E] border border-white/10">
          <button
            type="button"
            onClick={() => setActiveTab('controls')}
            className={`min-h-[44px] rounded-lg text-xs font-semibold transition-colors ${
              activeTab === 'controls'
                ? 'bg-[#D4AF37] text-[#0B0D11]'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            Control de Proyección
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('notes')}
            className={`min-h-[44px] rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors ${
              activeTab === 'notes'
                ? 'bg-[#D4AF37] text-[#0B0D11]'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            <FileText className="w-4 h-4" />
            <span>Notas Privadas</span>
          </button>
        </div>
      </div>

      {activeTab === 'controls' ? (
        <div className="flex-1 px-4 py-4 max-w-4xl w-full mx-auto space-y-4">
          {/* Slide Previews: Current + Next */}
          <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
            <div className="md:col-span-8 bg-[#12161E] border border-white/10 rounded-2xl p-3 space-y-2">
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span>
                  En pantalla · Diapositiva {(session?.currentSlideIndex || 0) + 1} de{' '}
                  {slides.length || session?.totalSlides || 1}
                </span>
                {session?.isBlackScreen && (
                  <span className="text-amber-400 font-semibold">Pantalla en negro</span>
                )}
              </div>
              <div className="rounded-xl overflow-hidden border border-white/10">
                {currentSlide ? (
                  <SlideCanvas
                    slide={currentSlide}
                    isBlackScreen={session?.isBlackScreen}
                    compact
                  />
                ) : (
                  <div className="aspect-video bg-black flex items-center justify-center text-xs text-slate-500">
                    Sin diapositiva activa
                  </div>
                )}
              </div>
            </div>

            <div className="md:col-span-4 bg-[#12161E] border border-white/10 rounded-2xl p-3 space-y-2">
              <span className="text-xs text-slate-400 block">Siguiente diapositiva</span>
              <div className="rounded-xl overflow-hidden border border-white/10 opacity-85">
                {nextSlide ? (
                  <SlideCanvas slide={nextSlide} compact />
                ) : (
                  <div className="aspect-video bg-[#0B0D11] flex items-center justify-center text-xs text-slate-500">
                    Fin de la presentación
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Primary Thumb-Zone Navigation */}
          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={handlePrev}
              disabled={!session || session.currentSlideIndex <= 0 || session.status === 'ended'}
              className="min-h-[68px] rounded-2xl bg-[#171D28] border border-white/10 hover:border-[#D4AF37]/50 active:scale-[0.98] disabled:opacity-40 flex items-center justify-center gap-2 text-base font-semibold text-white transition-all"
            >
              <ChevronLeft className="w-6 h-6" />
              <span>Anterior</span>
            </button>
            <button
              type="button"
              onClick={handleNext}
              disabled={
                !session ||
                session.currentSlideIndex >= Math.max(0, slides.length - 1) ||
                session.status === 'ended'
              }
              className="min-h-[68px] rounded-2xl bg-[#D4AF37] hover:bg-[#E5C158] active:scale-[0.98] disabled:opacity-40 flex items-center justify-center gap-2 text-base font-bold text-[#0B0D11] transition-all"
            >
              <span>Siguiente</span>
              <ChevronRight className="w-6 h-6" />
            </button>
          </div>

          {/* Playback, Volume & Black Screen Controls */}
          <div className="bg-[#12161E] border border-white/10 rounded-2xl p-4 space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <button
                type="button"
                onClick={handleTogglePlayPause}
                className="min-h-[52px] rounded-xl bg-white/8 hover:bg-white/15 border border-white/10 flex items-center justify-center gap-2 text-sm font-medium text-white"
              >
                {session?.isPlaying ? (
                  <>
                    <Pause className="w-4 h-4 text-[#D4AF37]" />
                    <span>Pausar</span>
                  </>
                ) : (
                  <>
                    <Play className="w-4 h-4 text-[#D4AF37]" />
                    <span>Reproducir</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={handleRestartVideo}
                disabled={!isVideoSlide}
                className="min-h-[52px] rounded-xl bg-white/8 hover:bg-white/15 disabled:opacity-40 border border-white/10 flex items-center justify-center gap-2 text-sm font-medium text-white"
              >
                <RotateCcw className="w-4 h-4" />
                <span>Reiniciar video</span>
              </button>

              <button
                type="button"
                onClick={handleToggleBlack}
                className={`min-h-[52px] rounded-xl border flex items-center justify-center gap-2 text-sm font-medium transition-colors ${
                  session?.isBlackScreen
                    ? 'bg-emerald-500/20 border-emerald-500/40 text-emerald-200'
                    : 'bg-white/8 hover:bg-white/15 border-white/10 text-white'
                }`}
              >
                {session?.isBlackScreen ? (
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

              <button
                type="button"
                onClick={handleEndSession}
                disabled={session?.status === 'ended'}
                className="min-h-[52px] rounded-xl bg-red-500/15 hover:bg-red-500/25 border border-red-500/30 flex items-center justify-center gap-2 text-sm font-medium text-red-200"
              >
                <Power className="w-4 h-4" />
                <span>Finalizar</span>
              </button>
            </div>

            {isVideoSlide && (
              <div className="flex items-center gap-3 pt-2 border-t border-white/10">
                <Volume2 className="w-4 h-4 text-[#D4AF37] shrink-0" />
                <span className="text-xs text-slate-300 shrink-0">Volumen de video</span>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={session?.videoVolume ?? 1}
                  onChange={(e) => handleVolumeChange(Number(e.target.value))}
                  className="w-full accent-[#D4AF37] h-2 cursor-pointer"
                />
                <span className="text-xs font-mono-ui text-slate-400 w-10 text-right">
                  {Math.round((session?.videoVolume ?? 1) * 100)}%
                </span>
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="flex-1 px-4 py-4 max-w-4xl w-full mx-auto flex flex-col gap-3">
          <div className="bg-[#12161E] border border-white/10 rounded-2xl p-4 flex-1 flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-white">
                  Notas Privadas del Predicador
                </h3>
                <p className="text-xs text-slate-400">
                  Estas notas solo son visibles aquí y nunca se proyectan en la pantalla pública.
                </p>
              </div>
              {isOwner && (
                <button
                  type="button"
                  onClick={handleSaveNotes}
                  disabled={notesSaving}
                  className="min-h-[40px] px-3.5 rounded-lg bg-[#D4AF37] text-[#0B0D11] text-xs font-semibold flex items-center gap-1.5 hover:bg-[#E5C158] shrink-0"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{notesSaving ? 'Guardando...' : 'Guardar notas'}</span>
                </button>
              )}
            </div>
            <textarea
              value={privateNotes}
              onChange={(e) => setPrivateNotes(e.target.value)}
              readOnly={!isOwner}
              rows={12}
              placeholder={
                isOwner
                  ? 'Escribe aquí tus apuntes privados, tiempos de llamado o recordatorios pastorales...'
                  : 'Las notas privadas pertenecen únicamente al autor de la prédica.'
              }
              className="w-full flex-1 rounded-xl bg-[#0B0D11] border border-white/10 p-4 text-base text-slate-100 leading-relaxed focus:outline-none focus:border-[#D4AF37]"
            />
          </div>
        </div>
      )}
    </div>
  );
};
