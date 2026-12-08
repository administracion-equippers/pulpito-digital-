import React, { useState } from 'react';
import { User } from 'firebase/auth';
import { HardDrive, LogOut, ShieldCheck, Trash2, Wifi, WifiOff } from 'lucide-react';
import { PWAInstallButton } from '../components/PWAInstallButton';
import { BIBLE_TRANSLATIONS } from '../data/bibleData';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import { CachedPresentationBundle } from '../utils/offlineCache';

interface SettingsModuleProps {
  user: User;
  defaultTranslation: string;
  preferredTheme: string;
  cachedBundles: CachedPresentationBundle[];
  onSavePreferences: (translation: string, theme: string) => Promise<void>;
  onRemoveCached: (presentationId: string) => Promise<void>;
  onSignOut: () => Promise<void>;
}

const STORAGE_RULES_SNIPPET = `rules_version = '2';
service firebase.storage {
  match /b/{bucket}/o {
    match /users/{userId}/media/{allPaths=**} {
      allow read: if request.auth != null;
      allow write: if request.auth != null && request.auth.uid == userId
                   && request.resource.size < 250 * 1024 * 1024;
    }
  }
}`;

export const SettingsModule: React.FC<SettingsModuleProps> = ({
  user,
  defaultTranslation,
  preferredTheme,
  cachedBundles,
  onSavePreferences,
  onRemoveCached,
  onSignOut,
}) => {
  const isOnline = useOnlineStatus();
  const [translation, setTranslation] = useState(defaultTranslation);
  const [theme, setTheme] = useState(preferredTheme);
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState(false);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSavedMsg(false);
    try {
      await onSavePreferences(translation, theme);
      setSavedMsg(true);
      window.setTimeout(() => setSavedMsg(false), 2500);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h1 className="font-display text-3xl font-semibold text-white">Configuración</h1>
        <p className="text-sm text-slate-400 mt-0.5">
          Administra tu cuenta, preferencias bíblicas, caché sin internet e instalación PWA.
        </p>
      </div>

      {/* Account & Connectivity */}
      <div className="bg-[#12161E] border border-white/10 rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          {user.photoURL ? (
            <img
              src={user.photoURL}
              alt={user.displayName || 'Predicador'}
              referrerPolicy="no-referrer"
              className="w-12 h-12 rounded-full border border-[#D4AF37]/40 object-cover"
            />
          ) : (
            <div className="w-12 h-12 rounded-full bg-[#D4AF37]/20 flex items-center justify-center text-[#E5C158] font-bold">
              {(user.displayName || user.email || 'P')[0]}
            </div>
          )}
          <div>
            <p className="text-base font-semibold text-white">
              {user.displayName || 'Cuenta del Predicador'}
            </p>
            <p className="text-xs text-slate-400">{user.email}</p>
            <p className="text-xs mt-1 flex items-center gap-1.5">
              {isOnline ? (
                <>
                  <Wifi className="w-3.5 h-3.5 text-emerald-400" />
                  <span className="text-emerald-300">Conectado y sincronizando en tiempo real</span>
                </>
              ) : (
                <>
                  <WifiOff className="w-3.5 h-3.5 text-amber-400" />
                  <span className="text-amber-300">Sin conexión — Modo local activo</span>
                </>
              )}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <PWAInstallButton />
          <button
            type="button"
            onClick={onSignOut}
            className="min-h-[40px] px-4 rounded-xl bg-white/8 hover:bg-white/15 border border-white/10 text-xs font-medium text-slate-200 flex items-center gap-1.5"
          >
            <LogOut className="w-4 h-4" />
            <span>Cerrar sesión</span>
          </button>
        </div>
      </div>

      {/* Preferences */}
      <form
        onSubmit={handleSave}
        className="bg-[#12161E] border border-white/10 rounded-2xl p-5 space-y-4"
      >
        <h2 className="text-base font-semibold text-white">Preferencias de Estudio y Diapositivas</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs text-slate-400 mb-1.5">
              Traducción bíblica predeterminada
            </label>
            <select
              value={translation}
              onChange={(e) => setTranslation(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#0B0D11] border border-white/10 text-sm text-white"
            >
              {BIBLE_TRANSLATIONS.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs text-slate-400 mb-1.5">
              Estilo visual predeterminado en nuevas diapositivas
            </label>
            <select
              value={theme}
              onChange={(e) => setTheme(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#0B0D11] border border-white/10 text-sm text-white"
            >
              <option value="obsidian-gold">Obsidiana y Dorado</option>
              <option value="navy-ivory">Azul Oscuro y Marfil</option>
              <option value="graphite-clean">Grafito Minimalista</option>
            </select>
          </div>
        </div>
        <div className="flex items-center gap-3">
          <button
            type="submit"
            disabled={saving}
            className="min-h-[40px] px-5 rounded-xl bg-[#D4AF37] hover:bg-[#E5C158] text-[#0B0D11] text-xs font-semibold"
          >
            {saving ? 'Guardando...' : 'Guardar preferencias'}
          </button>
          {savedMsg && <span className="text-xs text-emerald-300">Preferencias actualizadas.</span>}
        </div>
      </form>

      {/* Offline Cache */}
      <div className="bg-[#12161E] border border-white/10 rounded-2xl p-5 space-y-4">
        <div className="flex items-center gap-2">
          <HardDrive className="w-4 h-4 text-[#D4AF37]" />
          <h2 className="text-base font-semibold text-white">
            Presentaciones descargadas para modo sin internet ({cachedBundles.length})
          </h2>
        </div>
        {cachedBundles.length === 0 ? (
          <p className="text-xs text-slate-400">
            Aún no has descargado presentaciones localmente. Usa el botón “Guardar offline” en tus prédicas o en Proyección en Pantalla antes de ir a un lugar sin conexión.
          </p>
        ) : (
          <div className="divide-y divide-white/8">
            {cachedBundles.map((b) => (
              <div key={b.presentationId} className="py-3 flex items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-medium text-white">{b.presentation.title}</p>
                  <p className="text-xs text-slate-400">
                    {b.slides.length} diapositivas · {b.mediaCount} archivos multimedia en caché
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onRemoveCached(b.presentationId)}
                  className="p-2 rounded-lg text-slate-400 hover:text-red-400 hover:bg-white/5"
                  aria-label="Eliminar de caché local"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Honest External Firebase Storage Guide */}
      <div className="bg-[#12161E] border border-white/10 rounded-2xl p-5 space-y-3">
        <div className="flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 text-[#D4AF37]" />
          <h2 className="text-base font-semibold text-white">
            Configuración de Firebase Storage (para subida de archivos)
          </h2>
        </div>
        <p className="text-xs text-slate-400 leading-relaxed">
          Las reglas de Cloud Firestore ya se desplegaron automáticamente en tu proyecto. Si al subir fotografías o videos en Biblioteca Multimedia ves un error de permisos en Storage, habilita Firebase Storage en tu consola de Firebase y aplica estas reglas en la pestaña <strong className="text-slate-200">Storage &gt; Rules</strong>:
        </p>
        <pre className="p-3.5 rounded-xl bg-[#0B0D11] border border-white/10 text-xs font-mono-ui text-slate-300 overflow-x-auto">
          {STORAGE_RULES_SNIPPET}
        </pre>
      </div>
    </div>
  );
};
