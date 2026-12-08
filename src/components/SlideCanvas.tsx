import React, { useEffect, useState } from 'react';
import { BookOpen, Film, Image as ImageIcon } from 'lucide-react';
import { SlideFontSize, SlideSummary, VideoCommand } from '../types';
import { VideoPlayer } from './VideoPlayer';

interface SlideCanvasProps {
  slide: SlideSummary;
  isPublicDisplay?: boolean;
  isBlackScreen?: boolean;
  remoteVideoCommand?: VideoCommand;
  remoteVideoCommandSeq?: number;
  remoteVideoVolume?: number;
  onVideoEnded?: () => void;
  compact?: boolean;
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

export const SlideCanvas: React.FC<SlideCanvasProps> = ({
  slide,
  isPublicDisplay = false,
  isBlackScreen = false,
  remoteVideoCommand = 'none',
  remoteVideoCommandSeq = 0,
  remoteVideoVolume = 1,
  onVideoEnded,
  compact = false,
}) => {
  const [imgFailed, setImgFailed] = useState(false);
  const [bgFailed, setBgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [slide.mediaUrl, slide.backgroundImageUrl]);

  useEffect(() => {
    setBgFailed(false);
  }, [slide.backgroundImageUrl]);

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

  const fontStyle =
    slide.fontFamily === 'serif'
      ? 'font-display'
      : slide.fontFamily === 'mono'
      ? 'font-mono-ui'
      : 'font-sans-ui';

  const bgStyle = {
    backgroundColor: slide.backgroundColor || '#0B0D11',
    color: slide.textColor || '#F8FAFC',
  };

  const renderBackground = () => {
    if (!slide.backgroundImageUrl || bgFailed) return null;
    return (
      <>
        <img
          src={slide.backgroundImageUrl}
          alt=""
          referrerPolicy="no-referrer"
          onError={() => setBgFailed(true)}
          className="absolute inset-0 w-full h-full object-cover"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/45 to-black/30" />
      </>
    );
  };

  const renderTemplate = () => {
    switch (slide.template) {
      case 'fullscreen_video': {
        if (!slide.mediaUrl) {
          return (
            <div className="relative z-10 flex flex-col items-center justify-center h-full text-center p-[6%]">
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
          <div className="relative z-10 w-full h-full">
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
            <div className="relative z-10 flex flex-col items-center justify-center h-full bg-[#12161E] p-[6%] text-center">
              <ImageIcon className="w-[8cqw] h-[8cqw] min-w-6 min-h-6 max-w-14 max-h-14 text-[#D4AF37] mb-2 opacity-75" />
              <p className={`${sizeSet.meta} text-slate-400`}>
                {slide.title || 'Fotografía a pantalla completa'}
              </p>
            </div>
          );
        }
        return (
          <div className="relative z-10 w-full h-full bg-black flex items-center justify-center">
            <img
              src={photoUrl}
              alt={slide.title || 'Imagen proyectada'}
              referrerPolicy="no-referrer"
              onError={() => setImgFailed(true)}
              className="w-full h-full object-contain"
            />
            {(slide.title || slide.scriptureRef) && !compact && (
              <div className="absolute inset-x-0 bottom-0 p-[4%] bg-gradient-to-t from-black/85 via-black/40 to-transparent">
                {slide.title && (
                  <p className={`${sizeSet.body} font-medium text-white`}>{slide.title}</p>
                )}
                {slide.scriptureRef && (
                  <p className={`${sizeSet.subtitle} font-mono-ui text-[#E5C158] mt-1`}>
                    {slide.scriptureRef}
                  </p>
                )}
              </div>
            )}
          </div>
        );
      }

      case 'bible_verse': {
        return (
          <div className="relative z-10 h-full min-h-0 flex flex-col items-center justify-center text-center px-[7%] py-[5%]">
            {!compact && (
              <div className="mb-[2.5%] flex items-center gap-2 text-[#D4AF37]/90">
                <BookOpen className="w-[2.4cqw] h-[2.4cqw] min-w-3.5 min-h-3.5" />
                <span className={`${sizeSet.subtitle} font-mono-ui tracking-widest uppercase`}>
                  Palabra de Dios
                </span>
              </div>
            )}
            <blockquote
              className={`font-display font-semibold leading-snug max-w-[92%] text-balance ${sizeSet.scripture}`}
            >
              “{slide.scriptureText || slide.body || 'Ingresa el texto del versículo bíblico.'}”
            </blockquote>
            <div
              className={`mt-[3%] font-mono-ui font-semibold text-[#E5C158] tracking-wide ${sizeSet.meta}`}
            >
              {slide.scriptureRef || slide.title || 'Referencia bíblica'}
            </div>
          </div>
        );
      }

      case 'conference_title': {
        return (
          <div className="relative z-10 h-full min-h-0 flex flex-col items-center justify-center text-center px-[7%] py-[5%]">
            {slide.subtitle && !compact && (
              <p className={`${sizeSet.subtitle} font-mono-ui tracking-[0.2em] uppercase text-[#E5C158] mb-[2.5%]`}>
                {slide.subtitle}
              </p>
            )}
            <h1
              className={`${fontStyle} font-bold leading-[1.12] max-w-[92%] text-balance ${sizeSet.title}`}
            >
              {slide.title || 'Título de la Prédica o Conferencia'}
            </h1>
            {slide.scriptureRef && (
              <p className={`mt-[3%] text-slate-300 font-mono-ui ${sizeSet.meta}`}>
                {slide.scriptureRef}
              </p>
            )}
          </div>
        );
      }

      case 'impact_quote': {
        return (
          <div className="relative z-10 h-full min-h-0 flex flex-col items-center justify-center text-center px-[8%] py-[5%]">
            <p
              className={`${fontStyle} font-semibold leading-[1.15] max-w-[92%] text-balance ${sizeSet.title}`}
            >
              {slide.title || slide.body || 'Frase de impacto para recordar.'}
            </p>
            {(slide.subtitle || slide.scriptureRef) && !compact && (
              <p className={`mt-[3%] text-[#E5C158] font-medium ${sizeSet.meta}`}>
                {slide.subtitle || slide.scriptureRef}
              </p>
            )}
          </div>
        );
      }

      case 'congregation_question': {
        return (
          <div className="relative z-10 h-full min-h-0 flex flex-col items-center justify-center text-center px-[7%] py-[5%]">
            {!compact && (
              <span className={`${sizeSet.subtitle} font-mono-ui tracking-[0.22em] uppercase text-[#E5C158] mb-[2%]`}>
                Reflexión
              </span>
            )}
            <h2
              className={`${fontStyle} font-semibold leading-snug max-w-[90%] text-balance ${sizeSet.title}`}
            >
              {slide.title || '¿Qué nos enseña este pasaje hoy?'}
            </h2>
            {slide.body && !compact && (
              <p className={`mt-[2.5%] max-w-[84%] text-slate-200/90 leading-relaxed ${sizeSet.body}`}>
                {slide.body}
              </p>
            )}
            {slide.scriptureRef && !compact && (
              <p className={`mt-[2.5%] font-mono-ui text-[#E5C158] ${sizeSet.subtitle}`}>
                {slide.scriptureRef}
              </p>
            )}
          </div>
        );
      }

      case 'image_with_text': {
        const mediaSrc = slide.mediaUrl || slide.backgroundImageUrl;
        const isVideo = slide.mediaType === 'video';
        return (
          <div className="relative z-10 h-full min-h-0 grid grid-cols-12 items-center gap-[4%] p-[5%]">
            <div className="col-span-5 h-full min-h-0 rounded-xl overflow-hidden bg-black/40 border border-white/10 flex items-center justify-center">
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
                  className="w-full h-full object-cover"
                />
              ) : isVideo ? (
                <Film className="w-7 h-7 text-[#D4AF37]/70" />
              ) : (
                <ImageIcon className="w-7 h-7 text-[#D4AF37]/60" />
              )}
            </div>
            <div className="col-span-7 min-h-0 flex flex-col justify-center text-left space-y-[3%]">
              {slide.title && (
                <h2 className={`${fontStyle} font-bold leading-tight text-balance ${sizeSet.title}`}>
                  {slide.title}
                </h2>
              )}
              {(slide.body || slide.scriptureText) && !compact && (
                <p className={`text-slate-100/90 leading-relaxed whitespace-pre-line ${sizeSet.body}`}>
                  {slide.body || slide.scriptureText}
                </p>
              )}
              {slide.scriptureRef && (
                <p className={`${sizeSet.meta} font-mono-ui text-[#E5C158]`}>
                  {slide.scriptureRef}
                </p>
              )}
            </div>
          </div>
        );
      }

      case 'conclusion': {
        return (
          <div className="relative z-10 h-full min-h-0 flex flex-col items-center justify-center text-center px-[7%] py-[5%]">
            {!compact && (
              <span className={`${sizeSet.subtitle} font-mono-ui tracking-[0.22em] uppercase text-[#E5C158] mb-[2%]`}>
                Conclusión y Llamado
              </span>
            )}
            <h2
              className={`${fontStyle} font-bold leading-tight max-w-[90%] text-balance ${sizeSet.title}`}
            >
              {slide.title || 'Conclusión del Mensaje'}
            </h2>
            {slide.body && !compact && (
              <p className={`mt-[2.5%] max-w-[86%] text-slate-200 leading-relaxed whitespace-pre-line ${sizeSet.body}`}>
                {slide.body}
              </p>
            )}
            {slide.scriptureRef && (
              <p className={`mt-[2.5%] font-mono-ui text-[#E5C158] ${sizeSet.meta}`}>
                {slide.scriptureRef}
              </p>
            )}
          </div>
        );
      }

      case 'explanatory_text':
      default: {
        return (
          <div className="relative z-10 h-full min-h-0 flex flex-col justify-center px-[7%] py-[5%]">
            {slide.subtitle && !compact && (
              <p className={`${sizeSet.subtitle} font-mono-ui tracking-[0.18em] uppercase text-[#E5C158] mb-[2%]`}>
                {slide.subtitle}
              </p>
            )}
            <h2 className={`${fontStyle} font-bold leading-tight max-w-[94%] text-balance ${sizeSet.title}`}>
              {slide.title || 'Punto de Enseñanza'}
            </h2>
            {slide.body && !compact && (
              <p className={`mt-[2.5%] max-w-[92%] text-slate-100/90 leading-relaxed whitespace-pre-line ${sizeSet.body}`}>
                {slide.body}
              </p>
            )}
            {slide.scriptureRef && (
              <p className={`mt-[2.5%] font-mono-ui text-[#E5C158] ${sizeSet.meta}`}>
                {slide.scriptureRef}
              </p>
            )}
          </div>
        );
      }
    }
  };

  return (
    <div
      style={bgStyle}
      className="@container relative w-full aspect-video overflow-hidden select-none"
    >
      {slide.template !== 'fullscreen_photo' && slide.template !== 'fullscreen_video' && renderBackground()}
      {renderTemplate()}
    </div>
  );
};
