import React from 'react';
import {
  BookOpen,
  FolderOpen,
  Layers,
  Mic,
  Monitor,
  Plus,
  Presentation as PresentationIcon,
  Smartphone,
  Wand2,
} from 'lucide-react';
import { AppModule, Presentation } from '../types';

interface HomeModuleProps {
  displayName: string;
  presentations: Presentation[];
  mediaCount: number;
  offlineCount: number;
  onNavigate: (mod: AppModule) => void;
  onCreatePresentation: (kind: 'sermon' | 'conference') => Promise<string>;
  onSelectPresentationAndEdit: (id: string) => void;
}

export const HomeModule: React.FC<HomeModuleProps> = ({
  displayName,
  presentations,
  mediaCount,
  offlineCount,
  onNavigate,
  onCreatePresentation,
  onSelectPresentationAndEdit,
}) => {
  const sermonCount = presentations.filter((p) => p.kind === 'sermon').length;
  const conferenceCount = presentations.filter((p) => p.kind === 'conference').length;

  return (
    <div className="space-y-8">
      {/* Sanctuary Hero */}
      <section className="relative rounded-2xl overflow-hidden border border-white/10 bg-[#12161E]">
        <div className="grid grid-cols-1 lg:grid-cols-12 items-stretch">
          <div className="lg:col-span-7 p-7 sm:p-10 flex flex-col justify-between gap-6">
            <div className="space-y-3">
              <p className="text-xs font-mono-ui uppercase tracking-[0.2em] text-[#E5C158]">
                Estudio y Proyección Pastoral
              </p>
              <h1 className="font-display text-4xl sm:text-5xl font-semibold text-white leading-tight text-balance">
                Bienvenido, {displayName || 'Predicador'}
              </h1>
              <p className="text-sm sm:text-base text-slate-300 leading-relaxed max-w-xl">
                Prepara tus mensajes bíblicos, diseña diapositivas panorámicas 16:9 y controla la proyección en tiempo real desde tu teléfono mediante código QR.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => onCreatePresentation('sermon')}
                className="min-h-[46px] px-5 rounded-xl bg-[#D4AF37] hover:bg-[#E5C158] text-[#0B0D11] text-sm font-semibold flex items-center gap-2 transition-colors whitespace-nowrap"
              >
                <Plus className="w-4 h-4" />
                <span>Nueva prédica</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('projection')}
                className="min-h-[46px] px-5 rounded-xl bg-white/10 hover:bg-white/15 border border-white/10 text-sm font-medium text-white flex items-center gap-2 transition-colors whitespace-nowrap"
              >
                <Monitor className="w-4 h-4 text-[#D4AF37]" />
                <span>Iniciar proyección</span>
              </button>
            </div>
          </div>

          <div className="lg:col-span-5 relative min-h-[220px] lg:min-h-[320px] bg-[#0B0D11]">
            <img
              src="/src/assets/images/hero_pulpit_sanctuary_1796740974922.jpg"
              alt="Auditorio y púlpito minimalista"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-t lg:bg-gradient-to-r from-[#12161E] via-[#12161E]/35 to-transparent" />
          </div>
        </div>
      </section>

      {/* Real Workspace Summary Metrics */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <button
          type="button"
          onClick={() => onNavigate('sermons')}
          className="text-left p-5 rounded-2xl bg-[#12161E] border border-white/10 hover:border-[#D4AF37]/40 transition-colors"
        >
          <p className="text-xs text-slate-400">Prédicas guardadas</p>
          <p className="font-mono-ui text-3xl font-semibold text-white mt-2">{sermonCount}</p>
        </button>
        <button
          type="button"
          onClick={() => onNavigate('conferences')}
          className="text-left p-5 rounded-2xl bg-[#12161E] border border-white/10 hover:border-[#D4AF37]/40 transition-colors"
        >
          <p className="text-xs text-slate-400">Conferencias</p>
          <p className="font-mono-ui text-3xl font-semibold text-white mt-2">{conferenceCount}</p>
        </button>
        <button
          type="button"
          onClick={() => onNavigate('media')}
          className="text-left p-5 rounded-2xl bg-[#12161E] border border-white/10 hover:border-[#D4AF37]/40 transition-colors"
        >
          <p className="text-xs text-slate-400">Archivos multimedia</p>
          <p className="font-mono-ui text-3xl font-semibold text-white mt-2">{mediaCount}</p>
        </button>
        <button
          type="button"
          onClick={() => onNavigate('settings')}
          className="text-left p-5 rounded-2xl bg-[#12161E] border border-white/10 hover:border-[#D4AF37]/40 transition-colors"
        >
          <p className="text-xs text-slate-400">Presentaciones offline</p>
          <p className="font-mono-ui text-3xl font-semibold text-white mt-2">{offlineCount}</p>
        </button>
      </section>

      {/* Quick Workflows */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        <button
          type="button"
          onClick={() => onCreatePresentation('conference')}
          className="text-left p-5 rounded-2xl bg-[#12161E] border border-white/10 hover:border-[#D4AF37]/45 transition-colors space-y-2"
        >
          <PresentationIcon className="w-5 h-5 text-[#D4AF37]" />
          <h3 className="text-base font-semibold text-white">Nueva Conferencia</h3>
          <p className="text-xs text-slate-400 leading-relaxed">
            Estructura seminarios, talleres y charlas con diapositivas visuales 16:9.
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('bible')}
          className="text-left p-5 rounded-2xl bg-[#12161E] border border-white/10 hover:border-[#D4AF37]/45 transition-colors space-y-2"
        >
          <BookOpen className="w-5 h-5 text-[#D4AF37]" />
          <h3 className="text-base font-semibold text-white">Biblioteca Bíblica</h3>
          <p className="text-xs text-slate-400 leading-relaxed">
            Busca pasajes, guarda favoritos e insértalos con referencia visible en tus diapositivas.
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('remote')}
          className="text-left p-5 rounded-2xl bg-[#12161E] border border-white/10 hover:border-[#D4AF37]/45 transition-colors space-y-2"
        >
          <Smartphone className="w-5 h-5 text-[#D4AF37]" />
          <h3 className="text-base font-semibold text-white">Modo Predicador</h3>
          <p className="text-xs text-slate-400 leading-relaxed">
            Escanea el código QR desde tu iPhone para avanzar diapositivas y ver tus notas privadas.
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('ai')}
          className="text-left p-5 rounded-2xl bg-[#12161E] border border-white/10 hover:border-[#D4AF37]/45 transition-colors space-y-2"
        >
          <Wand2 className="w-5 h-5 text-[#D4AF37]" />
          <h3 className="text-base font-semibold text-white">Asistente de Estudio IA</h3>
          <p className="text-xs text-slate-400 leading-relaxed">
            Genera bosquejos diferenciando texto bíblico, interpretación y aplicación, o convierte texto en diapositivas.
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('editor')}
          className="text-left p-5 rounded-2xl bg-[#12161E] border border-white/10 hover:border-[#D4AF37]/45 transition-colors space-y-2"
        >
          <Layers className="w-5 h-5 text-[#D4AF37]" />
          <h3 className="text-base font-semibold text-white">Editor de Diapositivas</h3>
          <p className="text-xs text-slate-400 leading-relaxed">
            Personaliza fondos, fotografías, videos, tipografía y orden con arrastrar y soltar.
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('media')}
          className="text-left p-5 rounded-2xl bg-[#12161E] border border-white/10 hover:border-[#D4AF37]/45 transition-colors space-y-2"
        >
          <FolderOpen className="w-5 h-5 text-[#D4AF37]" />
          <h3 className="text-base font-semibold text-white">Biblioteca Multimedia</h3>
          <p className="text-xs text-slate-400 leading-relaxed">
            Organiza tus fotografías, paisajes bíblicos y videos en carpetas reutilizables.
          </p>
        </button>
      </section>

      {/* Recent Presentations */}
      {presentations.length > 0 && (
        <section className="bg-[#12161E] border border-white/10 rounded-2xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-2xl font-semibold text-white">
              Mensajes Recientes
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('sermons')}
              className="text-xs font-medium text-[#E5C158] hover:underline"
            >
              Ver todos
            </button>
          </div>
          <div className="divide-y divide-white/8">
            {presentations.slice(0, 5).map((p) => (
              <div
                key={p.id}
                className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <Mic className="w-4 h-4 text-[#D4AF37] shrink-0" />
                    <p className="text-sm font-semibold text-white truncate">{p.title}</p>
                  </div>
                  <p className="text-xs text-slate-400 mt-1 pl-6">
                    {p.kind === 'sermon' ? 'Prédica' : 'Conferencia'} · {p.date || 'Sin fecha'} ·{' '}
                    {p.mainScripture || p.centralTheme || 'Sin texto asignado'} ·{' '}
                    <span className="font-mono-ui">{p.slideCount} diapositivas</span>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onSelectPresentationAndEdit(p.id)}
                  className="min-h-[38px] px-4 rounded-lg bg-white/8 hover:bg-white/15 text-xs font-semibold text-white whitespace-nowrap self-start sm:self-center"
                >
                  Abrir en editor
                </button>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
};
