import { SlideSummary } from '../types';

export interface WifiTvDevice {
  tvId: string;
  pairCode: string;
  name: string;
  brand: string;
  resolution: string;
  sessionId: string | null;
  presentationTitle: string;
  status: 'waiting' | 'connected';
  sameNetwork: boolean;
  lastSeenMsAgo: number;
}

export interface DetectedHardwareScreen {
  id: string;
  label: string;
  width: number;
  height: number;
  isPrimary: boolean;
  isInternal: boolean;
}

export interface TvCapabilities {
  platform: 'ios' | 'macos' | 'android' | 'windows' | 'chromeos' | 'other';
  inIframe: boolean;
  supportsPresentationApi: boolean;
  supportsAirPlay: boolean;
  supportsRemotePlayback: boolean;
  supportsMultiScreenApi: boolean;
  screenIsExtended: boolean;
  supportsCanvasStream: boolean;
}

export interface PresentationAvailabilityLike {
  value: boolean;
  onchange: (() => void) | null;
}

export interface PresentationConnectionLike {
  id: string;
  state: 'connecting' | 'connected' | 'closed' | 'terminated';
  send: (data: string) => void;
  terminate: () => void;
  close: () => void;
  onconnect: (() => void) | null;
  onclose: (() => void) | null;
  onterminate: (() => void) | null;
  onmessage?: ((ev: MessageEvent) => void) | null;
}

export function sendCastMessage(
  connection: PresentationConnectionLike | null | undefined,
  payload: Record<string, unknown>
): boolean {
  if (!connection || connection.state !== 'connected') return false;
  try {
    connection.send(JSON.stringify(payload));
    return true;
  } catch {
    return false;
  }
}

interface PresentationRequestLike {
  start: () => Promise<PresentationConnectionLike>;
  getAvailability: () => Promise<PresentationAvailabilityLike>;
}

type PresentationRequestCtor = new (urls: string[]) => PresentationRequestLike;

export function detectTvCapabilities(): TvCapabilities {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return {
      platform: 'other',
      inIframe: false,
      supportsPresentationApi: false,
      supportsAirPlay: false,
      supportsRemotePlayback: false,
      supportsMultiScreenApi: false,
      screenIsExtended: false,
      supportsCanvasStream: false,
    };
  }

  const ua = navigator.userAgent.toLowerCase();
  let platform: TvCapabilities['platform'] = 'other';
  if (/iphone|ipad|ipod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)) {
    platform = 'ios';
  } else if (ua.includes('android')) {
    platform = 'android';
  } else if (ua.includes('cros')) {
    platform = 'chromeos';
  } else if (ua.includes('mac os') || ua.includes('macintosh')) {
    platform = 'macos';
  } else if (ua.includes('windows')) {
    platform = 'windows';
  }

  let inIframe = false;
  try {
    inIframe = window.self !== window.top;
  } catch {
    inIframe = true;
  }

  const win = window as unknown as {
    PresentationRequest?: PresentationRequestCtor;
    WebKitPlaybackTargetAvailabilityEvent?: unknown;
    getScreenDetails?: () => Promise<unknown>;
  };

  const testVideo = document.createElement('video') as HTMLVideoElement & {
    webkitShowPlaybackTargetPicker?: () => void;
    remote?: { prompt?: () => Promise<void> };
  };
  const testCanvas = document.createElement('canvas') as HTMLCanvasElement & {
    captureStream?: (fps?: number) => MediaStream;
  };
  const scr = window.screen as Screen & { isExtended?: boolean };

  return {
    platform,
    inIframe,
    supportsPresentationApi: Boolean(win.PresentationRequest),
    supportsAirPlay:
      typeof testVideo.webkitShowPlaybackTargetPicker === 'function' ||
      typeof win.WebKitPlaybackTargetAvailabilityEvent !== 'undefined',
    supportsRemotePlayback: Boolean(testVideo.remote && typeof testVideo.remote.prompt === 'function'),
    supportsMultiScreenApi: typeof win.getScreenDetails === 'function',
    screenIsExtended: Boolean(scr?.isExtended),
    supportsCanvasStream: typeof testCanvas.captureStream === 'function',
  };
}

export function watchPresentationAvailability(
  displayUrl: string,
  onChange: (state: { supported: boolean; available: boolean; blockedByIframe?: boolean }) => void
): () => void {
  if (typeof window === 'undefined' || !displayUrl) {
    onChange({ supported: false, available: false });
    return () => undefined;
  }

  const PresentationCtor = (
    window as unknown as { PresentationRequest?: PresentationRequestCtor }
  ).PresentationRequest;

  if (!PresentationCtor) {
    onChange({ supported: false, available: false });
    return () => undefined;
  }

  let disposed = false;
  let availabilityRef: PresentationAvailabilityLike | null = null;

  try {
    const req = new PresentationCtor([displayUrl]);
    req
      .getAvailability()
      .then((availability) => {
        if (disposed) return;
        availabilityRef = availability;
        onChange({ supported: true, available: Boolean(availability.value) });
        availability.onchange = () => {
          if (!disposed) {
            onChange({ supported: true, available: Boolean(availability.value) });
          }
        };
      })
      .catch((err) => {
        if (disposed) return;
        const msg = err instanceof Error ? err.message.toLowerCase() : '';
        const blocked = msg.includes('sandbox') || msg.includes('security') || msg.includes('permission');
        onChange({ supported: true, available: false, blockedByIframe: blocked });
      });
  } catch {
    onChange({ supported: true, available: false });
  }

  return () => {
    disposed = true;
    if (availabilityRef) {
      availabilityRef.onchange = null;
    }
  };
}

export async function startWifiPresentationCast(displayUrl: string): Promise<{
  ok: boolean;
  connection?: PresentationConnectionLike;
  blockedByIframe?: boolean;
  message: string;
}> {
  const PresentationCtor = (
    window as unknown as { PresentationRequest?: PresentationRequestCtor }
  ).PresentationRequest;

  if (!PresentationCtor) {
    return {
      ok: false,
      message:
        'Este navegador no incluye Google Cast / Presentation API. Usa Chrome o Edge en computador/Android, o conecta con AirPlay 2 o Radar Smart TV Wi-Fi.',
    };
  }

  try {
    const req = new PresentationCtor([displayUrl]);
    const connection = await req.start();
    return {
      ok: true,
      connection,
      message: 'Televisor conectado por Wi-Fi (Google Cast / Presentation API).',
    };
  } catch (err) {
    const name = err instanceof DOMException ? err.name : '';
    const rawMsg = err instanceof Error ? err.message : '';
    if (name === 'AbortError') {
      return {
        ok: false,
        message: 'Selección de televisor cancelada.',
      };
    }
    if (name === 'SecurityError' || rawMsg.toLowerCase().includes('sandbox')) {
      return {
        ok: false,
        blockedByIframe: true,
        message:
          'La vista previa embebida restringe el buscador nativo de Chromecast. Abre Púlpito Digital en una pestaña directa o usa el Radar Smart TV Wi-Fi (/tv).',
      };
    }
    if (name === 'NotFoundError') {
      return {
        ok: false,
        message:
          'No aparecieron televisores Chromecast/Google TV en esta red Wi-Fi. Si tu TV es Samsung, LG, Fire TV o Roku, usa AirPlay 2 o el Radar Smart TV Wi-Fi (/tv).',
      };
    }
    return {
      ok: false,
      message:
        'No se pudo iniciar la transmisión Wi-Fi Cast. Verifica que el televisor y este dispositivo estén en la misma red Wi-Fi o usa el Radar Smart TV (/tv).',
    };
  }
}

export async function detectConnectedExternalScreens(): Promise<{
  screens: DetectedHardwareScreen[];
  isExtended: boolean;
  message: string;
}> {
  const scr = window.screen as Screen & { isExtended?: boolean };
  const isExtended = Boolean(scr?.isExtended);
  const win = window as unknown as {
    getScreenDetails?: () => Promise<{
      screens?: Array<{
        label?: string;
        width?: number;
        height?: number;
        isPrimary?: boolean;
        isInternal?: boolean;
      }>;
    }>;
  };

  if (typeof win.getScreenDetails === 'function') {
    try {
      const details = await win.getScreenDetails();
      const list: DetectedHardwareScreen[] = (details.screens || []).map((s, idx) => ({
        id: `scr_${idx}`,
        label: s.label?.trim() || (s.isPrimary ? 'Pantalla principal' : `Televisor / Monitor ${idx + 1}`),
        width: Number(s.width || window.screen.width),
        height: Number(s.height || window.screen.height),
        isPrimary: Boolean(s.isPrimary),
        isInternal: Boolean(s.isInternal),
      }));
      const externalCount = list.filter((s) => !s.isPrimary).length;
      return {
        screens: list,
        isExtended: list.length > 1 || isExtended,
        message:
          externalCount > 0
            ? `${externalCount} pantalla(s) externa(s) o TV detectada(s) por HDMI / Pantalla inalámbrica.`
            : 'Solo se detectó la pantalla principal. Conecta un cable HDMI o usa Pantalla inalámbrica (Win+K / AirPlay).',
      };
    } catch {
      // Permission declined or iframe blocked; fall back to screen.isExtended
    }
  }

  const fallbackScreens: DetectedHardwareScreen[] = [
    {
      id: 'scr_primary',
      label: 'Pantalla principal',
      width: window.screen.width,
      height: window.screen.height,
      isPrimary: true,
      isInternal: true,
    },
  ];
  if (isExtended) {
    fallbackScreens.push({
      id: 'scr_external',
      label: 'Segunda pantalla / Televisor HDMI o Wi-Fi',
      width: 1920,
      height: 1080,
      isPrimary: false,
      isInternal: false,
    });
  }

  return {
    screens: fallbackScreens,
    isExtended,
    message: isExtended
      ? 'Segunda pantalla detectada. Abre "Pantalla Pública (/display)" y muévela al televisor en pantalla completa.'
      : 'No se detectó una segunda pantalla HDMI extendida todavía.',
  };
}

export async function triggerAirPlayOrRemotePlayback(
  videoEl: HTMLVideoElement | null
): Promise<{ ok: boolean; mode: 'airplay' | 'remote' | 'none'; message: string }> {
  if (!videoEl) {
    return {
      ok: false,
      mode: 'none',
      message: 'El canal de video de transmisión aún se está preparando. Intenta nuevamente.',
    };
  }

  const extendedVideo = videoEl as HTMLVideoElement & {
    webkitShowPlaybackTargetPicker?: () => void;
    remote?: {
      prompt: () => Promise<void>;
    };
  };

  try {
    await videoEl.play().catch(() => undefined);
  } catch {
    // Autoplay may be silent; proceed to picker
  }

  if (typeof extendedVideo.webkitShowPlaybackTargetPicker === 'function') {
    try {
      extendedVideo.webkitShowPlaybackTargetPicker();
      return {
        ok: true,
        mode: 'airplay',
        message: 'Selector AirPlay abierto. Elige tu Apple TV o Smart TV AirPlay 2 en la lista.',
      };
    } catch {
      return {
        ok: false,
        mode: 'airplay',
        message: 'No se pudo abrir el selector AirPlay. Verifica que AirPlay esté activo en tu Wi-Fi.',
      };
    }
  }

  if (extendedVideo.remote && typeof extendedVideo.remote.prompt === 'function') {
    try {
      await extendedVideo.remote.prompt();
      return {
        ok: true,
        mode: 'remote',
        message: 'Transmisión inalámbrica de pantalla enviada al televisor seleccionado.',
      };
    } catch (err) {
      const name = err instanceof DOMException ? err.name : '';
      if (name === 'NotFoundError') {
        return {
          ok: false,
          mode: 'remote',
          message:
            'No se detectaron TVs AirPlay/Cast compatibles desde este navegador. Usa el Radar Smart TV Wi-Fi (/tv) para conectar cualquier televisor.',
        };
      }
      if (name === 'AbortError' || name === 'NotAllowedError') {
        return {
          ok: false,
          mode: 'remote',
          message: 'Selección de dispositivo cancelada o bloqueada por el navegador.',
        };
      }
      return {
        ok: false,
        mode: 'remote',
        message:
          'Este navegador no encontró receptores Remote Playback activos. Usa el Radar Smart TV Wi-Fi (/tv) para conexión universal.',
      };
    }
  }

  return {
    ok: false,
    mode: 'none',
    message:
      'AirPlay 2 está disponible en Safari (iPhone, iPad, Mac). Desde este dispositivo usa Chromecast/Cast o el Radar Smart TV Wi-Fi (/tv).',
  };
}

function loadCanvasImage(url: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    if (!url) {
      resolve(null);
      return;
    }
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

function drawWrappedText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  startY: number,
  maxWidth: number,
  lineHeight: number,
  maxLines: number
): number {
  if (!text.trim()) return startY;
  const paragraphs = text.split('\n');
  let y = startY;
  let renderedLines = 0;

  for (const para of paragraphs) {
    const words = para.split(/\s+/).filter(Boolean);
    let line = '';
    for (const word of words) {
      const test = line ? `${line} ${word}` : word;
      if (ctx.measureText(test).width > maxWidth && line) {
        ctx.fillText(line, x, y);
        y += lineHeight;
        renderedLines += 1;
        if (renderedLines >= maxLines) return y;
        line = word;
      } else {
        line = test;
      }
    }
    if (line) {
      ctx.fillText(line, x, y);
      y += lineHeight;
      renderedLines += 1;
      if (renderedLines >= maxLines) return y;
    }
  }
  return y;
}

export async function renderSlideToCanvas(
  canvas: HTMLCanvasElement,
  slide: SlideSummary | undefined,
  isBlackScreen: boolean
): Promise<void> {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const W = canvas.width;
  const H = canvas.height;

  ctx.clearRect(0, 0, W, H);
  ctx.fillStyle = isBlackScreen ? '#000000' : slide?.backgroundColor || '#0B0D11';
  ctx.fillRect(0, 0, W, H);

  if (isBlackScreen || !slide) return;

  // 1. Background image
  if (slide.backgroundImageUrl) {
    const bgImg = await loadCanvasImage(slide.backgroundImageUrl);
    if (bgImg && bgImg.naturalWidth > 0) {
      const scale = Math.max(W / bgImg.naturalWidth, H / bgImg.naturalHeight);
      const dw = bgImg.naturalWidth * scale;
      const dh = bgImg.naturalHeight * scale;
      ctx.drawImage(bgImg, (W - dw) / 2, (H - dh) / 2, dw, dh);
      const overlayAlpha = typeof slide.design?.bgOverlayOpacity === 'number' ? slide.design.bgOverlayOpacity : 0.45;
      ctx.fillStyle = `rgba(5, 7, 11, ${Math.max(0.15, Math.min(0.85, overlayAlpha))})`;
      ctx.fillRect(0, 0, W, H);
    }
  }

  // 2. Foreground media image (if present)
  if (slide.mediaType === 'image' && slide.mediaUrl) {
    const fgImg = await loadCanvasImage(slide.mediaUrl);
    if (fgImg && fgImg.naturalWidth > 0) {
      const boxW = slide.template === 'fullscreen_photo' ? W * 0.92 : W * 0.44;
      const boxH = slide.template === 'fullscreen_photo' ? H * 0.86 : H * 0.72;
      const scale = Math.min(boxW / fgImg.naturalWidth, boxH / fgImg.naturalHeight);
      const dw = fgImg.naturalWidth * scale;
      const dh = fgImg.naturalHeight * scale;
      const dx = slide.template === 'fullscreen_photo' ? (W - dw) / 2 : W * 0.06 + (boxW - dw) / 2;
      const dy = (H - dh) / 2;
      ctx.drawImage(fgImg, dx, dy, dw, dh);
    }
  }

  // 3. Text overlay (clean 16:9 typography for AirPlay / Remote Playback TV stream)
  const hasSideMedia = slide.mediaType === 'image' && Boolean(slide.mediaUrl) && slide.template !== 'fullscreen_photo';
  const textCenterX = hasSideMedia ? W * 0.74 : W * 0.5;
  const maxTextWidth = hasSideMedia ? W * 0.42 : W * 0.8;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.shadowColor = 'rgba(0,0,0,0.75)';
  ctx.shadowBlur = 16;

  let cursorY = H * 0.22;
  if (slide.subtitle) {
    ctx.fillStyle = '#E5C158';
    ctx.font = '600 22px "Plus Jakarta Sans", sans-serif';
    cursorY = drawWrappedText(ctx, slide.subtitle.toUpperCase(), textCenterX, cursorY, maxTextWidth, 30, 2);
    cursorY += 14;
  }

  if (slide.title) {
    ctx.fillStyle = slide.textColor || '#F8FAFC';
    ctx.font =
      slide.fontFamily === 'serif'
        ? '700 58px "Cormorant Garamond", Georgia, serif'
        : '700 50px "Plus Jakarta Sans", sans-serif';
    cursorY = drawWrappedText(ctx, slide.title, textCenterX, cursorY, maxTextWidth, 64, 3);
    cursorY += 20;
  }

  if (slide.scriptureText) {
    ctx.fillStyle = '#F8FAFC';
    ctx.font = 'italic 500 34px "Cormorant Garamond", Georgia, serif';
    cursorY = drawWrappedText(ctx, `“${slide.scriptureText}”`, textCenterX, cursorY, maxTextWidth, 44, 5);
    cursorY += 14;
  }

  if (slide.scriptureRef) {
    ctx.fillStyle = '#E5C158';
    ctx.font = '600 24px "Plus Jakarta Sans", sans-serif';
    cursorY = drawWrappedText(ctx, slide.scriptureRef, textCenterX, cursorY, maxTextWidth, 32, 2);
    cursorY += 16;
  }

  if (slide.body) {
    ctx.fillStyle = '#E2E8F0';
    ctx.font = '400 28px "Plus Jakarta Sans", sans-serif';
    drawWrappedText(ctx, slide.body, textCenterX, cursorY, maxTextWidth, 38, 6);
  }
  ctx.shadowBlur = 0;
}
