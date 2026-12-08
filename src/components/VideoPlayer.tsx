import React, { useEffect, useRef, useState } from 'react';
import {
  Maximize2,
  Pause,
  Play,
  RotateCcw,
  Square,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { VideoCommand } from '../types';

interface VideoPlayerProps {
  src: string;
  autoPlay?: boolean;
  isPublicDisplay?: boolean;
  remoteCommand?: VideoCommand;
  remoteCommandSeq?: number;
  remoteVolume?: number;
  onVideoEnded?: () => void;
}

function formatTime(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '00:00';
  const mins = Math.floor(sec / 60);
  const secs = Math.floor(sec % 60);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export const VideoPlayer: React.FC<VideoPlayerProps> = ({
  src,
  autoPlay = true,
  isPublicDisplay = false,
  remoteCommand = 'none',
  remoteCommandSeq = 0,
  remoteVolume = 1,
  onVideoEnded,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const lastSeqRef = useRef<number>(remoteCommandSeq);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [volume, setVolume] = useState(remoteVolume);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [videoError, setVideoError] = useState<string | null>(null);

  useEffect(() => {
    setVideoError(null);
    const v = videoRef.current;
    if (!v) return;
    v.volume = Math.max(0, Math.min(1, remoteVolume));
    setVolume(v.volume);
    if (autoPlay) {
      v.play()
        .then(() => setIsPlaying(true))
        .catch(() => {
          // Browsers may block unmuted autoplay until user gesture; retry muted on public display if needed
          if (isPublicDisplay) {
            v.muted = true;
            setIsMuted(true);
            v.play().then(() => setIsPlaying(true)).catch(() => setIsPlaying(false));
          }
        });
    }
  }, [src, autoPlay, isPublicDisplay]);

  // Apply remote volume changes in real time
  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    const clamped = Math.max(0, Math.min(1, remoteVolume));
    v.volume = clamped;
    setVolume(clamped);
    if (clamped > 0 && v.muted) {
      v.muted = false;
      setIsMuted(false);
    }
  }, [remoteVolume]);

  // Execute incoming remote commands from /remote
  useEffect(() => {
    if (remoteCommandSeq === lastSeqRef.current) return;
    lastSeqRef.current = remoteCommandSeq;
    const v = videoRef.current;
    if (!v) return;

    if (remoteCommand === 'play') {
      v.play().then(() => setIsPlaying(true)).catch(() => setIsPlaying(false));
    } else if (remoteCommand === 'pause') {
      v.pause();
      setIsPlaying(false);
    } else if (remoteCommand === 'restart') {
      v.currentTime = 0;
      v.play().then(() => setIsPlaying(true)).catch(() => setIsPlaying(false));
    } else if (remoteCommand === 'stop') {
      v.pause();
      v.currentTime = 0;
      setIsPlaying(false);
      onVideoEnded?.();
    }
  }, [remoteCommand, remoteCommandSeq, onVideoEnded]);

  const togglePlay = () => {
    const v = videoRef.current;
    if (!v) return;
    if (v.paused) {
      v.play().then(() => setIsPlaying(true)).catch(() => setIsPlaying(false));
    } else {
      v.pause();
      setIsPlaying(false);
    }
  };

  const handleRestart = () => {
    const v = videoRef.current;
    if (!v) return;
    v.currentTime = 0;
    v.play().then(() => setIsPlaying(true)).catch(() => setIsPlaying(false));
  };

  const handleStopAndReturn = () => {
    const v = videoRef.current;
    if (v) {
      v.pause();
      v.currentTime = 0;
    }
    setIsPlaying(false);
    onVideoEnded?.();
  };

  const handleSeek = (e: React.ChangeEvent<HTMLInputElement>) => {
    const v = videoRef.current;
    if (!v) return;
    const nextTime = Number(e.target.value);
    v.currentTime = nextTime;
    setCurrentTime(nextTime);
  };

  const handleVolumeChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const v = videoRef.current;
    if (!v) return;
    const nextVol = Number(e.target.value);
    v.volume = nextVol;
    v.muted = nextVol === 0;
    setVolume(nextVol);
    setIsMuted(nextVol === 0);
  };

  const toggleMute = () => {
    const v = videoRef.current;
    if (!v) return;
    v.muted = !v.muted;
    setIsMuted(v.muted);
  };

  const requestVideoFullscreen = () => {
    const v = videoRef.current;
    if (v?.requestFullscreen) {
      v.requestFullscreen().catch(() => undefined);
    }
  };

  return (
    <div className="relative w-full h-full bg-black flex items-center justify-center group overflow-hidden">
      {videoError ? (
        <div className="text-center px-6 py-8 max-w-md">
          <p className="text-sm font-medium text-amber-300">No se pudo reproducir el video</p>
          <p className="mt-1 text-xs text-slate-400">{videoError}</p>
        </div>
      ) : (
        <video
          ref={videoRef}
          src={src}
          playsInline
          disableRemotePlayback={isPublicDisplay}
          onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
          onLoadedMetadata={(e) => setDuration(e.currentTarget.duration)}
          onPlay={() => setIsPlaying(true)}
          onPause={() => setIsPlaying(false)}
          onEnded={() => {
            setIsPlaying(false);
            onVideoEnded?.();
          }}
          onError={() =>
            setVideoError('Verifica que el archivo o enlace multimedia sea MP4/WebM compatible.')
          }
          className="w-full h-full object-contain bg-black"
        />
      )}

      {/* Controls: hidden on public display unless user explicitly hovers mouse */}
      <div
        className={`absolute inset-x-0 bottom-0 p-4 bg-gradient-to-t from-black/90 via-black/55 to-transparent transition-opacity duration-200 ${
          isPublicDisplay ? 'opacity-0 group-hover:opacity-100' : 'opacity-100'
        }`}
      >
        <div className="space-y-2">
          <input
            type="range"
            min={0}
            max={duration || 100}
            step={0.1}
            value={currentTime}
            onChange={handleSeek}
            aria-label="Progreso del video"
            className="w-full accent-[#D4AF37] h-1.5 cursor-pointer"
          />
          <div className="flex items-center justify-between gap-3 text-white">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={togglePlay}
                className="p-2 rounded-lg bg-white/10 hover:bg-white/20 transition-colors"
                aria-label={isPlaying ? 'Pausar video' : 'Reproducir video'}
              >
                {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
              </button>
              <button
                type="button"
                onClick={handleRestart}
                className="p-2 rounded-lg bg-white/10 hover:bg-white/20 transition-colors"
                aria-label="Reiniciar video"
              >
                <RotateCcw className="w-4 h-4" />
              </button>
              {onVideoEnded && (
                <button
                  type="button"
                  onClick={handleStopAndReturn}
                  className="px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-medium flex items-center gap-1.5 whitespace-nowrap"
                >
                  <Square className="w-3.5 h-3.5" />
                  <span>Volver</span>
                </button>
              )}
              <span className="text-xs font-mono-ui text-slate-300 ml-1">
                {formatTime(currentTime)} / {formatTime(duration)}
              </span>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={toggleMute}
                className="p-2 rounded-lg bg-white/10 hover:bg-white/20 transition-colors"
                aria-label={isMuted ? 'Activar sonido' : 'Silenciar'}
              >
                {isMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
              </button>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={isMuted ? 0 : volume}
                onChange={handleVolumeChange}
                aria-label="Volumen"
                className="w-20 accent-[#D4AF37] h-1.5 cursor-pointer"
              />
              {!isPublicDisplay && (
                <button
                  type="button"
                  onClick={requestVideoFullscreen}
                  className="p-2 rounded-lg bg-white/10 hover:bg-white/20 transition-colors"
                  aria-label="Pantalla completa"
                >
                  <Maximize2 className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
