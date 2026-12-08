import React, { useEffect, useRef, useState } from 'react';
import { doc, onSnapshot, updateDoc, serverTimestamp } from 'firebase/firestore';
import { Cast, Maximize, Monitor, Minimize, Tv, Wifi, WifiOff } from 'lucide-react';
import { SlideCanvas } from '../components/SlideCanvas';
import { db } from '../firebase';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import { ProjectionSession, SlideSummary } from '../types';
import { getCachedPresentation, resolveSlideListWithOfflineMedia } from '../utils/offlineCache';
import { PresentationConnectionLike, startWifiPresentationCast } from '../utils/tvCastBridge';

interface PublicDisplayViewProps {
  initialSessionId?: string;
  onExit?: () => void;
}

interface PresentationReceiverConnectionListLike {
  connections: PresentationConnectionLike[];
  onconnectionavailable: ((event: { connection: PresentationConnectionLike }) => void) | null;
}

function getOrCreateTvId(): string {
  try {
    const existing = window.sessionStorage.getItem('pulpito_tv_device_id');
    if (existing) return existing;
    const created = `tv_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
    window.sessionStorage.setItem('pulpito_tv_device_id', created);
    return created;
  } catch {
    return `tv_${Date.now().toString(36)}`;
  }
}

export const PublicDisplayView: React.FC<PublicDisplayViewProps> = ({
  initialSessionId,
  onExit,
}) => {
  const isOnline = useOnlineStatus();
  const tvIdRef = useRef<string>(getOrCreateTvId());
  const lastServerSessionRef = useRef<string | null>(null);
  const castConnectionsRef = useRef<PresentationConnectionLike[]>([]);

  const isCastReceiverMode = (() => {
    if (typeof window === 'undefined') return false;
    const params = new URLSearchParams(window.location.search);
    const hasReceiverApi = Boolean(
      (navigator as unknown as { presentation?: { receiver?: unknown } }).presentation?.receiver
    );
    return params.get('cast') === '1' || hasReceiverApi;
  })();

  const [sessionId, setSessionId] = useState<string>(() => {
    if (initialSessionId) return initialSessionId;
    const params = new URLSearchParams(window.location.search);
    return (params.get('session') || '').toUpperCase();
  });
  const [manualCode, setManualCode] = useState('');
  const [session, setSession] = useState<ProjectionSession | null>(null);
  const [resolvedSlides, setResolvedSlides] = useState<SlideSummary[]>([]);
  const [localSlideIndex, setLocalSlideIndex] = useState<number>(0);
  const [localBlack, setLocalBlack] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Wi-Fi Smart TV Radar presence state
  const [tvPairCode, setTvPairCode] = useState<string>('');
  const [tvName, setTvName] = useState<string>('Televisor Smart TV');
  const [tvBrand, setTvBrand] = useState<string>('Smart TV Wi-Fi');
  const [radarOnline, setRadarOnline] = useState<boolean>(false);

  useEffect(() => {
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  // W3C Presentation Receiver API handshake for Google Cast / Chromecast 1-UA
  useEffect(() => {
    const presentationNav = (
      navigator as unknown as {
        presentation?: {
          receiver?: { connectionList: Promise<PresentationReceiverConnectionListLike> };
        };
      }
    ).presentation;

    const receiver = presentationNav?.receiver;
    if (!receiver) return;

    let disposed = false;

    const attachConnection = (conn: PresentationConnectionLike) => {
      if (!castConnectionsRef.current.includes(conn)) {
        castConnectionsRef.current.push(conn);
      }

      conn.onmessage = (event) => {
        try {
          const msg = JSON.parse(String(event.data || '{}')) as {
            type?: string;
            sessionId?: string;
            currentSlideIndex?: number;
            isBlackScreen?: boolean;
            slidesSummary?: SlideSummary[];
            status?: 'active' | 'ended';
          };

          if (msg.type === 'ping') {
            if (conn.state === 'connected') {
              conn.send(JSON.stringify({ type: 'pong' }));
            }
            return;
          }

          if (msg.type === 'sync') {
            if (msg.sessionId && msg.sessionId !== sessionId) {
              setSessionId(msg.sessionId.toUpperCase());
            }
            if (typeof msg.currentSlideIndex === 'number') {
              setLocalSlideIndex(msg.currentSlideIndex);
            }
            if (typeof msg.isBlackScreen === 'boolean') {
              setLocalBlack(msg.isBlackScreen);
            }
            if (Array.isArray(msg.slidesSummary)) {
              resolveSlideListWithOfflineMedia(msg.slidesSummary)
                .then((resolved) => {
                  if (!disposed) setResolvedSlides(resolved);
                })
                .catch(() => {
                  if (!disposed && msg.slidesSummary) setResolvedSlides(msg.slidesSummary);
                });
            }
            if (msg.status === 'ended') {
              setSession((prev) => (prev ? { ...prev, status: 'ended' } : prev));
            }
            if (conn.state === 'connected') {
              conn.send(JSON.stringify({ type: 'ack', sessionId: msg.sessionId || sessionId }));
            }
          }
        } catch {
          // Ignore malformed Cast frames cleanly
        }
      };

      conn.onclose = () => {
        castConnectionsRef.current = castConnectionsRef.current.filter((c) => c !== conn);
      };
      conn.onterminate = () => {
        castConnectionsRef.current = castConnectionsRef.current.filter((c) => c !== conn);
      };
    };

    receiver.connectionList
      .then((list) => {
        if (disposed) return;
        list.connections.forEach(attachConnection);
        list.onconnectionavailable = (ev) => {
          if (!disposed && ev.connection) {
            attachConnection(ev.connection);
          }
        };
      })
      .catch(() => undefined);

    return () => {
      disposed = true;
    };
  }, [sessionId]);

  // Announce this TV / Display on the Wi-Fi Radar (skipped in Chromecast 1-UA offscreen receiver mode)
  useEffect(() => {
    if (isCastReceiverMode) return;
    let active = true;
    const resolution = `${window.screen?.width || window.innerWidth}x${window.screen?.height || window.innerHeight}`;

    const announce = async () => {
      try {
        const res = await fetch('/api/tv/announce', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            tvId: tvIdRef.current,
            resolution,
            sessionId: sessionId || null,
          }),
        });
        if (!res.ok || !active) return;
        const data = (await res.json()) as {
          tvId?: string;
          pairCode?: string;
          name?: string;
          brand?: string;
          sessionId?: string | null;
          status?: 'waiting' | 'connected';
        };
        if (!active) return;
        if (data.pairCode) setTvPairCode(data.pairCode);
        if (data.name) setTvName(data.name);
        if (data.brand) setTvBrand(data.brand);
        setRadarOnline(true);

        const assigned = data.sessionId ? data.sessionId.toUpperCase() : null;
        if (assigned && assigned !== sessionId) {
          setErrorMsg(null);
          setSessionId(assigned);
        } else if (!assigned && lastServerSessionRef.current && sessionId === lastServerSessionRef.current) {
          setSessionId('');
          setSession(null);
          setResolvedSlides([]);
        }
        lastServerSessionRef.current = assigned;
      } catch {
        if (active) setRadarOnline(false);
      }
    };

    announce();
    const timer = window.setInterval(announce, 3000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [sessionId, isCastReceiverMode]);

  // Subscribe to Firestore projection session + BroadcastChannel for zero-latency local/offline sync
  useEffect(() => {
    if (!sessionId) return;
    setErrorMsg(null);

    let channel: BroadcastChannel | null = null;
    try {
      channel = new BroadcastChannel(`pulpito-projection-${sessionId}`);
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
            .catch(() => setResolvedSlides(payload.slidesSummary || []));
        }
      };
    } catch {
      // BroadcastChannel may be restricted in some cross-process sandboxes
    }

    const docRef = doc(db, 'projectionSessions', sessionId);
    const unsub = onSnapshot(
      docRef,
      async (snap) => {
        if (!snap.exists()) {
          // Do not wipe slides if already synced directly via PresentationConnection
          setResolvedSlides((prev) => {
            if (prev.length === 0) {
              setErrorMsg('No se encontró la sesión de proyección con ese código.');
            }
            return prev;
          });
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
      async () => {
        // Fallback cleanly to offline cache or PresentationConnection without throwing into ErrorBoundary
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
        if (resolvedSlides.length === 0) {
          setErrorMsg('Esperando sincronización con la cabina del predicador.');
        }
      }
    );

    return () => {
      unsub();
      channel?.close();
    };
  }, [sessionId]);

  // Keyboard shortcuts for HDMI / Smart TV remote projection (arrows, B for black screen, F for fullscreen)
  useEffect(() => {
    if (isCastReceiverMode) return;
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
  }, [session, resolvedSlides.length, isCastReceiverMode]);

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().catch(() => undefined);
    } else {
      document.exitFullscreen?.().catch(() => undefined);
    }
  };

  const handleCast = async () => {
    const url = `${window.location.origin}/display?session=${encodeURIComponent(sessionId)}&cast=1`;
    await startWifiPresentationCast(url);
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
        <div className="max-w-xl w-full bg-[#12161E] border border-[#D4AF37]/30 rounded-2xl p-8 space-y-6 text-center">
          <div className="flex items-center justify-center gap-3">
            <Tv className="w-9 h-9 text-[#D4AF37]" />
            <div className="text-left">
              <p className="text-[11px] font-mono-ui uppercase tracking-wider text-[#E5C158]">
                Receptor Smart TV · Pantalla Pública 16:9
              </p>
              <h1 className="font-display text-3xl font-semibold text-white">
                Púlpito Digital TV
              </h1>
            </div>
          </div>

          {/* Automatic Wi-Fi TV Radar Pairing Code */}
          <div className="rounded-2xl bg-[#0B0D11] border border-white/10 p-6 space-y-3">
            <div className="flex items-center justify-center gap-2 text-xs text-emerald-300">
              <Wifi className="w-4 h-4 animate-pulse" />
              <span>
                {radarOnline
                  ? `Televisor visible por Wi-Fi (${tvName})`
                  : isCastReceiverMode
                  ? 'Receptor Chromecast listo para recibir diapositivas'
                  : 'Conectando al radar Wi-Fi...'}
              </span>
            </div>

            <p className="text-xs text-slate-400">
              En tu computador o teléfono, ve a <strong className="text-white">Proyección en pantalla</strong> y pulsa{' '}
              <strong className="text-[#E5C158]">Conectar TV</strong> o escribe este código de TV:
            </p>

            <div className="py-3">
              <p className="font-mono-ui text-5xl sm:text-6xl font-bold tracking-[0.28em] text-[#E5C158] tabular-nums">
                {tvPairCode || '····'}
              </p>
            </div>

            <p className="text-[11px] font-mono-ui text-slate-500">
              {tvBrand} · {window.screen?.width || window.innerWidth}×{window.screen?.height || window.innerHeight} · Solo diapositivas (sin notas privadas)
            </p>
          </div>

          {/* Manual Session Code fallback */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (manualCode.trim()) {
                setSessionId(manualCode.trim().toUpperCase());
              }
            }}
            className="space-y-2.5 pt-1"
          >
            <p className="text-xs text-slate-400">
              ¿Prefieres ingresar el código de sesión directamente desde el control del televisor?
            </p>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                value={manualCode}
                onChange={(e) => setManualCode(e.target.value.toUpperCase())}
                placeholder="Código de sesión (Ej. LMSNC7)"
                className="flex-1 px-4 py-3 rounded-xl bg-[#0B0D11] border border-white/15 text-center font-mono-ui text-base tracking-widest text-white focus:outline-none focus:border-[#D4AF37]"
              />
              <button
                type="submit"
                className="min-h-[46px] px-6 rounded-xl bg-[#D4AF37] text-[#0B0D11] font-bold text-sm hover:bg-[#E5C158] transition-colors whitespace-nowrap"
              >
                Conectar
              </button>
            </div>
          </form>

          <div className="flex flex-wrap items-center justify-center gap-4 pt-1">
            {!isCastReceiverMode && (
              <button
                type="button"
                onClick={toggleFullscreen}
                className="text-xs text-slate-300 hover:text-white flex items-center gap-1.5"
              >
                {isFullscreen ? <Minimize className="w-3.5 h-3.5" /> : <Maximize className="w-3.5 h-3.5" />}
                <span>{isFullscreen ? 'Salir de pantalla completa' : 'Poner TV en pantalla completa'}</span>
              </button>
            )}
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
      </div>
    );
  }

  if (errorMsg && resolvedSlides.length === 0) {
    return (
      <div className="min-h-screen bg-black text-slate-200 flex items-center justify-center p-6">
        <div className="max-w-md text-center space-y-4">
          <p className="font-display text-2xl text-[#E5C158]">Sesión en espera</p>
          <p className="text-sm text-slate-400">{errorMsg}</p>
          {!isCastReceiverMode && (
            <button
              type="button"
              onClick={() => {
                setSessionId('');
                setErrorMsg(null);
              }}
              className="px-5 py-2.5 rounded-lg bg-white/10 hover:bg-white/20 text-sm font-medium"
            >
              Volver al código de TV
            </button>
          )}
        </div>
      </div>
    );
  }

  if (session?.status === 'ended') {
    return (
      <div className="min-h-screen bg-black text-slate-300 flex flex-col items-center justify-center p-6 text-center space-y-3">
        <p className="font-display text-3xl text-[#D4AF37]">Presentación finalizada</p>
        <p className="text-sm text-slate-500">La sesión {sessionId} ha concluido.</p>
        {!isCastReceiverMode && (
          <div className="flex items-center gap-3 mt-4">
            <button
              type="button"
              onClick={() => {
                setSessionId('');
                setSession(null);
                setResolvedSlides([]);
              }}
              className="px-5 py-2.5 rounded-lg bg-[#D4AF37] text-[#0B0D11] text-xs font-bold"
            >
              Esperar nueva proyección
            </button>
            {onExit && (
              <button
                type="button"
                onClick={onExit}
                className="px-5 py-2.5 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-medium text-white"
              >
                Volver al panel
              </button>
            )}
          </div>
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

      {!isCastReceiverMode && (
        <>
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
        </>
      )}
    </div>
  );
};
