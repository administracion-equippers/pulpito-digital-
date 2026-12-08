import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import {
  Airplay,
  Cable,
  Cast,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  Loader2,
  Monitor,
  Play,
  Power,
  Radar,
  RefreshCw,
  Smartphone,
  Tv,
  Unlink,
  Wifi,
} from 'lucide-react';
import { SlideCanvas } from '../components/SlideCanvas';
import { Presentation, ProjectionSession, Slide } from '../types';
import {
  DetectedHardwareScreen,
  PresentationConnectionLike,
  WifiTvDevice,
  detectConnectedExternalScreens,
  detectTvCapabilities,
  renderSlideToCanvas,
  sendCastMessage,
  startWifiPresentationCast,
  triggerAirPlayOrRemotePlayback,
  watchPresentationAvailability,
} from '../utils/tvCastBridge';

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

type CompatibilityChannel = 'wifi_tv' | 'cast' | 'airplay' | 'hdmi';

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
  const [copiedKey, setCopiedKey] = useState<'display' | 'tv' | 'remote' | null>(null);
  const [qrMode, setQrMode] = useState<'display' | 'remote'>('remote');
  const [activeChannel, setActiveChannel] = useState<CompatibilityChannel>('wifi_tv');

  // Multi-protocol TV Detection state
  const capabilities = useMemo(() => detectTvCapabilities(), []);
  const [scanning, setScanning] = useState(false);
  const [wifiTvs, setWifiTvs] = useState<WifiTvDevice[]>([]);
  const [tvCodeInput, setTvCodeInput] = useState('');
  const [pairingTvId, setPairingTvId] = useState<string | null>(null);
  const [castState, setCastState] = useState<{
    supported: boolean;
    available: boolean;
    blockedByIframe?: boolean;
  }>({ supported: capabilities.supportsPresentationApi, available: false });
  const [detectedScreens, setDetectedScreens] = useState<DetectedHardwareScreen[]>([]);
  const [screenIsExtended, setScreenIsExtended] = useState(capabilities.screenIsExtended);
  const [connectionNotice, setConnectionNotice] = useState<{
    tone: 'ok' | 'info' | 'warn';
    text: string;
  } | null>(null);

  // Live 16:9 Canvas-to-Video Bridge (activated ONLY when AirPlay / Remote Playback is clicked)
  const airplayCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const airplayVideoRef = useRef<HTMLVideoElement | null>(null);
  const airplayStreamActiveRef = useRef(false);
  const [airplayStreamActive, setAirplayStreamActive] = useState(false);

  // Strong reference to active Google Cast / Presentation API connection so Chrome never GC-closes it
  const castConnectionRef = useRef<PresentationConnectionLike | null>(null);
  const [castStatus, setCastStatus] = useState<'idle' | 'connecting' | 'connected'>('idle');

  const selectedPres =
    presentations.find((p) => p.id === selectedPresentationId) || presentations[0] || null;

  const isSessionActive = Boolean(activeSession && activeSession.status === 'active');

  const remoteUrl = activeSession
    ? `${window.location.origin}/predicador?session=${encodeURIComponent(activeSession.id)}${
        activeSessionPin ? `&pin=${encodeURIComponent(activeSessionPin)}` : ''
      }`
    : '';

  const displayUrl = activeSession
    ? `${window.location.origin}/display?session=${encodeURIComponent(activeSession.id)}`
    : `${window.location.origin}/tv`;

  const castDisplayUrl = activeSession
    ? `${window.location.origin}/display?session=${encodeURIComponent(activeSession.id)}&cast=1`
    : `${window.location.origin}/tv?cast=1`;

  const shortTvUrl = `${window.location.origin}/tv`;
  const currentSlide = activeSession?.slidesSummary?.[activeSession.currentSlideIndex];

  // 1. Poll Wi-Fi Smart TV Radar (/api/tv/devices)
  const fetchWifiTvs = useCallback(async (showSpinner = false) => {
    if (showSpinner) setScanning(true);
    try {
      const res = await fetch('/api/tv/devices');
      if (res.ok) {
        const data = (await res.json()) as { devices?: WifiTvDevice[] };
        setWifiTvs(Array.isArray(data.devices) ? data.devices : []);
      }
    } catch {
      // Ignore transient network errors during background radar poll
    } finally {
      if (showSpinner) {
        window.setTimeout(() => setScanning(false), 350);
      }
    }
  }, []);

  useEffect(() => {
    fetchWifiTvs(false);
    const timer = window.setInterval(() => fetchWifiTvs(false), 3500);
    return () => window.clearInterval(timer);
  }, [fetchWifiTvs]);

  // 2. Watch native Presentation API / Chromecast Wi-Fi receiver availability
  useEffect(() => {
    if (!castDisplayUrl) return;
    const stop = watchPresentationAvailability(castDisplayUrl, (state) => {
      setCastState(state);
    });
    return stop;
  }, [castDisplayUrl]);

  // 3. Push live slides over active Chromecast PresentationConnection + gentle keep-alive ping
  const pushSessionToCast = useCallback(
    (conn: PresentationConnectionLike | null) => {
      if (!conn || !activeSession) return;
      sendCastMessage(conn, {
        type: 'sync',
        sessionId: activeSession.id,
        presentationTitle: activeSession.presentationTitle,
        currentSlideIndex: activeSession.currentSlideIndex,
        isBlackScreen: activeSession.isBlackScreen,
        status: activeSession.status,
        slidesSummary: activeSession.slidesSummary,
      });
    },
    [activeSession]
  );

  useEffect(() => {
    if (castStatus !== 'connected' || !castConnectionRef.current) return;
    pushSessionToCast(castConnectionRef.current);
  }, [
    castStatus,
    pushSessionToCast,
    activeSession?.currentSlideIndex,
    activeSession?.isBlackScreen,
    activeSession?.status,
    activeSession?.slidesSummary,
  ]);

  useEffect(() => {
    if (castStatus !== 'connected') return;
    const timer = window.setInterval(() => {
      sendCastMessage(castConnectionRef.current, { type: 'ping' });
    }, 10000);
    return () => window.clearInterval(timer);
  }, [castStatus]);

  // 4. Update AirPlay canvas ONLY after user has explicitly activated AirPlay 2
  useEffect(() => {
    if (!airplayStreamActive) return;
    const canvas = airplayCanvasRef.current;
    if (!canvas) return;
    renderSlideToCanvas(canvas, currentSlide, Boolean(activeSession?.isBlackScreen));
  }, [
    airplayStreamActive,
    currentSlide,
    activeSession?.isBlackScreen,
    activeSession?.currentSlideIndex,
  ]);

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

  // Full multi-protocol scan (Wi-Fi TV Radar + External HDMI/Wireless Screens + Cast availability)
  const handleScanAllTvs = async () => {
    setScanning(true);
    setConnectionNotice(null);
    await fetchWifiTvs(false);
    const screenScan = await detectConnectedExternalScreens();
    setDetectedScreens(screenScan.screens);
    setScreenIsExtended(screenScan.isExtended);

    const externalDisplays = screenScan.screens.filter((s) => !s.isPrimary).length;
    setScanning(false);

    if (wifiTvs.length > 0 || externalDisplays > 0 || castState.available) {
      const parts: string[] = [];
      if (wifiTvs.length > 0) parts.push(`${wifiTvs.length} Smart TV(s) en Radar Wi-Fi`);
      if (castState.available) parts.push('Receptor Chromecast / Google TV disponible');
      if (externalDisplays > 0) parts.push(`${externalDisplays} pantalla(s) HDMI/inalámbrica(s)`);
      setConnectionNotice({
        tone: 'ok',
        text: `Detectado: ${parts.join(' · ')}.`,
      });
    } else {
      setConnectionNotice({
        tone: 'info',
        text: 'Escaneo completado. Para que cualquier Smart TV aparezca aquí por Wi-Fi, abre la dirección /tv en el navegador del televisor o usa Chromecast / AirPlay 2.',
      });
    }
  };

  const handlePairWifiTv = async (params: { tvId?: string; pairCode?: string }) => {
    if (!activeSession || activeSession.status !== 'active') {
      setConnectionNotice({
        tone: 'warn',
        text: 'Pulsa primero "INICIAR PROYECCIÓN" arriba para enviar tu presentación al televisor.',
      });
      return;
    }

    setPairingTvId(params.tvId || params.pairCode || 'code');
    setConnectionNotice(null);
    try {
      const res = await fetch('/api/tv/pair', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tvId: params.tvId,
          pairCode: params.pairCode,
          sessionId: activeSession.id,
          presentationTitle: activeSession.presentationTitle,
        }),
      });
      const data = (await res.json()) as { ok?: boolean; error?: string; tv?: WifiTvDevice };
      if (!res.ok || !data.ok) {
        setConnectionNotice({
          tone: 'warn',
          text: data.error || 'No se pudo vincular el televisor.',
        });
        return;
      }
      setTvCodeInput('');
      setConnectionNotice({
        tone: 'ok',
        text: `Conectado por Wi-Fi a ${data.tv?.name || 'Smart TV'} (${data.tv?.resolution || '16:9'}). La proyección ya está en pantalla.`,
      });
      await fetchWifiTvs(false);
    } catch {
      setConnectionNotice({
        tone: 'warn',
        text: 'Error de red al conectar con el televisor. Verifica tu conexión Wi-Fi.',
      });
    } finally {
      setPairingTvId(null);
    }
  };

  const handleUnpairWifiTv = async (tvId: string) => {
    setPairingTvId(tvId);
    try {
      await fetch('/api/tv/unpair', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tvId }),
      });
      setConnectionNotice({
        tone: 'info',
        text: 'Televisor desconectado de esta proyección.',
      });
      await fetchWifiTvs(false);
    } finally {
      setPairingTvId(null);
    }
  };

  const handleGoogleCast = async () => {
    setConnectionNotice(null);
    if (!isSessionActive || !activeSession) {
      setConnectionNotice({
        tone: 'warn',
        text: 'Pulsa primero "INICIAR PROYECCIÓN" para transmitir por Chromecast / Google TV.',
      });
      return;
    }

    setCastStatus('connecting');
    const result = await startWifiPresentationCast(castDisplayUrl);
    if (!result.ok || !result.connection) {
      setCastStatus('idle');
      setConnectionNotice({
        tone: result.blockedByIframe ? 'warn' : 'info',
        text: result.message,
      });
      return;
    }

    const conn = result.connection;
    castConnectionRef.current = conn;

    conn.onconnect = () => {
      setCastStatus('connected');
      pushSessionToCast(conn);
      setConnectionNotice({
        tone: 'ok',
        text: 'Chromecast conectado y sincronizado. Cambia de diapositiva normalmente sin cerrar la app.',
      });
    };

    conn.onclose = () => {
      if (castConnectionRef.current === conn) {
        castConnectionRef.current = null;
        setCastStatus('idle');
      }
    };

    conn.onterminate = () => {
      if (castConnectionRef.current === conn) {
        castConnectionRef.current = null;
        setCastStatus('idle');
        setConnectionNotice({
          tone: 'info',
          text: 'La conexión Chromecast finalizó. Si tu TV cerró la sesión automáticamente, usa el botón "Abrir pantalla para Transmitir pestaña" o Radar Smart TV (/tv).',
        });
      }
    };

    if (conn.state === 'connected') {
      setCastStatus('connected');
      pushSessionToCast(conn);
      setConnectionNotice({
        tone: 'ok',
        text: 'Chromecast conectado y sincronizado en vivo.',
      });
    } else {
      setConnectionNotice({
        tone: 'info',
        text: 'Vinculando con el televisor Chromecast...',
      });
    }
  };

  const handleDisconnectCast = () => {
    const conn = castConnectionRef.current;
    castConnectionRef.current = null;
    setCastStatus('idle');
    if (conn) {
      try {
        conn.terminate();
      } catch {
        // Ignore already terminated connection
      }
    }
    setConnectionNotice({
      tone: 'info',
      text: 'Chromecast desconectado.',
    });
  };

  const handleAirPlayStream = async () => {
    setConnectionNotice(null);
    if (!isSessionActive) {
      setConnectionNotice({
        tone: 'warn',
        text: 'Pulsa primero "INICIAR PROYECCIÓN" para transmitir por AirPlay 2.',
      });
      return;
    }

    const canvas = airplayCanvasRef.current;
    const video = airplayVideoRef.current;
    if (canvas && video) {
      await renderSlideToCanvas(canvas, currentSlide, Boolean(activeSession?.isBlackScreen));
      if (!airplayStreamActiveRef.current && capabilities.supportsCanvasStream) {
        try {
          const capturable = canvas as HTMLCanvasElement & {
            captureStream?: (fps?: number) => MediaStream;
          };
          const stream = capturable.captureStream?.(15);
          if (stream) {
            video.srcObject = stream;
            airplayStreamActiveRef.current = true;
            setAirplayStreamActive(true);
          }
        } catch {
          // Ignore if blocked
        }
      }
    }
    const result = await triggerAirPlayOrRemotePlayback(airplayVideoRef.current);
    setConnectionNotice({
      tone: result.ok ? 'ok' : 'info',
      text: result.message,
    });
  };

  const handleDetectHdmiScreens = async () => {
    const result = await detectConnectedExternalScreens();
    setDetectedScreens(result.screens);
    setScreenIsExtended(result.isExtended);
    setConnectionNotice({
      tone: result.isExtended ? 'ok' : 'info',
      text: result.message,
    });
  };

  const copyLink = (kind: 'display' | 'tv' | 'remote', url: string) => {
    if (!url) return;
    navigator.clipboard.writeText(url).catch(() => undefined);
    setCopiedKey(kind);
    window.setTimeout(() => setCopiedKey(null), 2000);
  };

  const osMirrorHint = useMemo(() => {
    switch (capabilities.platform) {
      case 'windows':
        return 'Windows Wi-Fi (Miracast): presiona Win + K para enviar tu pantalla al TV Samsung, LG o Roku sin cables.';
      case 'macos':
        return 'Mac Wi-Fi (AirPlay): abre Centro de Control → Duplicar pantalla y selecciona tu Apple TV o Smart TV AirPlay 2.';
      case 'ios':
        return 'iPhone / iPad (AirPlay): desliza el Centro de Control → Duplicar pantalla o usa el botón AirPlay 2 arriba.';
      case 'android':
        return 'Android Wi-Fi: abre Ajustes rápidos → Smart View / Emitir / Transmitir y elige tu Smart TV.';
      default:
        return 'Conecta tu televisor por HDMI o abre /tv en el navegador del Smart TV para proyección Wi-Fi directa.';
    }
  }, [capabilities.platform]);

  const connectedTvCount = wifiTvs.filter(
    (d) => d.status === 'connected' && activeSession && d.sessionId === activeSession.id
  ).length;

  const activeQrUrl = qrMode === 'display' ? displayUrl : remoteUrl;

  return (
    <div className="space-y-6">
      {/* Off-screen live 16:9 video transmitter (disabled for Cast unless user starts AirPlay 2) */}
      <canvas ref={airplayCanvasRef} width={1280} height={720} className="hidden" />
      <video
        ref={airplayVideoRef}
        playsInline
        muted
        disableRemotePlayback={!airplayStreamActive}
        className="w-px h-px opacity-0 pointer-events-none fixed -left-10 -top-10"
        {...({ 'x-webkit-airplay': 'allow' } as Record<string, string>)}
      />

      <div>
        <h1 className="font-display text-3xl font-semibold text-white">
          Proyección en Televisor y Conexión Wi-Fi
        </h1>
        <p className="text-sm text-slate-400 mt-0.5">
          Detecta tu televisor por Wi-Fi (Smart TV, Chromecast, AirPlay 2, Miracast) o cable HDMI y controla todo desde tu teléfono sin mostrar notas privadas.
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
            <span>
              {starting
                ? 'Iniciando...'
                : isSessionActive
                ? 'REINICIAR PROYECCIÓN'
                : 'INICIAR PROYECCIÓN'}
            </span>
          </button>
        </div>
      </div>

      {selectedPres && slides.length === 0 && (
        <div className="bg-amber-500/10 border border-amber-500/30 rounded-xl p-4 text-xs text-amber-200">
          Esta presentación aún no tiene diapositivas. Agrega al menos una en el Editor de Presentaciones antes de iniciar la proyección.
        </div>
      )}

      {/* Main Two-Column Console (TV Detection & Connection Hub on Left + Live Monitor on Right) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* LEFT COLUMN: Universal TV Detector, Wi-Fi Compatibility & QR Hub */}
        <div className="lg:col-span-5 space-y-4">
          {/* 1. TV Detector & Multi-Protocol Wi-Fi Compatibility Card */}
          <div className="bg-[#12161E] border border-[#D4AF37]/40 rounded-2xl p-5 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-[11px] font-mono-ui uppercase tracking-wider text-[#E5C158] flex items-center gap-1.5">
                  <Wifi className="w-3.5 h-3.5" />
                  <span>Detección de TV · Compatibilidad Total</span>
                </p>
                <h2 className="font-display text-2xl font-semibold text-white mt-0.5">
                  Detectar y Conectar TV
                </h2>
              </div>
              <button
                type="button"
                onClick={handleScanAllTvs}
                disabled={scanning}
                className="min-h-[38px] px-3.5 rounded-xl bg-[#D4AF37] hover:bg-[#E5C158] text-[#0B0D11] text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 disabled:opacity-60"
              >
                {scanning ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Radar className="w-3.5 h-3.5" />
                )}
                <span>{scanning ? 'Buscando...' : 'Buscar TVs'}</span>
              </button>
            </div>

            {/* Compatibility Protocol Tabs */}
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-2 gap-1.5">
              {[
                {
                  id: 'wifi_tv' as CompatibilityChannel,
                  label: 'Smart TV Wi-Fi',
                  sub: 'Samsung · LG · Fire · Roku',
                  icon: Tv,
                  count: wifiTvs.length,
                },
                {
                  id: 'cast' as CompatibilityChannel,
                  label: 'Chromecast / Cast',
                  sub: 'Google TV · Android TV',
                  icon: Cast,
                  count: castState.available ? 1 : 0,
                },
                {
                  id: 'airplay' as CompatibilityChannel,
                  label: 'AirPlay 2',
                  sub: 'Apple TV · Samsung · LG',
                  icon: Airplay,
                  count: capabilities.supportsAirPlay ? 1 : 0,
                },
                {
                  id: 'hdmi' as CompatibilityChannel,
                  label: 'HDMI / Miracast',
                  sub: '2ª Pantalla · Win+K',
                  icon: Cable,
                  count: screenIsExtended ? 1 : 0,
                },
              ].map((tab) => {
                const Icon = tab.icon;
                const active = activeChannel === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveChannel(tab.id)}
                    className={`p-2.5 rounded-xl border text-left transition-colors ${
                      active
                        ? 'bg-[#D4AF37]/15 border-[#D4AF37] text-white'
                        : 'bg-[#0B0D11] border-white/10 text-slate-300 hover:border-white/25'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-[#E5C158]' : 'text-slate-400'}`} />
                      {tab.count > 0 && (
                        <span className="text-[10px] font-mono-ui text-emerald-300 font-semibold">
                          {tab.id === 'wifi_tv' ? `${tab.count} TV` : 'Listo'}
                        </span>
                      )}
                    </div>
                    <p className="text-xs font-semibold mt-1.5 truncate">{tab.label}</p>
                    <p className="text-[10px] text-slate-400 truncate">{tab.sub}</p>
                  </button>
                );
              })}
            </div>

            {/* CHANNEL 1: Universal Smart TV Wi-Fi Radar + 4-Digit Pairing */}
            {activeChannel === 'wifi_tv' && (
              <div className="space-y-3 pt-1">
                {/* Detected Smart TVs List */}
                <div className="rounded-xl bg-[#0B0D11] border border-white/10 p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-white flex items-center gap-1.5">
                      <Wifi className="w-3.5 h-3.5 text-emerald-400" />
                      <span>
                        Televisores detectados ({wifiTvs.length})
                        {connectedTvCount > 0 ? ` · ${connectedTvCount} conectado` : ''}
                      </span>
                    </span>
                    <button
                      type="button"
                      onClick={() => fetchWifiTvs(true)}
                      className="text-[11px] text-slate-400 hover:text-[#E5C158] flex items-center gap-1"
                    >
                      <RefreshCw className={`w-3 h-3 ${scanning ? 'animate-spin' : ''}`} />
                      <span>Actualizar</span>
                    </button>
                  </div>

                  {wifiTvs.length === 0 ? (
                    <div className="py-2 space-y-2 text-xs text-slate-400">
                      <p className="leading-relaxed">
                        Aún no hay televisores abiertos en modo receptor. Para conectar <strong className="text-white">cualquier Smart TV por Wi-Fi</strong> (Samsung, LG, Sony, Hisense, Fire TV, Roku, Android TV):
                      </p>
                      <ol className="list-decimal list-inside space-y-1 text-[11px] text-slate-300">
                        <li>Abre el navegador del televisor e ingresa la dirección corta:</li>
                      </ol>
                      <div className="flex items-center gap-2 bg-[#12161E] border border-white/10 rounded-lg px-3 py-2">
                        <code className="text-[11px] font-mono-ui text-[#E5C158] truncate flex-1">
                          {shortTvUrl}
                        </code>
                        <button
                          type="button"
                          onClick={() => copyLink('tv', shortTvUrl)}
                          className="text-[11px] font-semibold text-white hover:text-[#E5C158] flex items-center gap-1 shrink-0"
                        >
                          {copiedKey === 'tv' ? (
                            <Check className="w-3.5 h-3.5 text-emerald-400" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                          <span>{copiedKey === 'tv' ? 'Copiado' : 'Copiar'}</span>
                        </button>
                      </div>
                      <p className="text-[11px] text-slate-400">
                        Al abrir <strong className="text-white">/tv</strong>, el televisor aparecerá automáticamente en esta lista para conectarlo con un clic.
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {wifiTvs.map((tv) => {
                        const isConnectedHere =
                          tv.status === 'connected' &&
                          Boolean(activeSession && tv.sessionId === activeSession.id);
                        return (
                          <div
                            key={tv.tvId}
                            className={`p-3 rounded-xl border flex items-center justify-between gap-2.5 ${
                              isConnectedHere
                                ? 'bg-emerald-500/10 border-emerald-500/35'
                                : 'bg-[#12161E] border-white/10'
                            }`}
                          >
                            <div className="min-w-0">
                              <p className="text-xs font-semibold text-white truncate flex items-center gap-1.5">
                                <Tv className="w-3.5 h-3.5 text-[#D4AF37] shrink-0" />
                                <span className="truncate">{tv.name}</span>
                              </p>
                              <p className="text-[11px] font-mono-ui text-slate-400 mt-0.5 truncate">
                                Código {tv.pairCode} · {tv.resolution} ·{' '}
                                {isConnectedHere ? 'Proyectando ahora' : tv.sameNetwork ? 'Mismo Wi-Fi' : 'En línea'}
                              </p>
                            </div>

                            {isConnectedHere ? (
                              <button
                                type="button"
                                disabled={pairingTvId === tv.tvId}
                                onClick={() => handleUnpairWifiTv(tv.tvId)}
                                className="min-h-[34px] px-3 rounded-lg bg-white/10 hover:bg-red-500/20 border border-white/15 text-[11px] font-semibold text-white flex items-center gap-1 shrink-0 whitespace-nowrap"
                              >
                                <Unlink className="w-3 h-3" />
                                <span>Desconectar</span>
                              </button>
                            ) : (
                              <button
                                type="button"
                                disabled={pairingTvId === tv.tvId}
                                onClick={() => handlePairWifiTv({ tvId: tv.tvId })}
                                className="min-h-[34px] px-3.5 rounded-lg bg-[#D4AF37] hover:bg-[#E5C158] text-[#0B0D11] text-xs font-bold flex items-center gap-1 shrink-0 whitespace-nowrap"
                              >
                                {pairingTvId === tv.tvId ? (
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                ) : (
                                  <Wifi className="w-3.5 h-3.5" />
                                )}
                                <span>Conectar TV</span>
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Quick 4-digit TV Code Pair Form */}
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (tvCodeInput.trim()) {
                      handlePairWifiTv({ pairCode: tvCodeInput.trim() });
                    }
                  }}
                  className="flex items-center gap-2"
                >
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    value={tvCodeInput}
                    onChange={(e) => setTvCodeInput(e.target.value.replace(/\D/g, ''))}
                    placeholder="Código de 4 dígitos en el TV (Ej. 4821)"
                    className="flex-1 min-h-[42px] px-3.5 rounded-xl bg-[#0B0D11] border border-white/15 text-xs font-mono-ui tracking-wider text-white placeholder:font-sans placeholder:tracking-normal placeholder:text-slate-500 focus:outline-none focus:border-[#D4AF37]"
                  />
                  <button
                    type="submit"
                    disabled={!tvCodeInput.trim() || Boolean(pairingTvId)}
                    className="min-h-[42px] px-4 rounded-xl bg-white/10 hover:bg-[#D4AF37] hover:text-[#0B0D11] border border-white/15 text-xs font-semibold text-white disabled:opacity-40 whitespace-nowrap shrink-0 transition-colors"
                  >
                    Vincular TV
                  </button>
                </form>
              </div>
            )}

            {/* CHANNEL 2: Chromecast / Google TV / Android TV / Presentation API */}
            {activeChannel === 'cast' && (
              <div className="rounded-xl bg-[#0B0D11] border border-white/10 p-4 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-xs font-semibold text-white">
                      Chromecast, Google TV y Android TV
                    </p>
                    <p className="text-[11px] text-slate-400 mt-0.5 leading-relaxed">
                      Mantiene una conexión directa y estable con tu televisor Chromecast enviando únicamente la pantalla limpia 16:9.
                    </p>
                  </div>
                  <Cast className="w-5 h-5 text-[#D4AF37] shrink-0" />
                </div>

                <div
                  className={`text-[11px] font-mono-ui px-3 py-2 rounded-lg border ${
                    castStatus === 'connected'
                      ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-200'
                      : 'bg-[#12161E] border-white/10 text-slate-300'
                  }`}
                >
                  {castStatus === 'connected'
                    ? 'Estado: Conectado y transmitiendo al televisor Chromecast.'
                    : castStatus === 'connecting'
                    ? 'Estado: Estableciendo enlace estable con el televisor...'
                    : castState.available
                    ? 'Estado: Receptor Chromecast / Google TV detectado en tu red Wi-Fi.'
                    : castState.blockedByIframe || capabilities.inIframe
                    ? 'Estado: Estás en vista embebida. Abre en pestaña directa para activar el buscador nativo de Chromecast.'
                    : castState.supported
                    ? 'Estado: API Google Cast lista. Pulsa el botón abajo para seleccionar tu televisor.'
                    : 'Estado: Este navegador no incluye Google Cast (usa Chrome/Edge o Smart TV Wi-Fi /tv).'}
                </div>

                <div className="flex flex-col gap-2">
                  {castStatus === 'connected' ? (
                    <button
                      type="button"
                      onClick={handleDisconnectCast}
                      className="w-full min-h-[42px] px-4 rounded-xl bg-red-500/15 hover:bg-red-500/25 border border-red-500/35 text-red-200 text-xs font-bold flex items-center justify-center gap-2"
                    >
                      <Unlink className="w-4 h-4" />
                      <span>Desconectar Chromecast</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={castStatus === 'connecting'}
                      onClick={handleGoogleCast}
                      className="w-full min-h-[42px] px-4 rounded-xl bg-[#D4AF37] hover:bg-[#E5C158] text-[#0B0D11] text-xs font-bold flex items-center justify-center gap-2 disabled:opacity-60"
                    >
                      {castStatus === 'connecting' ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <Cast className="w-4 h-4" />
                      )}
                      <span>
                        {castStatus === 'connecting'
                          ? 'Conectando al televisor...'
                          : 'Buscar y transmitir a Chromecast / Google TV'}
                      </span>
                    </button>
                  )}

                  {isSessionActive && (
                    <a
                      href={castDisplayUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="w-full min-h-[38px] px-4 rounded-xl bg-white/8 hover:bg-white/15 border border-white/10 text-xs font-medium text-white flex items-center justify-center gap-1.5"
                    >
                      <ExternalLink className="w-3.5 h-3.5 text-[#D4AF37]" />
                      <span>Abrir pantalla limpia para Transmitir pestaña (Modo seguro)</span>
                    </a>
                  )}

                  {capabilities.inIframe && (
                    <a
                      href={window.location.href}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="w-full min-h-[38px] px-4 rounded-xl bg-white/8 hover:bg-white/15 border border-white/10 text-xs font-medium text-white flex items-center justify-center gap-1.5"
                    >
                      <ExternalLink className="w-3.5 h-3.5 text-[#D4AF37]" />
                      <span>Abrir Púlpito Digital en pestaña propia</span>
                    </a>
                  )}
                </div>
              </div>
            )}

            {/* CHANNEL 3: AirPlay 2 / Apple TV / Remote Playback Live Video Stream */}
            {activeChannel === 'airplay' && (
              <div className="rounded-xl bg-[#0B0D11] border border-white/10 p-4 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-xs font-semibold text-white">
                      AirPlay 2 (Apple TV, Samsung, LG, Sony, Roku)
                    </p>
                    <p className="text-[11px] text-slate-400 mt-0.5 leading-relaxed">
                      Genera una señal de video 16:9 en vivo con tu diapositiva actual para enviarla por Wi-Fi a televisores compatibles con AirPlay 2 o Remote Playback.
                    </p>
                  </div>
                  <Airplay className="w-5 h-5 text-[#D4AF37] shrink-0" />
                </div>

                <div className="text-[11px] font-mono-ui px-3 py-2 rounded-lg bg-[#12161E] border border-white/10 text-slate-300">
                  {capabilities.supportsAirPlay
                    ? 'Estado: AirPlay nativo disponible en este dispositivo Apple.'
                    : capabilities.supportsRemotePlayback
                    ? 'Estado: Remote Playback Wi-Fi disponible en este navegador.'
                    : 'Estado: AirPlay directo requiere Safari (iPhone, iPad o Mac). También puedes usar Smart TV Wi-Fi (/tv).'}
                </div>

                <button
                  type="button"
                  onClick={handleAirPlayStream}
                  className="w-full min-h-[42px] px-4 rounded-xl bg-[#D4AF37] hover:bg-[#E5C158] text-[#0B0D11] text-xs font-bold flex items-center justify-center gap-2"
                >
                  <Airplay className="w-4 h-4" />
                  <span>Abrir selector AirPlay 2 / TV Wi-Fi</span>
                </button>
              </div>
            )}

            {/* CHANNEL 4: HDMI / USB-C / Extended Display / System Miracast */}
            {activeChannel === 'hdmi' && (
              <div className="rounded-xl bg-[#0B0D11] border border-white/10 p-4 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-xs font-semibold text-white">
                      Cable HDMI, USB-C o Pantalla Inalámbrica del Sistema
                    </p>
                    <p className="text-[11px] text-slate-400 mt-0.5 leading-relaxed">
                      {osMirrorHint}
                    </p>
                  </div>
                  <Cable className="w-5 h-5 text-[#D4AF37] shrink-0" />
                </div>

                {detectedScreens.length > 0 && (
                  <div className="space-y-1.5">
                    {detectedScreens.map((scr) => (
                      <div
                        key={scr.id}
                        className="px-3 py-2 rounded-lg bg-[#12161E] border border-white/10 flex items-center justify-between text-xs"
                      >
                        <span className="text-white font-medium flex items-center gap-1.5">
                          <Monitor className="w-3.5 h-3.5 text-[#D4AF37]" />
                          <span>{scr.label}</span>
                        </span>
                        <span className="font-mono-ui text-[11px] text-slate-400">
                          {scr.width}×{scr.height} {scr.isPrimary ? '· Principal' : '· Externa'}
                        </span>
                      </div>
                    ))}
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={handleDetectHdmiScreens}
                    className="min-h-[40px] px-3 rounded-xl bg-white/10 hover:bg-white/15 border border-white/10 text-xs font-semibold text-white flex items-center justify-center gap-1.5"
                  >
                    <Monitor className="w-3.5 h-3.5 text-[#D4AF37]" />
                    <span>Detectar pantallas</span>
                  </button>
                  {isSessionActive && activeSession && (
                    <button
                      type="button"
                      onClick={() => onOpenDisplayWindow(activeSession.id)}
                      className="min-h-[40px] px-3 rounded-xl bg-[#D4AF37] hover:bg-[#E5C158] text-[#0B0D11] text-xs font-bold flex items-center justify-center gap-1.5"
                    >
                      <Monitor className="w-3.5 h-3.5" />
                      <span>Proyectar aquí</span>
                    </button>
                  )}
                </div>
              </div>
            )}

            {connectionNotice && (
              <p
                className={`text-xs rounded-xl p-3 border leading-relaxed ${
                  connectionNotice.tone === 'ok'
                    ? 'bg-emerald-500/10 border-emerald-500/35 text-emerald-200'
                    : connectionNotice.tone === 'warn'
                    ? 'bg-amber-500/10 border-amber-500/35 text-amber-200'
                    : 'bg-[#0B0D11] border-white/10 text-slate-300'
                }`}
              >
                {connectionNotice.text}
              </p>
            )}
          </div>

          {/* 2. Interactive QR Code & Direct Links (TV vs Predicador) */}
          {isSessionActive && activeSession && (
            <div className="bg-[#12161E] border border-white/10 rounded-2xl p-5 space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-[11px] font-mono-ui uppercase tracking-wider text-[#E5C158]">
                    Código QR y Enlaces Directos
                  </p>
                  <h3 className="font-display text-xl font-semibold text-white mt-0.5">
                    Conectar Teléfono / Televisor
                  </h3>
                </div>
                <Smartphone className="w-5 h-5 text-[#D4AF37]" />
              </div>

              {/* Real interactive selector tabs that switch the QR code */}
              <div className="grid grid-cols-2 gap-2 text-[11px]">
                <button
                  type="button"
                  onClick={() => setQrMode('display')}
                  className={`p-2.5 rounded-xl border text-left transition-colors ${
                    qrMode === 'display'
                      ? 'bg-[#D4AF37]/15 border-[#D4AF37] text-white'
                      : 'bg-[#0B0D11] border-white/10 text-slate-300 hover:border-white/25'
                  }`}
                >
                  <p className={`font-semibold ${qrMode === 'display' ? 'text-[#E5C158]' : 'text-white'}`}>
                    Pantalla Pública (/display)
                  </p>
                  <p className="text-slate-400 mt-0.5">QR para TV o proyector. Solo diapositiva 16:9 limpia.</p>
                </button>
                <button
                  type="button"
                  onClick={() => setQrMode('remote')}
                  className={`p-2.5 rounded-xl border text-left transition-colors ${
                    qrMode === 'remote'
                      ? 'bg-[#D4AF37]/15 border-[#D4AF37] text-white'
                      : 'bg-[#0B0D11] border-white/10 text-slate-300 hover:border-white/25'
                  }`}
                >
                  <p className={`font-semibold ${qrMode === 'remote' ? 'text-[#E5C158]' : 'text-white'}`}>
                    Predicador (/predicador)
                  </p>
                  <p className="text-slate-400 mt-0.5">QR para tu teléfono. Notas privadas y control remoto.</p>
                </button>
              </div>

              <div className="flex flex-col items-center bg-white p-4 rounded-2xl space-y-2">
                <QRCodeSVG value={activeQrUrl} size={184} level="M" />
                <p className="text-[11px] font-semibold text-slate-800">
                  {qrMode === 'display'
                    ? 'Escanea para abrir Pantalla Pública (TV)'
                    : 'Escanea con tu teléfono (Modo Predicador)'}
                </p>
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

              <div className="space-y-2">
                <a
                  href={displayUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full min-h-[42px] rounded-xl bg-[#D4AF37] hover:bg-[#E5C158] text-[#0B0D11] text-xs font-bold flex items-center justify-center gap-2"
                >
                  <Monitor className="w-4 h-4" />
                  <span>Abrir Pantalla Pública (/display)</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => copyLink('display', displayUrl)}
                    className="min-h-[38px] px-3 rounded-xl bg-white/8 hover:bg-white/15 border border-white/10 text-xs font-medium text-white flex items-center justify-center gap-1.5"
                  >
                    {copiedKey === 'display' ? (
                      <Check className="w-3.5 h-3.5 text-emerald-400" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    <span>{copiedKey === 'display' ? 'Copiado' : 'Copiar link TV'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenRemoteView(activeSession.id, activeSessionPin)}
                    className="min-h-[38px] px-3 rounded-xl bg-white/8 hover:bg-white/15 border border-white/10 text-xs font-medium text-white flex items-center justify-center gap-1.5"
                  >
                    <Smartphone className="w-3.5 h-3.5 text-[#D4AF37]" />
                    <span>Abrir Predicador</span>
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* RIGHT COLUMN: Live Monitor & Quick Slide Controls */}
        <div className="lg:col-span-7 bg-[#12161E] border border-white/10 rounded-2xl p-5 space-y-4">
          {isSessionActive && activeSession ? (
            <>
              <div className="flex items-center justify-between gap-2">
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
            </>
          ) : (
            <div className="py-12 text-center space-y-4">
              <Monitor className="w-10 h-10 text-[#D4AF37] mx-auto" />
              <div className="space-y-1">
                <p className="font-display text-2xl font-semibold text-white">
                  Listo para proyectar en tu televisor
                </p>
                <p className="text-xs text-slate-400 max-w-md mx-auto leading-relaxed">
                  Pulsa <strong className="text-[#E5C158]">INICIAR PROYECCIÓN</strong> para activar la sesión en vivo y conectar tu televisor por Smart TV Wi-Fi, Chromecast, AirPlay 2 o cable HDMI.
                </p>
              </div>
              <button
                type="button"
                onClick={handleStart}
                disabled={!selectedPres || starting || slides.length === 0}
                className="min-h-[44px] px-6 rounded-xl bg-[#D4AF37] hover:bg-[#E5C158] text-[#0B0D11] text-sm font-bold inline-flex items-center gap-2 disabled:opacity-40"
              >
                <Play className="w-4 h-4" />
                <span>{starting ? 'Iniciando...' : 'INICIAR PROYECCIÓN AHORA'}</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
