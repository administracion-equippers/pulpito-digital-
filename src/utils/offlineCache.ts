import { Presentation, Slide, SlideSummary } from '../types';

const DB_NAME = 'pulpito-digital-offline-v1';
const DB_VERSION = 1;

export interface CachedPresentationBundle {
  presentationId: string;
  presentation: Presentation;
  slides: Slide[];
  cachedAt: string;
  mediaCount: number;
}

export interface PendingSyncMutation {
  id: string;
  presentationId: string;
  type: 'presentation_update' | 'slide_update';
  payload: Record<string, unknown>;
  slideId?: string;
  createdAt: string;
}

function openOfflineDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains('presentations')) {
        db.createObjectStore('presentations', { keyPath: 'presentationId' });
      }
      if (!db.objectStoreNames.contains('mediaBlobs')) {
        db.createObjectStore('mediaBlobs', { keyPath: 'url' });
      }
      if (!db.objectStoreNames.contains('pendingSync')) {
        db.createObjectStore('pendingSync', { keyPath: 'id' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function cachePresentationBundle(
  presentation: Presentation,
  slides: Slide[],
  onProgress?: (msg: string) => void
): Promise<CachedPresentationBundle> {
  const urls = new Set<string>();
  for (const s of slides) {
    if (s.mediaUrl) urls.add(s.mediaUrl);
    if (s.backgroundImageUrl) urls.add(s.backgroundImageUrl);
  }

  let cachedMedia = 0;
  const db = await openOfflineDB();

  for (const url of urls) {
    try {
      onProgress?.(`Descargando recurso ${cachedMedia + 1} de ${urls.size}...`);
      const response = await fetch(url);
      if (response.ok) {
        const blob = await response.blob();
        await new Promise<void>((resolve, reject) => {
          const tx = db.transaction('mediaBlobs', 'readwrite');
          tx.objectStore('mediaBlobs').put({
            url,
            blob,
            mimeType: blob.type,
            cachedAt: new Date().toISOString(),
          });
          tx.oncomplete = () => resolve();
          tx.onerror = () => reject(tx.error);
        });
        cachedMedia += 1;
      }
    } catch {
      // Skip unfetchable cross-origin streams while keeping metadata
    }
  }

  const bundle: CachedPresentationBundle = {
    presentationId: presentation.id,
    presentation,
    slides,
    cachedAt: new Date().toISOString(),
    mediaCount: cachedMedia,
  };

  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction('presentations', 'readwrite');
    tx.objectStore('presentations').put(bundle);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });

  db.close();
  return bundle;
}

export async function getCachedPresentation(
  presentationId: string
): Promise<CachedPresentationBundle | null> {
  const db = await openOfflineDB();
  const result = await new Promise<CachedPresentationBundle | null>((resolve, reject) => {
    const tx = db.transaction('presentations', 'readonly');
    const req = tx.objectStore('presentations').get(presentationId);
    req.onsuccess = () => resolve((req.result as CachedPresentationBundle) || null);
    req.onerror = () => reject(req.error);
  });
  db.close();
  return result;
}

export async function listCachedPresentations(): Promise<CachedPresentationBundle[]> {
  const db = await openOfflineDB();
  const result = await new Promise<CachedPresentationBundle[]>((resolve, reject) => {
    const tx = db.transaction('presentations', 'readonly');
    const req = tx.objectStore('presentations').getAll();
    req.onsuccess = () => resolve((req.result as CachedPresentationBundle[]) || []);
    req.onerror = () => reject(req.error);
  });
  db.close();
  return result;
}

export async function removeCachedPresentation(presentationId: string): Promise<void> {
  const db = await openOfflineDB();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction('presentations', 'readwrite');
    tx.objectStore('presentations').delete(presentationId);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}

export async function getCachedMediaObjectUrl(url: string): Promise<string | null> {
  if (!url) return null;
  try {
    const db = await openOfflineDB();
    const record = await new Promise<{ blob?: Blob } | null>((resolve, reject) => {
      const tx = db.transaction('mediaBlobs', 'readonly');
      const req = tx.objectStore('mediaBlobs').get(url);
      req.onsuccess = () => resolve((req.result as { blob?: Blob }) || null);
      req.onerror = () => reject(req.error);
    });
    db.close();
    if (record?.blob) {
      return URL.createObjectURL(record.blob);
    }
    return null;
  } catch {
    return null;
  }
}

export async function resolveSlideListWithOfflineMedia(
  slides: SlideSummary[]
): Promise<SlideSummary[]> {
  return Promise.all(
    slides.map(async (slide) => {
      const next = { ...slide };
      if (!navigator.onLine) {
        if (slide.mediaUrl) {
          const cached = await getCachedMediaObjectUrl(slide.mediaUrl);
          if (cached) next.mediaUrl = cached;
        }
        if (slide.backgroundImageUrl) {
          const cachedBg = await getCachedMediaObjectUrl(slide.backgroundImageUrl);
          if (cachedBg) next.backgroundImageUrl = cachedBg;
        }
      }
      return next;
    })
  );
}

export async function queuePendingSync(mutation: PendingSyncMutation): Promise<void> {
  const db = await openOfflineDB();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction('pendingSync', 'readwrite');
    tx.objectStore('pendingSync').put(mutation);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}

export async function getPendingSyncMutations(): Promise<PendingSyncMutation[]> {
  const db = await openOfflineDB();
  const items = await new Promise<PendingSyncMutation[]>((resolve, reject) => {
    const tx = db.transaction('pendingSync', 'readonly');
    const req = tx.objectStore('pendingSync').getAll();
    req.onsuccess = () => resolve((req.result as PendingSyncMutation[]) || []);
    req.onerror = () => reject(req.error);
  });
  db.close();
  return items;
}

export async function clearPendingSyncMutation(id: string): Promise<void> {
  const db = await openOfflineDB();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction('pendingSync', 'readwrite');
    tx.objectStore('pendingSync').delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}
