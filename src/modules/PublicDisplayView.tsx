import React, { useEffect, useState } from 'react';
import { doc, onSnapshot, updateDoc, serverTimestamp } from 'firebase/firestore';
import { Cast, Maximize, Monitor, Minimize, WifiOff } from 'lucide-react';
import { SlideCanvas } from '../components/SlideCanvas';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import { ProjectionSession, SlideSummary } from '../types';
import { getCachedPresentation, resolveSlideListWithOfflineMedia } from '../utils/offlineCache';

interface PublicDisplayViewProps {
  initialSessionId?: string;
  onExit?: () => void;
}

export const PublicDisplayView: React.FC<PublicDisplayViewProps> = ({
  initialSessionId,
  onExit,
}) => {
  const isOnline = useOnlineStatus();
  const [sessionId, setSessionId] = useState<string>(() => {
    if (initialSessionId) return initialSessionId;
    const params = new URLSearchParams(window.location.search);
    return params.get('session') || '';
  });
  const [manualCode, setManualCode] = useState('');
  const [session, setSession] = useState<ProjectionSession | null>(null);
  const [resolvedSlides, setResolvedSlides] = useState<SlideSummary[]>([]);
  const [localSlideIndex, setLocalSlideIndex] = useState<number>(0);
  const [localBlack, setLocalBlack] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  // Subscribe to Firestore projection session + BroadcastChannel for zero-latency local/offline sync
  useEffect(() => {
    if (!sessionId) return;
    setErrorMsg(null);

    const channel = new BroadcastChannel(`pulpito-projection-${sessionId}`);
    channel.onmessage = (event) => {
      const payload = event.data as Partial<ProjectionSession>;
      if (typeof payload.currentSlideIndex === 'number') {
        setLocalSlideIndex(payload.currentSlideIndex);
      }
      if (typeof payload.isBlackScreen === 'boolean') {
        setLocalBlack(payload.isBlackScreen);
      }
      if (Array.isArray(payload.slidesSummary)) {
        resolveSlideListWithOfflineMedia(payload.slidesSummary)
          .then((resolved) => setResolvedSlides(resolved))
          .catch(() => undefined);
      }
    };

    const docRef = doc(db, 'projectionSessions', sessionId);
    const unsub = onSnapshot(
      docRef,
      async (snap) => {
        if (!snap.exists()) {
          setErrorMsg('No se encontró la sesión de proyección con ese código.');
          return;
        }
        const data = snap.data() as ProjectionSession;
        setSession(data);
        setLocalSlideIndex(data.currentSlideIndex);
        setLocalBlack(data.isBlackScreen);

        const slidesWithOffline = await resolveSlideListWithOfflineMedia(
          data.slidesSummary || []
        );
        setResolvedSlides(slidesWithOffline);
      },
      async (err) => {
        // Fallback to offline cache if network is lost rather than closing presentation
        const cachedId = session?.presentationId;
        if (cachedId) {
          const cached = await getCachedPresentation(cachedId);
          if (cached) {
            const offlineSlides = await resolveSlideListWithOfflineMedia(
              cached.slides.map((s) => ({ ...s }))
            );
            setResolvedSlides(offlineSlides);
            return;
          }
        }
        try {
          handleFirestoreError(err, OperationType.GET, `projectionSessions/${sessionId}`);
        } catch (wrapped) {
          setErrorMsg(wrapped instanceof Error ? wrapped.message : 'Error de sincronización.');
        }
      }
    );

    return () => {
      unsub();
      channel.close();
    };
  }, [sessionId]);

  // Keyboard shortcuts for HDMI local projection (arrows, B for black screen, F for fullscreen)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (!session && resolvedSlides.length === 0) return;
      const total = resolvedSlides.length;
      if (e.key === 'ArrowRight' || e.key === ' ') {
        e.preventDefault();
        setLocalSlideIndex((prev) => Math.min(Math.max(total - 1, 0), prev + 1));
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        setLocalSlideIndex((prev) => Math.max(0, prev - 1));
      } else if (e.key.toLowerCase() === 'b') {
        setLocalBlack((prev) => !prev);
      } else if (e.key.toLowerCase() === 'f') {
        toggleFullscreen();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [session, resolvedSlides.length]);

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().catch(() => undefined);
    } else {
      document.exitFullscreen?.().catch(() => undefined);
    }
  };

  const handleCast = async () => {
    const url = `${window.location.origin}/display?session=${encodeURIComponent(sessionId)}`;
    const PresentationCtor = (window as unknown as { PresentationRequest?: new (urls: string[]) => { start: () => Promise<unknown> } }).PresentationRequest;
    if (PresentationCtor) {
      try {
        const req = new PresentationCtor([url]);
        await req.start();
      } catch {
        // User cancelled or no receiver found
      }
    }
  };

  const handleVideoEnded = async () => {
    const nextIdx = Math.min(Math.max(resolvedSlides.length - 1, 0), localSlideIndex + 1);
    if (nextIdx !== localSlideIndex) {
      setLocalSlideIndex(nextIdx);
      if (sessionId && isOnline) {
        try {
          await updateDoc(doc(db, 'projectionSessions', sessionId), {
            currentSlideIndex: nextIdx,
            updatedAt: serverTimestamp(),
          });
        } catch {
          // Display might be unauthenticated TV; local advance still works
        }
      }
    }
  };

  if (!sessionId) {
    return (
      <div className="min-h-screen bg-[#050608] text-slate-100 flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-[#12161E] border border-white/10 rounded-2xl p-8 space-y-5 text-center">
          <Monitor className="w-10 h-10 text-[#D4AF37] mx-auto" />
          <div className="space-y-2">
            <p className="text-[11px] font-mono-ui uppercase tracking-wider text-[#E5C158]">
              Pantalla Pública · Televisor / Proyector
            </p>
            <h1 className="font-display text-3xl font-semibold text-white">
              Pantalla de Proyección
            </h1>
            <p className="text-sm text-slate-400">
              Esta vista muestra únicamente las diapositivas al público (nunca tus notas privadas). Ingresa el código de sesión generado en el computador.
            </p>
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (manualCode.trim()) {
                setSessionId(manualCode.trim().toUpperCase());
              }
            }}
            className="space-y-3"
          >
            <input
              type="text"
              value={manualCode}
              onChange={(e) => setManualCode(e.target.value.toUpperCase())}
              placeholder="Ej. A7K9P2"
              className="w-full px-4 py-3.5 rounded-xl bg-[#0B0D11] border border-white/15 text-center font-mono-ui text-lg tracking-widest text-white focus:outline-none focus:border-[#D4AF37]"
            />
            <button
              type="submit"
              className="w-full min-h-[48px] rounded-xl bg-[#D4AF37] text-[#0B0D11] font-semibold text-sm hover:bg-[#E5C158] transition-colors"
            >
              Conectar Pantalla
            </button>
          </form>
          {onExit && (
            <button
              type="button"
              onClick={onExit}
              className="text-xs text-slate-400 hover:text-white underline"
            >
              Volver a Púlpito Digital
            </button>
          )}
        </div>
      </div>
    );
  }

  if (errorMsg && resolvedSlides.length === 0) {
    return (
      <div className="min-h-screen bg-black text-slate-200 flex items-center justify-center p-6">
        <div className="max-w-md text-center space-y-4">
          <p className="font-display text-2xl text-[#E5C158]">Sesión no disponible</p>
          <p className="text-sm text-slate-400">{errorMsg}</p>
          <button
            type="button"
            onClick={() => {
              setSessionId('');
              setErrorMsg(null);
            }}
            className="px-5 py-2.5 rounded-lg bg-white/10 hover:bg-white/20 text-sm font-medium"
          >
            Ingresar otro código
          </button>
        </div>
      </div>
    );
  }

  if (session?.status === 'ended') {
    return (
      <div className="min-h-screen bg-black text-slate-300 flex flex-col items-center justify-center p-6 text-center space-y-3">
        <p className="font-display text-3xl text-[#D4AF37]">Presentación finalizada</p>
        <p className="text-sm text-slate-500">La sesión {sessionId} ha concluido.</p>
        {onExit && (
          <button
            type="button"
            onClick={onExit}
            className="mt-4 px-5 py-2.5 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-medium text-white"
          >
            Volver al panel
          </button>
        )}
      </div>
    );
  }

  const safeSlideIndex = Math.min(localSlideIndex, Math.max(0, resolvedSlides.length - 1));
  const currentSlide = resolvedSlides[safeSlideIndex];

  return (
    <div className="fixed inset-0 bg-black flex items-center justify-center overflow-hidden group">
      {currentSlide ? (
        <div className="w-full max-w-[177.78vh] aspect-video">
          <SlideCanvas
            slide={currentSlide}
            isPublicDisplay
            isBlackScreen={localBlack}
            remoteVideoCommand={session?.videoCommand}
            remoteVideoCommandSeq={session?.videoCommandSeq}
            remoteVideoVolume={session?.videoVolume}
            onVideoEnded={handleVideoEnded}
          />
        </div>
      ) : (
        <div className="text-center space-y-2">
          <div className="w-8 h-8 rounded-full border-2 border-[#D4AF37] border-t-transparent animate-spin mx-auto" />
          <p className="text-xs font-mono-ui text-slate-400">
            Sincronizando Pantalla Pública · Sesión {sessionId}
          </p>
        </div>
      )}

      {!isOnline && (
        <div className="fixed top-4 left-4 z-30 flex items-center gap-2 px-3 py-1.5 rounded-lg bg-amber-500/20 border border-amber-400/40 text-amber-200 text-xs">
          <WifiOff className="w-3.5 h-3.5" />
          <span>Modo sin internet · Contenido en caché</span>
        </div>
      )}

      {/* Subtle hover-only screen role indicator */}
      <div className="fixed bottom-4 left-4 z-30 opacity-0 group-hover:opacity-100 transition-opacity duration-200 pointer-events-none">
        <div className="px-3 py-1.5 rounded-lg bg-black/75 border border-white/15 text-[11px] font-mono-ui text-slate-300 flex items-center gap-2">
          <Monitor className="w-3.5 h-3.5 text-[#D4AF37]" />
          <span>Pantalla Pública · Solo diapositivas · Sesión {sessionId}</span>
        </div>
      </div>

      {/* Subtle hover-only HDMI / Cast controls */}
      <div className="fixed top-4 right-4 z-30 flex items-center gap-2 opacity-0 group-hover:opacity-100 transition-opacity duration-200">
        {typeof window !== 'undefined' && 'PresentationRequest' in window && (
          <button
            type="button"
            onClick={handleCast}
            className="px-3 py-2 rounded-lg bg-black/75 border border-white/15 text-xs font-medium text-slate-200 hover:text-white flex items-center gap-1.5"
          >
            <Cast className="w-3.5 h-3.5 text-[#D4AF37]" />
            <span>Transmitir</span>
          </button>
        )}
        <button
          type="button"
          onClick={toggleFullscreen}
          className="px-3 py-2 rounded-lg bg-black/75 border border-white/15 text-xs font-medium text-slate-200 hover:text-white flex items-center gap-1.5"
        >
          {isFullscreen ? <Minimize className="w-3.5 h-3.5" /> : <Maximize className="w-3.5 h-3.5" />}
          <span>{isFullscreen ? 'Salir pantalla completa' : 'Pantalla completa'}</span>
        </button>
        {onExit && (
          <button
            type="button"
            onClick={onExit}
            className="px-3 py-2 rounded-lg bg-black/75 border border-white/15 text-xs font-medium text-slate-300 hover:text-white"
          >
            Cerrar vista
          </button>
        )}
      </div>
    </div>
  );
};
