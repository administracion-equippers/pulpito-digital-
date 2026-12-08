import React, { useEffect, useRef, useState } from 'react';
import { BookOpen, Film, Image as ImageIcon, Lock, RotateCw } from 'lucide-react';
import {
  SlideDesignConfig,
  SlideFontSize,
  SlideLightingEffect,
  SlideMediaFilter,
  SlideSummary,
  SlideTextPosition,
  VideoCommand,
} from '../types';
import { VideoPlayer } from './VideoPlayer';

export type SelectedCanvasElement = 'text' | 'media' | 'background' | null;

interface SlideCanvasProps {
  slide: SlideSummary;
  isPublicDisplay?: boolean;
  isBlackScreen?: boolean;
  remoteVideoCommand?: VideoCommand;
  remoteVideoCommandSeq?: number;
  remoteVideoVolume?: number;
  onVideoEnded?: () => void;
  compact?: boolean;
  editableTextPosition?: boolean;
  interactive?: boolean;
  selectedElement?: SelectedCanvasElement;
  onSelectElement?: (element: SelectedCanvasElement) => void;
  showGrid?: boolean;
  onChangeTextOffset?: (offsetX: number, offsetY: number) => void;
  onChangeDesign?: (patch: Partial<SlideDesignConfig>) => void;
}

const FONT_SCALE: Record<
  SlideFontSize,
  { title: string; body: string; scripture: string; subtitle: string; meta: string }
> = {
  sm: {
    title: 'text-[clamp(11px,3.6cqw,54px)]',
    body: 'text-[clamp(9px,2.1cqw,32px)]',
    scripture: 'text-[clamp(10px,2.8cqw,42px)]',
    subtitle: 'text-[clamp(8px,1.5cqw,22px)]',
    meta: 'text-[clamp(8px,1.6cqw,24px)]',
  },
  md: {
    title: 'text-[clamp(12px,4.6cqw,68px)]',
    body: 'text-[clamp(9px,2.5cqw,38px)]',
    scripture: 'text-[clamp(11px,3.4cqw,52px)]',
    subtitle: 'text-[clamp(8px,1.7cqw,25px)]',
    meta: 'text-[clamp(9px,1.9cqw,28px)]',
  },
  lg: {
    title: 'text-[clamp(13px,5.6cqw,82px)]',
    body: 'text-[clamp(10px,2.9cqw,44px)]',
    scripture: 'text-[clamp(11px,4.1cqw,62px)]',
    subtitle: 'text-[clamp(8px,1.9cqw,28px)]',
    meta: 'text-[clamp(9px,2.1cqw,32px)]',
  },
  xl: {
    title: 'text-[clamp(14px,6.5cqw,96px)]',
    body: 'text-[clamp(11px,3.3cqw,50px)]',
    scripture: 'text-[clamp(12px,4.8cqw,72px)]',
    subtitle: 'text-[clamp(9px,2.1cqw,32px)]',
    meta: 'text-[clamp(10px,2.3cqw,36px)]',
  },
};

const clampOffset = (value: number) => Math.round(Math.max(-45, Math.min(45, value)));
const clampScale = (value: number) => Number(Math.max(0.4, Math.min(2.2, value)).toFixed(2));
const clampAngle = (value: number) => Math.round(Math.max(-45, Math.min(45, value)));

const getDefaultPositionForTemplate = (template: SlideSummary['template']): SlideTextPosition => {
  if (template === 'explanatory_text' || template === 'image_with_text') return 'middle-left';
  if (template === 'fullscreen_photo') return 'bottom-left';
  return 'center';
};

const getTextLayoutClasses = (position: SlideTextPosition, alignOverride?: 'left' | 'center' | 'right') => {
  const verticalClass = position.startsWith('top-')
    ? 'justify-start'
    : position.startsWith('bottom-')
    ? 'justify-end'
    : 'justify-center';

  let horizontalClass = position.endsWith('-left')
    ? 'items-start text-left'
    : position.endsWith('-right')
    ? 'items-end text-right'
    : 'items-center text-center';

  if (alignOverride === 'left') horizontalClass = 'items-start text-left';
  if (alignOverride === 'center') horizontalClass = 'items-center text-center';
  if (alignOverride === 'right') horizontalClass = 'items-end text-right';

  return { verticalClass, horizontalClass };
};

const buildMediaFilterCss = (design: SlideDesignConfig): string => {
  const brightness = design.mediaBrightness ?? 100;
  const contrast = design.mediaContrast ?? 100;
  const saturate = design.mediaSaturation ?? 100;
  const temp = design.mediaTemperature ?? 0; // -50 cool to +50 warm
  const preset: SlideMediaFilter = design.mediaFilter ?? 'none';

  const parts: string[] = [];
  if (brightness !== 100) parts.push(`brightness(${brightness}%)`);
  if (contrast !== 100) parts.push(`contrast(${contrast}%)`);
  if (saturate !== 100) parts.push(`saturate(${saturate}%)`);

  if (temp > 0) {
    parts.push(`sepia(${Math.min(45, temp)}%)`);
  } else if (temp < 0) {
    parts.push(`hue-rotate(${Math.max(-25, Math.round(temp * 0.45))}deg)`);
  }

  if (preset === 'cinematic') {
    parts.push('contrast(112%) saturate(92%) brightness(95%)');
  } else if (preset === 'warm') {
    parts.push('sepia(22%) saturate(118%) brightness(103%)');
  } else if (preset === 'bw') {
    parts.push('grayscale(100%) contrast(115%)');
  } else if (preset === 'sepia') {
    parts.push('sepia(68%) contrast(104%)');
  } else if (preset === 'dramatic') {
    parts.push('contrast(125%) brightness(88%) saturate(110%)');
  }

  return parts.length > 0 ? parts.join(' ') : 'none';
};

const renderLightingOverlay = (effect?: SlideLightingEffect) => {
  if (!effect || effect === 'none') return null;
  if (effect === 'golden_rays') {
    return (
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          background:
            'radial-gradient(ellipse at 78% 12%, rgba(229,193,88,0.28) 0%, rgba(212,175,55,0.08) 42%, rgba(0,0,0,0.42) 100%)',
        }}
      />
    );
  }
  if (effect === 'spotlight') {
    return (
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          background:
            'radial-gradient(circle at 50% 45%, rgba(255,255,255,0.12) 0%, rgba(0,0,0,0.18) 52%, rgba(0,0,0,0.72) 100%)',
        }}
      />
    );
  }
  if (effect === 'vignette') {
    return (
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          background:
            'radial-gradient(circle at 50% 50%, transparent 44%, rgba(0,0,0,0.75) 100%)',
        }}
      />
    );
  }
  if (effect === 'warm_glow') {
    return (
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          background:
            'linear-gradient(135deg, rgba(212,175,55,0.22) 0%, rgba(120,53,15,0.12) 50%, rgba(11,13,17,0.45) 100%)',
        }}
      />
    );
  }
  return (
    <div
      className="absolute inset-0 pointer-events-none"
      style={{
        background:
          'linear-gradient(120deg, rgba(30,58,138,0.28) 0%, rgba(212,175,55,0.14) 100%)',
      }}
    />
  );
};

export const SlideCanvas: React.FC<SlideCanvasProps> = ({
  slide,
  isPublicDisplay = false,
  isBlackScreen = false,
  remoteVideoCommand = 'none',
  remoteVideoCommandSeq = 0,
  remoteVideoVolume = 1,
  onVideoEnded,
  compact = false,
  editableTextPosition = false,
  interactive = false,
  selectedElement = null,
  onSelectElement,
  showGrid = false,
  onChangeTextOffset,
  onChangeDesign,
}) => {
  const canvasRef = useRef<HTMLDivElement | null>(null);
  const [imgFailed, setImgFailed] = useState(false);
  const [bgFailed, setBgFailed] = useState(false);

  const design: SlideDesignConfig = slide.design || {};
  const isInteractive = Boolean((interactive || editableTextPosition) && !compact && !isPublicDisplay);

  const [dragMode, setDragMode] = useState<
    | 'none'
    | 'move-text'
    | 'scale-text'
    | 'rotate-text'
    | 'move-media'
    | 'scale-media'
    | 'rotate-media'
    | 'move-bg'
  >('none');
  const [snapGuides, setSnapGuides] = useState<{ x: boolean; y: boolean }>({ x: false, y: false });
  const [liveTransform, setLiveTransform] = useState<{
    target: 'text' | 'media' | 'bg';
    x: number;
    y: number;
    scale: number;
    rotation: number;
  } | null>(null);

  const pointerSessionRef = useRef<{
    mode:
      | 'move-text'
      | 'scale-text'
      | 'rotate-text'
      | 'move-media'
      | 'scale-media'
      | 'rotate-media'
      | 'move-bg';
    pointerId: number;
    startClientX: number;
    startClientY: number;
    originX: number;
    originY: number;
    originScale: number;
    originRotation: number;
    width: number;
    height: number;
    lastX: number;
    lastY: number;
    lastScale: number;
    lastRotation: number;
    moved: boolean;
  } | null>(null);

  useEffect(() => {
    setImgFailed(false);
  }, [slide.mediaUrl, slide.backgroundImageUrl]);

  useEffect(() => {
    setBgFailed(false);
  }, [slide.backgroundImageUrl]);

  useEffect(() => {
    setLiveTransform(null);
    setDragMode('none');
    setSnapGuides({ x: false, y: false });
    pointerSessionRef.current = null;
  }, [
    slide.id,
    slide.textPosition,
    slide.textOffsetX,
    slide.textOffsetY,
    design.textScale,
    design.textRotation,
    design.mediaOffsetX,
    design.mediaOffsetY,
    design.mediaScale,
    design.mediaRotation,
    design.bgOffsetX,
    design.bgOffsetY,
    design.bgScale,
  ]);

  if (isBlackScreen) {
    return (
      <div className="@container relative w-full aspect-video bg-black flex items-center justify-center overflow-hidden select-none">
        {!isPublicDisplay && (
          <span className="text-xs font-mono-ui text-slate-600 tracking-wider">
            PANTALLA EN NEGRO ACTIVA
          </span>
        )}
      </div>
    );
  }

  const sizeSet = FONT_SCALE[slide.fontSize || 'md'];
  const resolvedPosition = slide.textPosition || getDefaultPositionForTemplate(slide.template);
  const { verticalClass, horizontalClass } = getTextLayoutClasses(resolvedPosition, design.textAlign);

  const activeTextX =
    liveTransform?.target === 'text'
      ? liveTransform.x
      : typeof slide.textOffsetX === 'number'
      ? clampOffset(slide.textOffsetX)
      : 0;
  const activeTextY =
    liveTransform?.target === 'text'
      ? liveTransform.y
      : typeof slide.textOffsetY === 'number'
      ? clampOffset(slide.textOffsetY)
      : 0;
  const activeTextScale =
    liveTransform?.target === 'text' ? liveTransform.scale : clampScale(design.textScale ?? 1);
  const activeTextRotation =
    liveTransform?.target === 'text' ? liveTransform.rotation : clampAngle(design.textRotation ?? 0);

  const activeMediaX =
    liveTransform?.target === 'media' ? liveTransform.x : clampOffset(design.mediaOffsetX ?? 0);
  const activeMediaY =
    liveTransform?.target === 'media' ? liveTransform.y : clampOffset(design.mediaOffsetY ?? 0);
  const activeMediaScale =
    liveTransform?.target === 'media' ? liveTransform.scale : clampScale(design.mediaScale ?? 1);
  const activeMediaRotation =
    liveTransform?.target === 'media' ? liveTransform.rotation : clampAngle(design.mediaRotation ?? 0);

  const activeBgX =
    liveTransform?.target === 'bg' ? liveTransform.x : clampOffset(design.bgOffsetX ?? 0);
  const activeBgY =
    liveTransform?.target === 'bg' ? liveTransform.y : clampOffset(design.bgOffsetY ?? 0);
  const activeBgScale =
    liveTransform?.target === 'bg' ? liveTransform.scale : clampScale(design.bgScale ?? 1);

  const startPointerGesture = (
    e: React.PointerEvent<HTMLElement>,
    mode:
      | 'move-text'
      | 'scale-text'
      | 'rotate-text'
      | 'move-media'
      | 'scale-media'
      | 'rotate-media'
      | 'move-bg'
  ) => {
    if (!isInteractive) return;
    const isTextMode = mode.endsWith('-text');
    const isBgMode = mode === 'move-bg';
    const targetElement: SelectedCanvasElement = isBgMode
      ? 'background'
      : isTextMode
      ? 'text'
      : 'media';
    onSelectElement?.(targetElement);

    if (isTextMode && design.lockText) {
      e.stopPropagation();
      return;
    }
    if (!isTextMode && !isBgMode && design.lockMedia) {
      e.stopPropagation();
      return;
    }
    if (isBgMode && (design.lockBg || (!slide.backgroundImageUrl && !design.backgroundVideoUrl))) {
      return;
    }

    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0 || rect.height <= 0) return;

    e.preventDefault();
    if (!isBgMode) e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);

    const originX = isBgMode ? activeBgX : isTextMode ? activeTextX : activeMediaX;
    const originY = isBgMode ? activeBgY : isTextMode ? activeTextY : activeMediaY;
    const originScale = isBgMode ? activeBgScale : isTextMode ? activeTextScale : activeMediaScale;
    const originRotation = isBgMode ? 0 : isTextMode ? activeTextRotation : activeMediaRotation;

    pointerSessionRef.current = {
      mode,
      pointerId: e.pointerId,
      startClientX: e.clientX,
      startClientY: e.clientY,
      originX,
      originY,
      originScale,
      originRotation,
      width: rect.width,
      height: rect.height,
      lastX: originX,
      lastY: originY,
      lastScale: originScale,
      lastRotation: originRotation,
      moved: false,
    };
    setDragMode(mode);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLElement>) => {
    const s = pointerSessionRef.current;
    if (!s || s.pointerId !== e.pointerId) return;

    const dx = e.clientX - s.startClientX;
    const dy = e.clientY - s.startClientY;
    if (Math.abs(dx) > 2 || Math.abs(dy) > 2) s.moved = true;

    const target: 'text' | 'media' | 'bg' =
      s.mode === 'move-bg' ? 'bg' : s.mode.endsWith('-text') ? 'text' : 'media';

    if (s.mode.startsWith('move-')) {
      let nextX = clampOffset(s.originX + (dx / s.width) * 100);
      let nextY = clampOffset(s.originY + (dy / s.height) * 100);
      const snapX = Math.abs(nextX) <= 2;
      const snapY = Math.abs(nextY) <= 2;
      if (snapX) nextX = 0;
      if (snapY) nextY = 0;
      setSnapGuides({ x: snapX, y: snapY });
      s.lastX = nextX;
      s.lastY = nextY;
      setLiveTransform({
        target,
        x: nextX,
        y: nextY,
        scale: s.originScale,
        rotation: s.originRotation,
      });
    } else if (s.mode.startsWith('scale-')) {
      const deltaScale = (dx + dy) / 180;
      const nextScale = clampScale(s.originScale + deltaScale);
      s.lastScale = nextScale;
      setLiveTransform({
        target,
        x: s.originX,
        y: s.originY,
        scale: nextScale,
        rotation: s.originRotation,
      });
    } else if (s.mode.startsWith('rotate-')) {
      const nextAngle = clampAngle(s.originRotation + dx * 0.45);
      s.lastRotation = nextAngle;
      setLiveTransform({
        target,
        x: s.originX,
        y: s.originY,
        scale: s.originScale,
        rotation: nextAngle,
      });
    }
  };

  const handlePointerEnd = (e: React.PointerEvent<HTMLElement>) => {
    const s = pointerSessionRef.current;
    if (!s || s.pointerId !== e.pointerId) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    pointerSessionRef.current = null;
    setDragMode('none');
    setSnapGuides({ x: false, y: false });

    if (!s.moved) {
      setLiveTransform(null);
      return;
    }

    if (s.mode === 'move-text') {
      onChangeTextOffset?.(s.lastX, s.lastY);
    } else if (s.mode === 'scale-text') {
      onChangeDesign?.({ textScale: s.lastScale });
    } else if (s.mode === 'rotate-text') {
      onChangeDesign?.({ textRotation: s.lastRotation });
    } else if (s.mode === 'move-media') {
      onChangeDesign?.({ mediaOffsetX: s.lastX, mediaOffsetY: s.lastY });
    } else if (s.mode === 'scale-media') {
      onChangeDesign?.({ mediaScale: s.lastScale });
    } else if (s.mode === 'rotate-media') {
      onChangeDesign?.({ mediaRotation: s.lastRotation });
    } else if (s.mode === 'move-bg') {
      onChangeDesign?.({ bgOffsetX: s.lastX, bgOffsetY: s.lastY });
    }
  };

  const textShadowClass =
    design.textShadow === 'none'
      ? ''
      : design.textShadow === 'strong'
      ? 'drop-shadow-[0_4px_18px_rgba(0,0,0,0.95)]'
      : 'drop-shadow-[0_2px_9px_rgba(0,0,0,0.72)]';

  const textSpacingClass =
    design.textSpacing === 'tight'
      ? 'tracking-tight leading-tight'
      : design.textSpacing === 'wide'
      ? 'tracking-[0.06em] leading-relaxed'
      : '';

  const textOutlineStyle: React.CSSProperties =
    design.textOutline === 'bold'
      ? { WebkitTextStroke: '1.2px rgba(0,0,0,0.88)', paintOrder: 'stroke fill' }
      : design.textOutline === 'subtle'
      ? { WebkitTextStroke: '0.45px rgba(0,0,0,0.55)', paintOrder: 'stroke fill' }
      : {};

  const textTransformStyle: React.CSSProperties = {
    transform: `translate(${activeTextX}cqw, ${(activeTextY * 0.5625).toFixed(3)}cqw) scale(${activeTextScale}) rotate(${activeTextRotation}deg)`,
    opacity: design.textOpacity ?? 1,
    ...textOutlineStyle,
  };

  const mediaFilterCss = buildMediaFilterCss(design);
  const mediaTransformStyle: React.CSSProperties = {
    transform: `translate(${activeMediaX}cqw, ${(activeMediaY * 0.5625).toFixed(3)}cqw) scale(${activeMediaScale}) rotate(${activeMediaRotation}deg)`,
    opacity: design.mediaOpacity ?? 1,
    filter: mediaFilterCss,
  };

  const textZClass = design.textLayerOrder === 'back' ? 'z-10' : 'z-20';
  const mediaZClass = design.textLayerOrder === 'back' ? 'z-20' : 'z-10';

  const renderSelectionChrome = (target: 'text' | 'media') => {
    if (!isInteractive || selectedElement !== target) return null;
    const locked = target === 'text' ? Boolean(design.lockText) : Boolean(design.lockMedia);
    const scaleMode = target === 'text' ? 'scale-text' : 'scale-media';
    const rotateMode = target === 'text' ? 'rotate-text' : 'rotate-media';

    return (
      <>
        {locked ? (
          <span className="pointer-events-none absolute -top-6 left-1/2 -translate-x-1/2 px-2 py-0.5 rounded bg-[#0B0D11]/95 border border-amber-400/50 text-[10px] font-medium text-amber-200 flex items-center gap-1 whitespace-nowrap">
            <Lock className="w-3 h-3" />
            <span>Bloqueado</span>
          </span>
        ) : (
          <>
            {/* Top rotation knob */}
            <button
              type="button"
              onPointerDown={(e) => startPointerGesture(e, rotateMode)}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerEnd}
              onPointerCancel={handlePointerEnd}
              title="Arrastra para rotar"
              aria-label="Rotar elemento"
              className="touch-none absolute -top-7 left-1/2 -translate-x-1/2 w-5 h-5 rounded-full bg-[#D4AF37] text-[#0B0D11] shadow flex items-center justify-center cursor-grab active:cursor-grabbing"
            >
              <RotateCw className="w-3 h-3" />
            </button>
            {/* Four corner scale handles */}
            <span
              onPointerDown={(e) => startPointerGesture(e, scaleMode)}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerEnd}
              onPointerCancel={handlePointerEnd}
              title="Arrastra para escalar"
              className="touch-none absolute -top-1.5 -left-1.5 w-3 h-3 rounded-sm bg-[#D4AF37] border border-[#0B0D11] cursor-nwse-resize"
            />
            <span
              onPointerDown={(e) => startPointerGesture(e, scaleMode)}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerEnd}
              onPointerCancel={handlePointerEnd}
              title="Arrastra para escalar"
              className="touch-none absolute -top-1.5 -right-1.5 w-3 h-3 rounded-sm bg-[#D4AF37] border border-[#0B0D11] cursor-nesw-resize"
            />
            <span
              onPointerDown={(e) => startPointerGesture(e, scaleMode)}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerEnd}
              onPointerCancel={handlePointerEnd}
              title="Arrastra para escalar"
              className="touch-none absolute -bottom-1.5 -left-1.5 w-3 h-3 rounded-sm bg-[#D4AF37] border border-[#0B0D11] cursor-nesw-resize"
            />
            <span
              onPointerDown={(e) => startPointerGesture(e, scaleMode)}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerEnd}
              onPointerCancel={handlePointerEnd}
              title="Arrastra para escalar"
              className="touch-none absolute -bottom-1.5 -right-1.5 w-3 h-3 rounded-sm bg-[#D4AF37] border border-[#0B0D11] cursor-nwse-resize"
            />
          </>
        )}
      </>
    );
  };

  const renderPositionedTextBlock = (children: React.ReactNode, extraClassName = '') => {
    const isSelected = isInteractive && selectedElement === 'text';
    const isDraggingThis = dragMode.endsWith('-text');

    return (
      <div
        style={textTransformStyle}
        onPointerDown={(e) => startPointerGesture(e, 'move-text')}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerEnd}
        onPointerCancel={handlePointerEnd}
        onClick={(e) => {
          if (!isInteractive) return;
          e.stopPropagation();
          onSelectElement?.('text');
        }}
        title={isInteractive ? 'Clic para editar texto o arrastra para mover' : undefined}
        className={`relative flex flex-col ${horizontalClass} max-w-full ${
          design.bold === true ? 'font-bold' : design.bold === false ? 'font-normal' : ''
        } ${design.italic ? 'italic' : ''} ${textSpacingClass} ${
          slide.backgroundImageUrl || slide.template === 'fullscreen_photo' || design.textShadow
            ? textShadowClass
            : ''
        } ${
          isInteractive
            ? isSelected
              ? 'touch-none rounded-xl px-3 py-2 ring-2 ring-[#D4AF37] bg-black/25 cursor-grab active:cursor-grabbing'
              : isDraggingThis
              ? 'touch-none rounded-xl px-3 py-2 ring-2 ring-[#D4AF37] bg-black/35 cursor-grabbing'
              : 'touch-none rounded-xl px-3 py-2 ring-1 ring-transparent hover:ring-[#D4AF37]/65 hover:bg-black/20 cursor-pointer transition-[box-shadow,background-color] duration-150'
            : ''
        } ${extraClassName}`}
      >
        {renderSelectionChrome('text')}
        {children}
      </div>
    );
  };

  const fontStyle =
    slide.fontFamily === 'serif'
      ? 'font-display'
      : slide.fontFamily === 'mono'
      ? 'font-mono-ui'
      : 'font-sans-ui';

  const bgStyle: React.CSSProperties = {
    backgroundColor: slide.backgroundColor || '#0B0D11',
    backgroundImage: design.backgroundGradient || undefined,
    color: slide.textColor || '#F8FAFC',
  };

  const renderBackground = () => {
    const hasBgVideo = Boolean(design.backgroundVideoUrl) && !compact;
    const hasBgImage = Boolean(slide.backgroundImageUrl) && !bgFailed;
    const bgFitClass = design.bgFit === 'contain' ? 'object-contain' : 'object-cover';
    const bgBlurPx = typeof design.bgBlur === 'number' && design.bgBlur > 0 ? design.bgBlur : 0;
    const combinedBgFilter = [
      mediaFilterCss !== 'none' ? mediaFilterCss : '',
      bgBlurPx > 0 ? `blur(${bgBlurPx}px)` : '',
    ]
      .filter(Boolean)
      .join(' ');
    const bgTransformStyle: React.CSSProperties = {
      transform: `translate(${activeBgX}cqw, ${(activeBgY * 0.5625).toFixed(3)}cqw) scale(${activeBgScale})`,
      filter: combinedBgFilter || 'none',
    };
    const overlayAlpha =
      typeof design.bgOverlayOpacity === 'number'
        ? Math.max(0, Math.min(0.85, design.bgOverlayOpacity))
        : 0.45;

    return (
      <>
        {hasBgVideo && (
          <video
            src={design.backgroundVideoUrl}
            autoPlay
            loop
            muted
            playsInline
            disableRemotePlayback={isPublicDisplay}
            style={bgTransformStyle}
            className={`absolute inset-0 w-full h-full ${bgFitClass}`}
          />
        )}
        {!hasBgVideo && hasBgImage && (
          <img
            src={slide.backgroundImageUrl}
            alt=""
            referrerPolicy="no-referrer"
            onError={() => setBgFailed(true)}
            style={bgTransformStyle}
            className={`absolute inset-0 w-full h-full ${bgFitClass}`}
          />
        )}
        {(hasBgImage || hasBgVideo) && overlayAlpha > 0 && (
          <div
            className="absolute inset-0 pointer-events-none"
            style={{
              background: `linear-gradient(to top, rgba(0,0,0,${Math.min(
                0.92,
                overlayAlpha + 0.25
              ).toFixed(2)}) 0%, rgba(0,0,0,${overlayAlpha.toFixed(2)}) 50%, rgba(0,0,0,${Math.max(
                0,
                overlayAlpha - 0.1
              ).toFixed(2)}) 100%)`,
            }}
          />
        )}
        {renderLightingOverlay(design.lightingEffect)}
      </>
    );
  };

  const renderMediaWrapper = (mediaNode: React.ReactNode, containerClass = '') => {
    const isSelected = isInteractive && selectedElement === 'media';
    return (
      <div
        style={mediaTransformStyle}
        onPointerDown={(e) => startPointerGesture(e, 'move-media')}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerEnd}
        onPointerCancel={handlePointerEnd}
        onClick={(e) => {
          if (!isInteractive) return;
          e.stopPropagation();
          onSelectElement?.('media');
        }}
        className={`relative ${containerClass} ${
          isInteractive
            ? isSelected
              ? 'touch-none ring-2 ring-[#D4AF37] cursor-grab active:cursor-grabbing'
              : 'touch-none ring-1 ring-transparent hover:ring-[#D4AF37]/60 cursor-pointer'
            : ''
        }`}
      >
        {renderSelectionChrome('media')}
        {mediaNode}
      </div>
    );
  };

  const renderTemplate = () => {
    switch (slide.template) {
      case 'fullscreen_video': {
        if (!slide.mediaUrl) {
          return (
            <div className={`relative ${textZClass} flex flex-col items-center justify-center h-full text-center p-[6%]`}>
              <Film className="w-[8cqw] h-[8cqw] min-w-6 min-h-6 max-w-14 max-h-14 text-[#D4AF37] mb-2 opacity-80" />
              <p className={`${sizeSet.meta} font-medium text-slate-300`}>
                {compact ? 'Video sin asignar' : 'Diapositiva de video sin archivo asignado'}
              </p>
            </div>
          );
        }
        if (compact) {
          return (
            <div className="relative z-10 flex flex-col items-center justify-center h-full bg-slate-950/90 p-3 text-center">
              <Film className="w-5 h-5 text-[#D4AF37] mb-1" />
              <p className="text-[10px] font-medium text-slate-200 truncate max-w-full">
                {slide.title || 'Video en pantalla completa'}
              </p>
            </div>
          );
        }
        return (
          <div className={`relative ${mediaZClass} w-full h-full`}>
            <VideoPlayer
              src={slide.mediaUrl}
              autoPlay={slide.autoPlayVideo}
              isPublicDisplay={isPublicDisplay}
              remoteCommand={remoteVideoCommand}
              remoteCommandSeq={remoteVideoCommandSeq}
              remoteVolume={remoteVideoVolume}
              onVideoEnded={onVideoEnded}
            />
          </div>
        );
      }

      case 'fullscreen_photo': {
        const photoUrl = slide.mediaUrl || slide.backgroundImageUrl;
        if (!photoUrl || imgFailed) {
          return (
            <div className={`relative ${textZClass} flex flex-col items-center justify-center h-full bg-[#12161E] p-[6%] text-center`}>
              <ImageIcon className="w-[8cqw] h-[8cqw] min-w-6 min-h-6 max-w-14 max-h-14 text-[#D4AF37] mb-2 opacity-75" />
              <p className={`${sizeSet.meta} text-slate-400`}>
                {slide.title || 'Fotografía a pantalla completa'}
              </p>
            </div>
          );
        }
        return (
          <div className="relative w-full h-full bg-black flex items-center justify-center overflow-hidden">
            {renderMediaWrapper(
              <img
                src={photoUrl}
                alt={slide.title || 'Imagen proyectada'}
                referrerPolicy="no-referrer"
                onError={() => setImgFailed(true)}
                className={`w-full h-full ${
                  design.mediaFit === 'cover' ? 'object-cover' : 'object-contain'
                }`}
              />,
              `w-full h-full ${mediaZClass}`
            )}
            {renderLightingOverlay(design.lightingEffect)}
            {(slide.title || slide.scriptureText || slide.scriptureRef || design.extraNotesText) && !compact && (
              <div
                className={`absolute inset-0 ${textZClass} flex flex-col ${verticalClass} ${horizontalClass} p-[4.5%] pointer-events-none`}
              >
                <div className="pointer-events-auto max-w-[90%]">
                  {renderPositionedTextBlock(
                    <div className="rounded-xl bg-black/55 backdrop-blur-[2px] px-[2.4cqw] py-[1.4cqw]">
                      {slide.title && (
                        <p className={`${fontStyle} ${sizeSet.body} font-semibold`}>{slide.title}</p>
                      )}
                      {slide.scriptureText && (
                        <p className={`${fontStyle} italic ${sizeSet.subtitle} mt-1.5 opacity-95`}>
                          “{slide.scriptureText}”
                        </p>
                      )}
                      {slide.scriptureRef && (
                        <p className={`${sizeSet.subtitle} font-mono-ui text-[#E5C158] mt-1`}>
                          {slide.scriptureRef}
                        </p>
                      )}
                      {design.extraNotesText && (
                        <p className={`${sizeSet.subtitle} mt-1 opacity-90`}>{design.extraNotesText}</p>
                      )}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        );
      }

      case 'bible_verse': {
        return (
          <div
            className={`relative ${textZClass} h-full min-h-0 flex flex-col ${verticalClass} ${horizontalClass} px-[7%] py-[5%]`}
          >
            {renderPositionedTextBlock(
              <>
                {!compact && (
                  <div className="mb-[2%] flex items-center gap-2 text-[#D4AF37]/90">
                    <BookOpen className="w-[2.4cqw] h-[2.4cqw] min-w-3.5 min-h-3.5" />
                    <span className={`${sizeSet.subtitle} font-mono-ui tracking-widest uppercase`}>
                      Palabra de Dios
                    </span>
                  </div>
                )}
                <blockquote
                  className={`${slide.fontFamily === 'sans' ? 'font-sans-ui' : 'font-display'} font-semibold leading-snug max-w-[92%] text-balance ${sizeSet.scripture}`}
                >
                  “{slide.scriptureText || slide.body || 'Ingresa el texto del versículo bíblico.'}”
                </blockquote>
                <div
                  className={`mt-[2.5%] font-mono-ui font-semibold text-[#E5C158] tracking-wide ${sizeSet.meta}`}
                >
                  {slide.scriptureRef || slide.title || 'Referencia bíblica'}
                </div>
                {design.extraNotesText && !compact && (
                  <p className={`mt-[1.8%] opacity-90 max-w-[85%] ${sizeSet.subtitle}`}>
                    {design.extraNotesText}
                  </p>
                )}
              </>
            )}
          </div>
        );
      }

      case 'conference_title': {
        return (
          <div
            className={`relative ${textZClass} h-full min-h-0 flex flex-col ${verticalClass} ${horizontalClass} px-[7%] py-[5%]`}
          >
            {renderPositionedTextBlock(
              <>
                {slide.subtitle && !compact && (
                  <p
                    className={`${sizeSet.subtitle} font-mono-ui tracking-[0.2em] uppercase text-[#E5C158] mb-[2%]`}
                  >
                    {slide.subtitle}
                  </p>
                )}
                <h1
                  className={`${fontStyle} font-bold leading-[1.12] max-w-[92%] text-balance ${sizeSet.title}`}
                >
                  {slide.title || 'Título de la Prédica o Conferencia'}
                </h1>
                {slide.body && !compact && (
                  <p className={`mt-[2%] max-w-[85%] opacity-90 whitespace-pre-line ${sizeSet.body}`}>
                    {slide.body}
                  </p>
                )}
                {slide.scriptureText && !compact && (
                  <blockquote
                    className={`mt-[2%] max-w-[85%] border-l-2 border-[#D4AF37]/75 pl-[2cqw] italic opacity-95 leading-snug ${sizeSet.body}`}
                  >
                    “{slide.scriptureText}”
                  </blockquote>
                )}
                {slide.scriptureRef && (
                  <p className={`mt-[2.2%] text-[#E5C158] font-mono-ui ${sizeSet.meta}`}>
                    {slide.scriptureRef}
                  </p>
                )}
                {design.extraNotesText && !compact && (
                  <p className={`mt-[1.5%] opacity-85 ${sizeSet.subtitle}`}>{design.extraNotesText}</p>
                )}
              </>
            )}
          </div>
        );
      }

      case 'impact_quote': {
        return (
          <div
            className={`relative ${textZClass} h-full min-h-0 flex flex-col ${verticalClass} ${horizontalClass} px-[8%] py-[5%]`}
          >
            {renderPositionedTextBlock(
              <>
                <p
                  className={`${fontStyle} font-semibold leading-[1.15] max-w-[92%] text-balance ${sizeSet.title}`}
                >
                  {slide.title || slide.body || 'Frase de impacto para recordar.'}
                </p>
                {slide.scriptureText && !compact && (
                  <blockquote
                    className={`mt-[2%] max-w-[86%] italic opacity-95 leading-snug ${sizeSet.body}`}
                  >
                    “{slide.scriptureText}”
                  </blockquote>
                )}
                {(slide.subtitle || slide.scriptureRef) && !compact && (
                  <p className={`mt-[2.2%] text-[#E5C158] font-medium ${sizeSet.meta}`}>
                    {slide.subtitle || slide.scriptureRef}
                  </p>
                )}
                {design.extraNotesText && !compact && (
                  <p className={`mt-[1.5%] opacity-85 ${sizeSet.subtitle}`}>{design.extraNotesText}</p>
                )}
              </>
            )}
          </div>
        );
      }

      case 'congregation_question': {
        return (
          <div
            className={`relative ${textZClass} h-full min-h-0 flex flex-col ${verticalClass} ${horizontalClass} px-[7%] py-[5%]`}
          >
            {renderPositionedTextBlock(
              <>
                {!compact && (
                  <span
                    className={`${sizeSet.subtitle} font-mono-ui tracking-[0.22em] uppercase text-[#E5C158] mb-[2%]`}
                  >
                    Reflexión
                  </span>
                )}
                <h2
                  className={`${fontStyle} font-semibold leading-snug max-w-[90%] text-balance ${sizeSet.title}`}
                >
                  {slide.title || '¿Qué nos enseña este pasaje hoy?'}
                </h2>
                {slide.body && !compact && (
                  <p className={`mt-[2.2%] max-w-[84%] opacity-90 leading-relaxed ${sizeSet.body}`}>
                    {slide.body}
                  </p>
                )}
                {slide.scriptureText && !compact && (
                  <blockquote
                    className={`mt-[2%] max-w-[84%] border-l-2 border-[#D4AF37]/75 pl-[2cqw] italic opacity-95 leading-snug ${sizeSet.body}`}
                  >
                    “{slide.scriptureText}”
                  </blockquote>
                )}
                {slide.scriptureRef && !compact && (
                  <p className={`mt-[2%] font-mono-ui text-[#E5C158] ${sizeSet.subtitle}`}>
                    {slide.scriptureRef}
                  </p>
                )}
                {design.extraNotesText && !compact && (
                  <p className={`mt-[1.5%] opacity-85 ${sizeSet.subtitle}`}>{design.extraNotesText}</p>
                )}
              </>
            )}
          </div>
        );
      }

      case 'image_with_text': {
        const mediaSrc = slide.mediaUrl || slide.backgroundImageUrl;
        const isVideo =
          slide.mediaType === 'video' && !/\.(jpg|jpeg|png|webp|gif|avif)(\?|$)/i.test(mediaSrc);
        const useCoverCrop = design.mediaFit === 'cover';
        return (
          <div className="relative z-10 h-full min-h-0 grid grid-cols-12 items-center gap-[3.5%] p-[4.5%]">
            <div className={`col-span-6 h-full min-h-0 flex items-center justify-center ${mediaZClass}`}>
              {renderMediaWrapper(
                <div
                  className={
                    useCoverCrop || isVideo || !mediaSrc || imgFailed
                      ? 'w-full h-full rounded-xl overflow-hidden bg-black/40 border border-white/10 flex items-center justify-center shadow-2xl'
                      : 'w-full h-full flex items-center justify-center'
                  }
                >
                  {mediaSrc && isVideo && !compact ? (
                    <VideoPlayer
                      src={mediaSrc}
                      autoPlay={slide.autoPlayVideo}
                      isPublicDisplay={isPublicDisplay}
                      remoteCommand={remoteVideoCommand}
                      remoteCommandSeq={remoteVideoCommandSeq}
                      remoteVolume={remoteVideoVolume}
                      onVideoEnded={onVideoEnded}
                    />
                  ) : mediaSrc && !isVideo && !imgFailed ? (
                    <img
                      src={mediaSrc}
                      alt={slide.title || 'Ilustración'}
                      referrerPolicy="no-referrer"
                      onError={() => setImgFailed(true)}
                      className={
                        useCoverCrop
                          ? 'w-full h-full object-cover'
                          : 'max-w-full max-h-full w-auto h-auto object-contain rounded-xl border border-white/15 shadow-2xl'
                      }
                    />
                  ) : isVideo ? (
                    <Film className="w-7 h-7 text-[#D4AF37]/70" />
                  ) : (
                    <ImageIcon className="w-7 h-7 text-[#D4AF37]/60" />
                  )}
                </div>,
                useCoverCrop ? 'w-full h-full rounded-xl' : 'w-full h-full flex items-center justify-center rounded-xl'
              )}
            </div>
            <div
              className={`col-span-6 h-full min-h-0 ${textZClass} flex flex-col ${verticalClass} ${horizontalClass}`}
            >
              {renderPositionedTextBlock(
                <div className="space-y-[2.5%]">
                  {slide.title && (
                    <h2 className={`${fontStyle} font-bold leading-tight text-balance ${sizeSet.title}`}>
                      {slide.title}
                    </h2>
                  )}
                  {slide.body && !compact && (
                    <p
                      className={`opacity-90 leading-relaxed whitespace-pre-line ${sizeSet.body}`}
                    >
                      {slide.body}
                    </p>
                  )}
                  {slide.scriptureText && !compact && (
                    <blockquote
                      className={`border-l-2 border-[#D4AF37]/80 pl-[2cqw] italic opacity-95 leading-snug ${sizeSet.body}`}
                    >
                      “{slide.scriptureText}”
                    </blockquote>
                  )}
                  {slide.scriptureRef && (
                    <p className={`${sizeSet.meta} font-mono-ui text-[#E5C158]`}>
                      {slide.scriptureRef}
                    </p>
                  )}
                  {design.extraNotesText && !compact && (
                    <p className={`opacity-85 ${sizeSet.subtitle}`}>{design.extraNotesText}</p>
                  )}
                </div>
              )}
            </div>
          </div>
        );
      }

      case 'conclusion': {
        return (
          <div
            className={`relative ${textZClass} h-full min-h-0 flex flex-col ${verticalClass} ${horizontalClass} px-[7%] py-[5%]`}
          >
            {renderPositionedTextBlock(
              <>
                {!compact && (
                  <span
                    className={`${sizeSet.subtitle} font-mono-ui tracking-[0.22em] uppercase text-[#E5C158] mb-[2%]`}
                  >
                    Conclusión y Llamado
                  </span>
                )}
                <h2
                  className={`${fontStyle} font-bold leading-tight max-w-[90%] text-balance ${sizeSet.title}`}
                >
                  {slide.title || 'Conclusión del Mensaje'}
                </h2>
                {slide.body && !compact && (
                  <p
                    className={`mt-[2.2%] max-w-[86%] opacity-90 leading-relaxed whitespace-pre-line ${sizeSet.body}`}
                  >
                    {slide.body}
                  </p>
                )}
                {slide.scriptureText && !compact && (
                  <blockquote
                    className={`mt-[2%] max-w-[86%] border-l-2 border-[#D4AF37]/75 pl-[2cqw] italic opacity-95 leading-snug ${sizeSet.body}`}
                  >
                    “{slide.scriptureText}”
                  </blockquote>
                )}
                {slide.scriptureRef && (
                  <p className={`mt-[2%] font-mono-ui text-[#E5C158] ${sizeSet.meta}`}>
                    {slide.scriptureRef}
                  </p>
                )}
                {design.extraNotesText && !compact && (
                  <p className={`mt-[1.5%] opacity-85 ${sizeSet.subtitle}`}>{design.extraNotesText}</p>
                )}
              </>
            )}
          </div>
        );
      }

      case 'explanatory_text':
      default: {
        return (
          <div
            className={`relative ${textZClass} h-full min-h-0 flex flex-col ${verticalClass} ${horizontalClass} px-[7%] py-[5%]`}
          >
            {renderPositionedTextBlock(
              <>
                {slide.subtitle && !compact && (
                  <p
                    className={`${sizeSet.subtitle} font-mono-ui tracking-[0.18em] uppercase text-[#E5C158] mb-[2%]`}
                  >
                    {slide.subtitle}
                  </p>
                )}
                <h2
                  className={`${fontStyle} font-bold leading-tight max-w-[94%] text-balance ${sizeSet.title}`}
                >
                  {slide.title || 'Punto de Enseñanza'}
                </h2>
                {slide.body && !compact && (
                  <p
                    className={`mt-[2.2%] max-w-[92%] opacity-90 leading-relaxed whitespace-pre-line ${sizeSet.body}`}
                  >
                    {slide.body}
                  </p>
                )}
                {slide.scriptureText && !compact && (
                  <blockquote
                    className={`mt-[2%] max-w-[90%] border-l-2 border-[#D4AF37]/75 pl-[2cqw] italic opacity-95 leading-snug ${sizeSet.body}`}
                  >
                    “{slide.scriptureText}”
                  </blockquote>
                )}
                {slide.scriptureRef && (
                  <p className={`mt-[2%] font-mono-ui text-[#E5C158] ${sizeSet.meta}`}>
                    {slide.scriptureRef}
                  </p>
                )}
                {design.extraNotesText && !compact && (
                  <p className={`mt-[1.5%] opacity-85 ${sizeSet.subtitle}`}>{design.extraNotesText}</p>
                )}
              </>
            )}
          </div>
        );
      }
    }
  };

  const canDragBg = Boolean(
    isInteractive &&
      slide.template !== 'fullscreen_photo' &&
      slide.template !== 'fullscreen_video' &&
      (slide.backgroundImageUrl || design.backgroundVideoUrl) &&
      !design.lockBg
  );

  return (
    <div
      ref={canvasRef}
      style={bgStyle}
      onPointerDown={(e) => {
        if (canDragBg) {
          startPointerGesture(e, 'move-bg');
        }
      }}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerEnd}
      onPointerCancel={handlePointerEnd}
      onClick={() => {
        if (isInteractive) {
          onSelectElement?.('background');
        }
      }}
      className={`@container relative w-full aspect-video overflow-hidden select-none ${
        canDragBg && selectedElement === 'background'
          ? 'cursor-grab active:cursor-grabbing ring-2 ring-inset ring-[#D4AF37]/80'
          : ''
      }`}
    >
      {slide.template !== 'fullscreen_photo' && slide.template !== 'fullscreen_video' && renderBackground()}
      {renderTemplate()}

      {/* Optional Rule-of-Thirds Grid (Editor only) */}
      {showGrid && !compact && !isPublicDisplay && (
        <div className="pointer-events-none absolute inset-0 z-30">
          <div className="absolute inset-y-0 left-1/3 w-px bg-white/15" />
          <div className="absolute inset-y-0 left-2/3 w-px bg-white/15" />
          <div className="absolute inset-x-0 top-1/3 h-px bg-white/15" />
          <div className="absolute inset-x-0 top-2/3 h-px bg-white/15" />
          <div className="absolute inset-y-0 left-1/2 w-px bg-[#D4AF37]/25" />
          <div className="absolute inset-x-0 top-1/2 h-px bg-[#D4AF37]/25" />
        </div>
      )}

      {/* Active Alignment Snap Guides while dragging */}
      {isInteractive && snapGuides.x && (
        <div className="pointer-events-none absolute inset-y-0 left-1/2 w-[1.5px] bg-[#D4AF37] z-40 shadow-[0_0_8px_#D4AF37]" />
      )}
      {isInteractive && snapGuides.y && (
        <div className="pointer-events-none absolute inset-x-0 top-1/2 h-[1.5px] bg-[#D4AF37] z-40 shadow-[0_0_8px_#D4AF37]" />
      )}
    </div>
  );
};
