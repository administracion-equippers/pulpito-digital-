import React, { useRef, useState } from 'react';
import { deleteObject, getDownloadURL, ref, uploadBytesResumable } from 'firebase/storage';
import { deleteDoc, doc, serverTimestamp, setDoc } from 'firebase/firestore';
import {
  Film,
  FolderPlus,
  Image as ImageIcon,
  Link2,
  Plus,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { VideoPlayer } from '../components/VideoPlayer';
import { db, generateSafeId, handleFirestoreError, OperationType, storage } from '../firebase';
import { BUILTIN_LIBRARY_ASSETS, MediaFolder, MediaItem } from '../types';

interface MediaLibraryModuleProps {
  ownerId: string;
  folders: MediaFolder[];
  items: MediaItem[];
  hasActivePresentation: boolean;
  onInsertIntoSlide: (item: MediaItem) => Promise<void>;
}

const CATEGORIES = [
  'Todas',
  'Fondos',
  'Ilustraciones bíblicas',
  'Paisajes',
  'Videos',
  'Imágenes IA',
  'Material audiovisual',
];

export const MediaLibraryModule: React.FC<MediaLibraryModuleProps> = ({
  ownerId,
  folders,
  items,
  hasActivePresentation,
  onInsertIntoSlide,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [selectedCategory, setSelectedCategory] = useState('Todas');
  const [selectedFolderId, setSelectedFolderId] = useState('');
  const [search, setSearch] = useState('');
  const [uploadCategory, setUploadCategory] = useState('Material audiovisual');
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [storageError, setStorageError] = useState<string | null>(null);

  const [newFolderName, setNewFolderName] = useState('');
  const [showFolderInput, setShowFolderInput] = useState(false);

  const [showUrlModal, setShowUrlModal] = useState(false);
  const [externalName, setExternalName] = useState('');
  const [externalUrl, setExternalUrl] = useState('');
  const [externalType, setExternalType] = useState<'image' | 'video'>('video');

  const [previewItem, setPreviewItem] = useState<MediaItem | null>(null);
  const [insertedToast, setInsertedToast] = useState<string | null>(null);

  const allItems: MediaItem[] = [
    ...items,
    ...BUILTIN_LIBRARY_ASSETS.map((a) => ({ ...a, ownerId: 'builtin', createdAt: null })),
  ];

  const filtered = allItems.filter((item) => {
    if (selectedCategory !== 'Todas' && item.category !== selectedCategory) return false;
    if (selectedFolderId && item.folderId !== selectedFolderId) return false;
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      item.name.toLowerCase().includes(q) ||
      item.category.toLowerCase().includes(q)
    );
  });

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setStorageError(null);

    const isVideo = file.type.startsWith('video/');
    const isImage = file.type.startsWith('image/');
    if (!isVideo && !isImage) {
      setStorageError('Selecciona un archivo de imagen (JPG, PNG, WebP) o video (MP4, WebM).');
      return;
    }

    const mediaId = generateSafeId('med');
    const cleanName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
    const storagePath = `users/${ownerId}/media/${mediaId}_${cleanName}`;
    const storageRef = ref(storage, storagePath);

    try {
      setUploadProgress(1);
      const task = uploadBytesResumable(storageRef, file);

      await new Promise<void>((resolve, reject) => {
        task.on(
          'state_changed',
          (snapshot) => {
            const pct = Math.round((snapshot.bytesTransferred / snapshot.totalBytes) * 100);
            setUploadProgress(pct);
          },
          (err) => reject(err),
          () => resolve()
        );
      });

      const downloadUrl = await getDownloadURL(storageRef);

      await setDoc(doc(db, 'mediaItems', mediaId), {
        id: mediaId,
        ownerId,
        folderId: selectedFolderId,
        name: file.name.slice(0, 200),
        category: isVideo ? 'Videos' : uploadCategory,
        mediaType: isVideo ? 'video' : 'image',
        storagePath,
        downloadUrl,
        mimeType: file.type || (isVideo ? 'video/mp4' : 'image/jpeg'),
        sizeBytes: file.size,
        source: 'upload',
        createdAt: serverTimestamp(),
      });
      setUploadProgress(null);
    } catch (err) {
      setUploadProgress(null);
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('storage/unauthorized') || msg.includes('storage/')) {
        setStorageError(
          `Firebase Storage rechazó la carga (${msg}). Asegúrate de activar Firebase Storage en tu proyecto y configurar sus reglas en la consola de Firebase (ver Configuración > Guía de Storage). Mientras tanto también puedes agregar enlaces multimedia autorizados.`
        );
      } else {
        setStorageError(`No se pudo subir el archivo: ${msg}`);
      }
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleCreateFolder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newFolderName.trim()) return;
    const id = generateSafeId('fld');
    try {
      await setDoc(doc(db, 'mediaFolders', id), {
        id,
        ownerId,
        name: newFolderName.trim().slice(0, 100),
        category: selectedCategory === 'Todas' ? 'General' : selectedCategory,
        createdAt: serverTimestamp(),
      });
      setNewFolderName('');
      setShowFolderInput(false);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `mediaFolders/${id}`);
    }
  };

  const handleAddExternalUrl = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!externalName.trim() || !externalUrl.trim()) return;
    const id = generateSafeId('med');
    try {
      await setDoc(doc(db, 'mediaItems', id), {
        id,
        ownerId,
        folderId: selectedFolderId,
        name: externalName.trim().slice(0, 200),
        category: externalType === 'video' ? 'Videos' : uploadCategory,
        mediaType: externalType,
        storagePath: '',
        downloadUrl: externalUrl.trim().slice(0, 2000),
        mimeType: externalType === 'video' ? 'video/mp4' : 'image/jpeg',
        sizeBytes: 0,
        source: 'url',
        createdAt: serverTimestamp(),
      });
      setExternalName('');
      setExternalUrl('');
      setShowUrlModal(false);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `mediaItems/${id}`);
    }
  };

  const handleDeleteItem = async (item: MediaItem) => {
    if (item.source === 'library') return;
    try {
      if (item.storagePath) {
        await deleteObject(ref(storage, item.storagePath)).catch(() => undefined);
      }
      await deleteDoc(doc(db, 'mediaItems', item.id));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `mediaItems/${item.id}`);
    }
  };

  const handleInsert = async (item: MediaItem) => {
    await onInsertIntoSlide(item);
    setInsertedToast(`"${item.name}" agregado a tu presentación.`);
    window.setTimeout(() => setInsertedToast(null), 3000);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-semibold text-white">
            Biblioteca Multimedia
          </h1>
          <p className="text-sm text-slate-400 mt-0.5">
            Sube fotografías y videos desde tu iPhone o computador a Firebase Storage y reutilízalos en cualquier prédica.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*,video/*"
            onChange={handleFileUpload}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="min-h-[44px] px-4 rounded-xl bg-[#D4AF37] text-[#0B0D11] text-xs font-semibold flex items-center gap-2 hover:bg-[#E5C158] whitespace-nowrap"
          >
            <Upload className="w-4 h-4" />
            <span>Subir foto o video</span>
          </button>
          <button
            type="button"
            onClick={() => setShowUrlModal(true)}
            className="min-h-[44px] px-4 rounded-xl bg-white/8 hover:bg-white/15 border border-white/10 text-xs font-medium text-white flex items-center gap-2 whitespace-nowrap"
          >
            <Link2 className="w-4 h-4 text-[#D4AF37]" />
            <span>Enlace multimedia</span>
          </button>
          <button
            type="button"
            onClick={() => setShowFolderInput((p) => !p)}
            className="min-h-[44px] px-3.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-medium text-slate-200 flex items-center gap-1.5 whitespace-nowrap"
          >
            <FolderPlus className="w-4 h-4" />
            <span>Nueva carpeta</span>
          </button>
        </div>
      </div>

      {uploadProgress !== null && (
        <div className="bg-[#12161E] border border-[#D4AF37]/40 rounded-xl p-4 space-y-2">
          <div className="flex items-center justify-between text-xs text-slate-200">
            <span>Subiendo archivo a Firebase Storage...</span>
            <span className="font-mono-ui">{uploadProgress}%</span>
          </div>
          <div className="w-full h-2 rounded-full bg-white/10 overflow-hidden">
            <div
              className="h-full bg-[#D4AF37] transition-all"
              style={{ width: `${uploadProgress}%` }}
            />
          </div>
        </div>
      )}

      {storageError && (
        <div className="bg-amber-500/10 border border-amber-500/35 rounded-xl p-4 text-xs text-amber-200 leading-relaxed">
          {storageError}
        </div>
      )}

      {insertedToast && (
        <div className="bg-emerald-500/15 border border-emerald-500/35 rounded-xl px-4 py-3 text-xs text-emerald-200">
          {insertedToast}
        </div>
      )}

      {showFolderInput && (
        <form
          onSubmit={handleCreateFolder}
          className="flex items-center gap-2 bg-[#12161E] border border-white/10 rounded-xl p-3"
        >
          <input
            type="text"
            value={newFolderName}
            onChange={(e) => setNewFolderName(e.target.value)}
            placeholder="Nombre de la carpeta (ej. Semana Santa, Serie Salmos)..."
            className="flex-1 px-3 py-2 rounded-lg bg-[#0B0D11] border border-white/10 text-sm text-white focus:outline-none focus:border-[#D4AF37]"
          />
          <button
            type="submit"
            className="px-4 py-2 rounded-lg bg-[#D4AF37] text-[#0B0D11] text-xs font-semibold"
          >
            Crear
          </button>
        </form>
      )}

      {/* Search, Folders & Category Tabs */}
      <div className="bg-[#12161E] border border-white/10 rounded-2xl p-4 space-y-4">
        <div className="flex flex-col md:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar archivo por nombre o categoría..."
              className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-[#0B0D11] border border-white/10 text-sm text-white focus:outline-none focus:border-[#D4AF37]"
            />
          </div>
          <select
            value={uploadCategory}
            onChange={(e) => setUploadCategory(e.target.value)}
            aria-label="Categoría para nuevas cargas"
            className="px-3.5 py-2.5 rounded-xl bg-[#0B0D11] border border-white/10 text-xs text-slate-200"
          >
            {CATEGORIES.filter((c) => c !== 'Todas').map((cat) => (
              <option key={cat} value={cat}>
                Categoría al subir: {cat}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {CATEGORIES.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setSelectedCategory(cat)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                selectedCategory === cat
                  ? 'bg-[#D4AF37] text-[#0B0D11]'
                  : 'bg-[#0B0D11] text-slate-300 hover:text-white border border-white/10'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>

        {folders.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-white/10">
            <button
              type="button"
              onClick={() => setSelectedFolderId('')}
              className={`px-3 py-1.5 rounded-lg text-xs ${
                selectedFolderId === ''
                  ? 'bg-white/15 text-white font-semibold'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              Todas las carpetas
            </button>
            {folders.map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setSelectedFolderId(f.id)}
                className={`px-3 py-1.5 rounded-lg text-xs ${
                  selectedFolderId === f.id
                    ? 'bg-white/15 text-[#E5C158] font-semibold'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {f.name}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Media Grid */}
      {filtered.length === 0 ? (
        <div className="bg-[#12161E] border border-white/10 rounded-2xl p-12 text-center space-y-2">
          <ImageIcon className="w-9 h-9 text-[#D4AF37]/50 mx-auto" />
          <p className="text-sm text-slate-300">No hay recursos multimedia en esta vista.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {filtered.map((item) => (
            <div
              key={item.id}
              className="bg-[#12161E] border border-white/10 rounded-2xl overflow-hidden flex flex-col"
            >
              <button
                type="button"
                onClick={() => setPreviewItem(item)}
                className="aspect-video bg-black relative overflow-hidden group text-left"
              >
                {item.mediaType === 'video' ? (
                  <div className="w-full h-full flex flex-col items-center justify-center bg-[#0B0D11]">
                    <Film className="w-9 h-9 text-[#D4AF37] mb-1" />
                    <span className="text-xs text-slate-400">Previsualizar video</span>
                  </div>
                ) : (
                  <img
                    src={item.downloadUrl}
                    alt={item.name}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                  />
                )}
              </button>

              <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                <div>
                  <p className="text-sm font-semibold text-white truncate">{item.name}</p>
                  <p className="text-xs text-slate-400 mt-0.5">
                    {item.category} · {item.mediaType === 'video' ? 'Video' : 'Imagen'}
                  </p>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => handleInsert(item)}
                    className="flex-1 min-h-[38px] px-3 rounded-lg bg-[#D4AF37]/15 hover:bg-[#D4AF37]/25 border border-[#D4AF37]/30 text-xs font-semibold text-[#E5C158] flex items-center justify-center gap-1.5"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>
                      {hasActivePresentation ? 'Usar en diapositiva' : 'Agregar a nueva diap.'}
                    </span>
                  </button>
                  {item.source !== 'library' && (
                    <button
                      type="button"
                      onClick={() => handleDeleteItem(item)}
                      className="min-h-[38px] px-2.5 rounded-lg bg-red-500/10 hover:bg-red-500/20 text-red-300"
                      aria-label="Eliminar archivo"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* External URL Modal */}
      {showUrlModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4">
          <form
            onSubmit={handleAddExternalUrl}
            className="w-full max-w-md bg-[#12161E] border border-white/12 rounded-2xl p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-2xl font-semibold text-white">
                Agregar enlace multimedia autorizado
              </h3>
              <button
                type="button"
                onClick={() => setShowUrlModal(false)}
                className="p-2 text-slate-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">Nombre del recurso</label>
              <input
                type="text"
                required
                value={externalName}
                onChange={(e) => setExternalName(e.target.value)}
                placeholder="Ej. Video introductorio del congreso"
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#0B0D11] border border-white/10 text-sm text-white"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">Tipo</label>
              <select
                value={externalType}
                onChange={(e) => setExternalType(e.target.value as 'image' | 'video')}
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#0B0D11] border border-white/10 text-sm text-white"
              >
                <option value="video">Video (MP4 / WebM)</option>
                <option value="image">Fotografía / Imagen</option>
              </select>
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">Dirección URL directa</label>
              <input
                type="url"
                required
                value={externalUrl}
                onChange={(e) => setExternalUrl(e.target.value)}
                placeholder="https://..."
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#0B0D11] border border-white/10 text-sm text-white"
              />
            </div>
            <button
              type="submit"
              className="w-full min-h-[44px] rounded-xl bg-[#D4AF37] text-[#0B0D11] text-sm font-semibold hover:bg-[#E5C158]"
            >
              Guardar en biblioteca
            </button>
          </form>
        </div>
      )}

      {/* Preview Modal */}
      {previewItem && (
        <div
          className="fixed inset-0 z-50 bg-black/90 flex items-center justify-center p-4"
          onClick={() => setPreviewItem(null)}
        >
          <div
            className="w-full max-w-4xl bg-[#12161E] border border-white/15 rounded-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-4 py-3 border-b border-white/10">
              <p className="text-sm font-semibold text-white truncate">{previewItem.name}</p>
              <button
                type="button"
                onClick={() => setPreviewItem(null)}
                className="p-1.5 text-slate-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="aspect-video bg-black">
              {previewItem.mediaType === 'video' ? (
                <VideoPlayer src={previewItem.downloadUrl} autoPlay={false} />
              ) : (
                <img
                  src={previewItem.downloadUrl}
                  alt={previewItem.name}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-contain"
                />
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
