import React, { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged, signOut, User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  BookOpen,
  FolderOpen,
  Home,
  Layers,
  Menu,
  Mic,
  Monitor,
  Presentation as PresentationIcon,
  Settings,
  Smartphone,
  Sparkles,
  Wand2,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import {
  CreateWithAIModal,
  StudioGeneratedItem,
  StudioPresentationSummary,
  studioItemToSlideFields,
} from './components/CreateWithAIModal';
import { PWAInstallButton } from './components/PWAInstallButton';
import {
  auth,
  db,
  generateSafeId,
  generateSessionCode,
  generateSessionPin,
  handleFirestoreError,
  OperationType,
  signInWithGoogle,
  testConnection,
} from './firebase';
import { useOnlineStatus } from './hooks/useOnlineStatus';
import { AIAssistantModule } from './modules/AIAssistantModule';
import { BibleLibraryModule } from './modules/BibleLibraryModule';
import { HomeModule } from './modules/HomeModule';
import { MediaLibraryModule } from './modules/MediaLibraryModule';
import { PresentationsModule } from './modules/PresentationsModule';
import { ProjectionManagerModule } from './modules/ProjectionManagerModule';
import { PublicDisplayView } from './modules/PublicDisplayView';
import { RemoteControlView } from './modules/RemoteControlView';
import { SettingsModule } from './modules/SettingsModule';
import { SlideEditorModule } from './modules/SlideEditorModule';
import {
  AppModule,
  BibleCustomVerse,
  BibleFavorite,
  MediaFolder,
  MediaItem,
  Presentation,
  PresentationKind,
  ProjectionSession,
  Slide,
  SlideFontSize,
  SlideSummary,
  SlideTemplate,
  UserProfile,
} from './types';
import {
  CachedPresentationBundle,
  cachePresentationBundle,
  clearPendingSyncMutation,
  getCachedPresentation,
  getPendingSyncMutations,
  listCachedPresentations,
  queuePendingSync,
  removeCachedPresentation,
} from './utils/offlineCache';

const NAV_ITEMS: { id: AppModule; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'home', label: 'Inicio', icon: Home },
  { id: 'sermons', label: 'Mis prédicas', icon: Mic },
  { id: 'conferences', label: 'Mis conferencias', icon: PresentationIcon },
  { id: 'editor', label: 'Editor de presentaciones', icon: Layers },
  { id: 'media', label: 'Biblioteca multimedia', icon: FolderOpen },
  { id: 'bible', label: 'Biblioteca bíblica', icon: BookOpen },
  { id: 'remote', label: 'Predicador', icon: Smartphone },
  { id: 'projection', label: 'Proyección en pantalla', icon: Monitor },
  { id: 'ai', label: 'Asistente de IA', icon: Wand2 },
  { id: 'settings', label: 'Configuración', icon: Settings },
];

function toSlideSummary(s: Slide): SlideSummary {
  return {
    id: s.id,
    order: s.order,
    template: s.template,
    title: s.title || '',
    subtitle: s.subtitle || '',
    body: s.body || '',
    scriptureRef: s.scriptureRef || '',
    scriptureText: s.scriptureText || '',
    mediaUrl: s.mediaUrl || '',
    mediaType: s.mediaType,
    backgroundImageUrl: s.backgroundImageUrl || '',
    backgroundColor: s.backgroundColor || '#0B0D11',
    textColor: s.textColor || '#F8FAFC',
    fontFamily: s.fontFamily || 'sans',
    fontSize: s.fontSize || 'md',
    transition: s.transition || 'fade',
    autoPlayVideo: Boolean(s.autoPlayVideo),
    textPosition:
      s.textPosition ||
      (s.template === 'explanatory_text'
        ? 'middle-left'
        : s.template === 'fullscreen_photo'
        ? 'bottom-left'
        : 'center'),
    textOffsetX: typeof s.textOffsetX === 'number' ? s.textOffsetX : 0,
    textOffsetY: typeof s.textOffsetY === 'number' ? s.textOffsetY : 0,
    design: s.design || {},
  };
}

function getRouteFromLocation(): {
  routeType: 'app' | 'display' | 'remote';
  sessionParam: string;
  pinParam: string;
  initialModule: AppModule;
} {
  const path = window.location.pathname.toLowerCase();
  const params = new URLSearchParams(window.location.search);
  const sessionParam = (params.get('session') || '').toUpperCase();
  const pinParam = params.get('pin') || '';

  if (path.startsWith('/display') || path.startsWith('/tv')) {
    const slug = path.replace(/^\/(display|tv)\/?/, '').trim().toUpperCase();
    return {
      routeType: 'display',
      sessionParam: sessionParam || slug,
      pinParam,
      initialModule: 'projection',
    };
  }
  if (path.startsWith('/remote') || path.startsWith('/predicador')) {
    const slug = path.replace(/^\/(remote|predicador)\/?/, '').trim().toUpperCase();
    return {
      routeType: 'remote',
      sessionParam: sessionParam || slug,
      pinParam,
      initialModule: 'remote',
    };
  }
  if (path.startsWith('/presentations')) {
    return {
      routeType: 'app',
      sessionParam,
      pinParam,
      initialModule: 'sermons',
    };
  }
  return {
    routeType: 'app',
    sessionParam,
    pinParam,
    initialModule: 'home',
  };
}

export default function App() {
  const isOnline = useOnlineStatus();
  const [routeState, setRouteState] = useState(getRouteFromLocation);
  const [activeModule, setActiveModule] = useState<AppModule>(routeState.initialModule);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [presentations, setPresentations] = useState<Presentation[]>([]);
  const [selectedPresentationId, setSelectedPresentationId] = useState<string | null>(null);
  const [slides, setSlides] = useState<Slide[]>([]);
  const [mediaFolders, setMediaFolders] = useState<MediaFolder[]>([]);
  const [mediaItems, setMediaItems] = useState<MediaItem[]>([]);
  const [bibleFavorites, setBibleFavorites] = useState<BibleFavorite[]>([]);
  const [bibleCustomVerses, setBibleCustomVerses] = useState<BibleCustomVerse[]>([]);
  const [cachedBundles, setCachedBundles] = useState<CachedPresentationBundle[]>([]);

  const [activeSession, setActiveSession] = useState<ProjectionSession | null>(null);
  const [activeSessionPin, setActiveSessionPin] = useState<string | null>(null);
  const [statusBanner, setStatusBanner] = useState<string | null>(null);
  const [showCreateWithAIModal, setShowCreateWithAIModal] = useState(false);

  // Listen to browser navigation
  useEffect(() => {
    const onPopState = () => {
      const next = getRouteFromLocation();
      setRouteState(next);
      if (next.routeType === 'app') {
        setActiveModule(next.initialModule);
      }
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const navigateRoute = useCallback((path: string, mod?: AppModule) => {
    window.history.pushState({}, '', path);
    const next = getRouteFromLocation();
    setRouteState(next);
    if (mod) setActiveModule(mod);
    setMobileMenuOpen(false);
  }, []);

  // Test Firestore connection on boot + Auth Readiness Gate
  useEffect(() => {
    testConnection();
    const unsub = onAuthStateChanged(auth, async (u) => {
      setUser(u);
      setAuthReady(true);
      if (u) {
        try {
          const userRef = doc(db, 'users', u.uid);
          const snap = await getDoc(userRef);
          if (!snap.exists()) {
            const newProfile: UserProfile = {
              uid: u.uid,
              displayName: u.displayName || 'Predicador',
              email: u.email || '',
              photoURL: u.photoURL || '',
              defaultTranslation: 'RVR1909',
              preferredTheme: 'obsidian-gold',
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            };
            await setDoc(userRef, newProfile);
            setUserProfile(newProfile);
          } else {
            setUserProfile(snap.data() as UserProfile);
          }
        } catch (err) {
          console.error('Error initializing user profile:', err);
        }
      } else {
        setUserProfile(null);
      }
    });
    return unsub;
  }, []);

  // Load IndexedDB cached presentations
  const refreshOfflineList = useCallback(async () => {
    try {
      const list = await listCachedPresentations();
      setCachedBundles(list);
    } catch {
      // IndexedDB unavailable
    }
  }, []);

  useEffect(() => {
    refreshOfflineList();
  }, [refreshOfflineList]);

  // Flush pending offline edits when connectivity returns
  useEffect(() => {
    if (!isOnline || !authReady || !user) return;
    const flush = async () => {
      const pending = await getPendingSyncMutations();
      for (const mut of pending) {
        try {
          if (mut.type === 'presentation_update') {
            await updateDoc(doc(db, 'presentations', mut.presentationId), {
              ...mut.payload,
              updatedAt: serverTimestamp(),
            });
          } else if (mut.type === 'slide_update' && mut.slideId) {
            await updateDoc(doc(db, 'presentations', mut.presentationId, 'slides', mut.slideId), {
              ...mut.payload,
              updatedAt: serverTimestamp(),
            });
          }
          await clearPendingSyncMutation(mut.id);
        } catch {
          // Keep queued if still unreachable
        }
      }
    };
    flush();
  }, [isOnline, authReady, user]);

  // Subscribe to owner's Firestore collections once authenticated
  useEffect(() => {
    if (!authReady || !user) {
      setPresentations([]);
      setMediaFolders([]);
      setMediaItems([]);
      setBibleFavorites([]);
      setBibleCustomVerses([]);
      return;
    }

    const uid = user.uid;

    const unsubPres = onSnapshot(
      query(
        collection(db, 'presentations'),
        where('ownerId', '==', uid),
        orderBy('updatedAt', 'desc'),
        limit(50)
      ),
      (snap) => {
        const rows = snap.docs.map((d) => d.data() as Presentation);
        setPresentations(rows);
        if (!snap.metadata.hasPendingWrites) {
          setSelectedPresentationId((prev) => {
            if (prev && rows.some((r) => r.id === prev)) return prev;
            return rows[0]?.id ?? null;
          });
        }
      },
      (err) => {
        if (navigator.onLine) {
          handleFirestoreError(err, OperationType.LIST, 'presentations');
        }
      }
    );

    const unsubFolders = onSnapshot(
      query(collection(db, 'mediaFolders'), where('ownerId', '==', uid), limit(50)),
      (snap) => setMediaFolders(snap.docs.map((d) => d.data() as MediaFolder)),
      (err) => handleFirestoreError(err, OperationType.LIST, 'mediaFolders')
    );

    const unsubMedia = onSnapshot(
      query(collection(db, 'mediaItems'), where('ownerId', '==', uid), limit(80)),
      (snap) => setMediaItems(snap.docs.map((d) => d.data() as MediaItem)),
      (err) => handleFirestoreError(err, OperationType.LIST, 'mediaItems')
    );

    const unsubFavs = onSnapshot(
      query(collection(db, 'bibleFavorites'), where('ownerId', '==', uid), limit(80)),
      (snap) => setBibleFavorites(snap.docs.map((d) => d.data() as BibleFavorite)),
      (err) => handleFirestoreError(err, OperationType.LIST, 'bibleFavorites')
    );

    const unsubCustomVerses = onSnapshot(
      query(collection(db, 'bibleCustomVerses'), where('ownerId', '==', uid), limit(100)),
      (snap) => setBibleCustomVerses(snap.docs.map((d) => d.data() as BibleCustomVerse)),
      (err) => handleFirestoreError(err, OperationType.LIST, 'bibleCustomVerses')
    );

    return () => {
      unsubPres();
      unsubFolders();
      unsubMedia();
      unsubFavs();
      unsubCustomVerses();
    };
  }, [authReady, user]);

  // Subscribe to slides for selected presentation (with offline IndexedDB fallback)
  useEffect(() => {
    if (!authReady || !user || !selectedPresentationId) {
      setSlides([]);
      return;
    }

    if (!isOnline) {
      getCachedPresentation(selectedPresentationId).then((cached) => {
        if (cached) setSlides(cached.slides);
      });
      return;
    }

    const path = `presentations/${selectedPresentationId}/slides`;
    const unsubSlides = onSnapshot(
      query(
        collection(db, 'presentations', selectedPresentationId, 'slides'),
        where('ownerId', '==', user.uid),
        limit(100)
      ),
      (snap) => {
        const ordered = snap.docs
          .map((d) => d.data() as Slide)
          .sort((a, b) => a.order - b.order);
        setSlides(ordered);
      },
      (err) => {
        getCachedPresentation(selectedPresentationId).then((cached) => {
          if (cached) setSlides(cached.slides);
        });
        if (navigator.onLine) {
          handleFirestoreError(err, OperationType.LIST, path);
        }
      }
    );

    return unsubSlides;
  }, [authReady, user, selectedPresentationId, isOnline]);

  // Auto-discover and keep the user's active projection session synced across all devices (computer, phone, tablet)
  useEffect(() => {
    if (!authReady || !user) {
      setActiveSession(null);
      setActiveSessionPin(null);
      return;
    }
    const q = query(
      collection(db, 'projectionSessions'),
      where('ownerId', '==', user.uid),
      limit(15)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const toMs = (v: unknown): number => {
          if (!v || typeof v !== 'object') return 0;
          if ('toMillis' in v && typeof (v as { toMillis?: () => number }).toMillis === 'function') {
            return (v as { toMillis: () => number }).toMillis();
          }
          if ('seconds' in v && typeof (v as { seconds?: number }).seconds === 'number') {
            return (v as { seconds: number }).seconds * 1000;
          }
          return 0;
        };
        const activeRows = snap.docs
          .map((d) => d.data() as ProjectionSession)
          .filter((s) => s.status === 'active')
          .sort((a, b) => toMs(b.updatedAt) - toMs(a.updatedAt));
        setActiveSession(activeRows[0] ?? null);
      },
      () => undefined
    );
    return unsub;
  }, [authReady, user]);

  // Load owner PIN for the active session so any device can display the pairing QR code
  useEffect(() => {
    if (!user || !activeSession?.id || activeSession.ownerId !== user.uid) return;
    let active = true;
    getDoc(doc(db, 'projectionSessions', activeSession.id, 'remoteAuth', 'pin'))
      .then((snap) => {
        if (!active || !snap.exists()) return;
        const pinVal = (snap.data() as { pin?: string }).pin || null;
        if (pinVal) setActiveSessionPin(pinVal);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [user, activeSession?.id, activeSession?.ownerId]);

  const showNotice = (msg: string) => {
    setStatusBanner(msg);
    window.setTimeout(() => setStatusBanner(null), 3500);
  };

  // Presentation CRUD
  const handleCreatePresentation = async (kind: PresentationKind): Promise<string> => {
    if (!user) return '';
    const presId = generateSafeId('pres');
    const slideId = generateSafeId('sld');
    const today = new Date().toISOString().slice(0, 10);
    const defaultTitle =
      kind === 'sermon' ? 'Nueva Prédica Dominical' : 'Nueva Conferencia Bíblica';

    try {
      await setDoc(doc(db, 'presentations', presId), {
        id: presId,
        ownerId: user.uid,
        kind,
        title: defaultTitle,
        centralTheme: '',
        date: today,
        description: '',
        mainScripture: '',
        objective: '',
        introduction: '',
        development: '',
        conclusion: '',
        privateNotes: '',
        slideCount: 1,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      await setDoc(doc(db, 'presentations', presId, 'slides', slideId), {
        id: slideId,
        presentationId: presId,
        ownerId: user.uid,
        order: 0,
        template: 'conference_title',
        title: defaultTitle,
        subtitle: today,
        body: '',
        scriptureRef: '',
        scriptureText: '',
        mediaUrl: '',
        mediaType: 'none',
        backgroundImageUrl: '/src/assets/images/bg_golden_light_rays_1796740974405.jpg',
        backgroundColor: '#0B0D11',
        textColor: '#F8FAFC',
        fontFamily: 'serif',
        fontSize: 'lg',
        transition: 'fade',
        autoPlayVideo: false,
        textPosition: 'center',
        textOffsetX: 0,
        textOffsetY: 0,
        design: {},
        speakerCabin: {},
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      setSelectedPresentationId(presId);
      setActiveModule(kind === 'sermon' ? 'sermons' : 'conferences');
      return presId;
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `presentations/${presId}`);
    }
  };

  const syncLiveSessionSlides = useCallback(
    async (updatedSlides: Slide[]) => {
      if (
        !activeSession ||
        activeSession.status !== 'active' ||
        activeSession.presentationId !== selectedPresentationId
      ) {
        return;
      }
      const nextSummary = [...updatedSlides]
        .sort((a, b) => a.order - b.order)
        .map(toSlideSummary);
      const maxIndex = Math.max(0, nextSummary.length - 1);
      const nextIndex = Math.min(activeSession.currentSlideIndex || 0, maxIndex);
      const payload = {
        slidesSummary: nextSummary,
        totalSlides: nextSummary.length,
        currentSlideIndex: nextIndex,
      };
      try {
        const bc = new BroadcastChannel(`pulpito-projection-${activeSession.id}`);
        bc.postMessage(payload);
        bc.close();
      } catch {
        // BroadcastChannel optional
      }
      if (!navigator.onLine) return;
      try {
        await updateDoc(doc(db, 'projectionSessions', activeSession.id), {
          ...payload,
          updatedAt: serverTimestamp(),
        });
      } catch {
        // Do not interrupt slide editing if live session sync encounters transient network failure
      }
    },
    [activeSession, selectedPresentationId]
  );

  const handleUpdatePresentation = useCallback(
    async (id: string, data: Partial<Presentation>) => {
      if (!user) return;
      if (!navigator.onLine) {
        await queuePendingSync({
          id: generateSafeId('sync'),
          presentationId: id,
          type: 'presentation_update',
          payload: data as Record<string, unknown>,
          createdAt: new Date().toISOString(),
        });
        setPresentations((prev) =>
          prev.map((p) => (p.id === id ? { ...p, ...data } : p))
        );
        return;
      }
      try {
        await updateDoc(doc(db, 'presentations', id), {
          ...data,
          updatedAt: serverTimestamp(),
        });
        if (
          typeof data.privateNotes === 'string' &&
          activeSession?.status === 'active' &&
          activeSession.presentationId === id
        ) {
          await updateDoc(
            doc(db, 'projectionSessions', activeSession.id, 'privateState', 'notes'),
            {
              notes: data.privateNotes,
              updatedAt: serverTimestamp(),
            }
          ).catch(() => undefined);
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `presentations/${id}`);
      }
    },
    [user, activeSession]
  );

  const handleDuplicatePresentation = async (pres: Presentation) => {
    if (!user) return;
    const newPresId = generateSafeId('pres');
    try {
      const slidesSnap = await getDocs(
        query(
          collection(db, 'presentations', pres.id, 'slides'),
          where('ownerId', '==', user.uid),
          limit(100)
        )
      );
      await setDoc(doc(db, 'presentations', newPresId), {
        id: newPresId,
        ownerId: user.uid,
        kind: pres.kind,
        title: `${pres.title} (Copia)`.slice(0, 200),
        centralTheme: pres.centralTheme || '',
        date: pres.date || '',
        description: pres.description || '',
        mainScripture: pres.mainScripture || '',
        objective: pres.objective || '',
        introduction: pres.introduction || '',
        development: pres.development || '',
        conclusion: pres.conclusion || '',
        privateNotes: pres.privateNotes || '',
        slideCount: slidesSnap.size,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      const batch = writeBatch(db);
      slidesSnap.docs.forEach((d, idx) => {
        const s = d.data() as Slide;
        const newSlideId = generateSafeId('sld');
        batch.set(doc(db, 'presentations', newPresId, 'slides', newSlideId), {
          ...s,
          id: newSlideId,
          presentationId: newPresId,
          ownerId: user.uid,
          order: s.order ?? idx,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      });
      await batch.commit();
      setSelectedPresentationId(newPresId);
      showNotice('Presentación duplicada con todas sus diapositivas.');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `presentations/${newPresId}`);
    }
  };

  const handleDeletePresentation = async (id: string) => {
    if (!user) return;
    try {
      const slidesSnap = await getDocs(
        query(
          collection(db, 'presentations', id, 'slides'),
          where('ownerId', '==', user.uid),
          limit(100)
        )
      );
      if (selectedPresentationId === id) {
        const nextPres = presentations.find((p) => p.id !== id) || null;
        setSelectedPresentationId(nextPres ? nextPres.id : null);
      }
      const batch = writeBatch(db);
      slidesSnap.docs.forEach((d) => batch.delete(d.ref));
      batch.delete(doc(db, 'presentations', id));
      await batch.commit();
      showNotice('Presentación eliminada.');
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `presentations/${id}`);
    }
  };

  // Slide CRUD
  const handleAddSlide = async (
    template: SlideTemplate,
    customFields?: Partial<Slide>,
    targetPresentationId?: string
  ) => {
    if (!user) return;
    const presId = targetPresentationId || selectedPresentationId;
    if (!presId) return;
    const slideId = generateSafeId('sld');
    const nextOrder = slides.length;

    const defaultsByTemplate: Record<SlideTemplate, Partial<Slide>> = {
      bible_verse: {
        title: 'Palabra de Dios',
        scriptureRef: 'Salmos 23:1 (RVR1909)',
        scriptureText: 'Jehová es mi pastor; nada me faltará.',
        fontFamily: 'serif',
        fontSize: 'lg',
        backgroundImageUrl: '/src/assets/images/bg_ancient_scroll_parchment_1796740976064.jpg',
      },
      impact_quote: {
        title: 'La fe no elimina las tormentas, pero ancla el corazón en la promesa.',
        subtitle: 'Idea central',
        fontFamily: 'serif',
        fontSize: 'xl',
      },
      conference_title: {
        title: 'Título de la Conferencia',
        subtitle: 'Mensaje Principal',
        fontFamily: 'serif',
        fontSize: 'xl',
        backgroundImageUrl: '/src/assets/images/bg_golden_light_rays_1796740974405.jpg',
      },
      fullscreen_photo: {
        title: '',
        mediaType: 'image',
        mediaUrl: '/src/assets/images/bg_olive_wilderness_1796740975547.jpg',
      },
      fullscreen_video: {
        title: 'Video de presentación',
        mediaType: 'video',
        autoPlayVideo: true,
      },
      explanatory_text: {
        subtitle: 'Punto principal',
        title: 'Desarrollo de la enseñanza',
        body: 'Escribe aquí los puntos clave claros y fáciles de leer desde toda la congregación.',
      },
      congregation_question: {
        title: '¿De qué manera podemos aplicar hoy esta verdad en nuestro hogar?',
        body: 'Toma un momento para reflexionar en oración.',
        fontFamily: 'serif',
      },
      image_with_text: {
        title: 'Ilustración visual',
        body: 'Acompaña tu explicación con una fotografía significativa.',
        mediaType: 'image',
        mediaUrl: '/src/assets/images/bg_mountain_summit_dawn_1796740975879.jpg',
      },
      conclusion: {
        title: 'Llamado Final y Oración',
        body: 'Resumimos el compromiso práctico de esta semana.',
        backgroundImageUrl: '/src/assets/images/bg_sea_galilee_calm_1796740976861.jpg',
      },
    };

    const base = defaultsByTemplate[template] || {};
    const newSlide: Record<string, unknown> = {
      id: slideId,
      presentationId: presId,
      ownerId: user.uid,
      order: nextOrder,
      template,
      title: customFields?.title ?? base.title ?? '',
      subtitle: customFields?.subtitle ?? base.subtitle ?? '',
      body: customFields?.body ?? base.body ?? '',
      scriptureRef: customFields?.scriptureRef ?? base.scriptureRef ?? '',
      scriptureText: customFields?.scriptureText ?? base.scriptureText ?? '',
      mediaUrl: customFields?.mediaUrl ?? base.mediaUrl ?? '',
      mediaType: customFields?.mediaType ?? base.mediaType ?? 'none',
      backgroundImageUrl: customFields?.backgroundImageUrl ?? base.backgroundImageUrl ?? '',
      backgroundColor: customFields?.backgroundColor ?? '#0B0D11',
      textColor: customFields?.textColor ?? '#F8FAFC',
      fontFamily: customFields?.fontFamily ?? base.fontFamily ?? 'sans',
      fontSize: customFields?.fontSize ?? base.fontSize ?? 'md',
      transition: customFields?.transition ?? 'fade',
      autoPlayVideo: customFields?.autoPlayVideo ?? base.autoPlayVideo ?? false,
      textPosition:
        customFields?.textPosition ??
        (template === 'explanatory_text'
          ? 'middle-left'
          : template === 'fullscreen_photo'
          ? 'bottom-left'
          : 'center'),
      textOffsetX: typeof customFields?.textOffsetX === 'number' ? customFields.textOffsetX : 0,
      textOffsetY: typeof customFields?.textOffsetY === 'number' ? customFields.textOffsetY : 0,
      design: customFields?.design ?? {},
      speakerCabin: customFields?.speakerCabin ?? {},
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    try {
      await setDoc(doc(db, 'presentations', presId, 'slides', slideId), newSlide);
      await updateDoc(doc(db, 'presentations', presId), {
        slideCount: nextOrder + 1,
        updatedAt: serverTimestamp(),
      });
      if (presId === selectedPresentationId) {
        await syncLiveSessionSlides([...slides, newSlide as unknown as Slide]);
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `presentations/${presId}/slides/${slideId}`);
    }
  };

  const handleUpdateSlide = useCallback(
    async (slideId: string, patch: Partial<Slide>) => {
      if (!user || !selectedPresentationId) return;
      const patchKeys = Object.keys(patch);
      const onlyPrivateCabinChanged =
        patchKeys.length > 0 && patchKeys.every((k) => k === 'speakerCabin');

      if (!navigator.onLine) {
        await queuePendingSync({
          id: generateSafeId('sync'),
          presentationId: selectedPresentationId,
          slideId,
          type: 'slide_update',
          payload: patch as Record<string, unknown>,
          createdAt: new Date().toISOString(),
        });
        const nextSlides = slides.map((s) => (s.id === slideId ? { ...s, ...patch } : s));
        setSlides(nextSlides);
        if (!onlyPrivateCabinChanged) {
          syncLiveSessionSlides(nextSlides);
        }
        return;
      }
      try {
        await updateDoc(doc(db, 'presentations', selectedPresentationId, 'slides', slideId), {
          ...patch,
          updatedAt: serverTimestamp(),
        });
        if (!onlyPrivateCabinChanged) {
          const nextSlides = slides.map((s) => (s.id === slideId ? { ...s, ...patch } : s));
          await syncLiveSessionSlides(nextSlides);
        }
      } catch (err) {
        handleFirestoreError(
          err,
          OperationType.UPDATE,
          `presentations/${selectedPresentationId}/slides/${slideId}`
        );
      }
    },
    [user, selectedPresentationId, slides, syncLiveSessionSlides]
  );

  const handleDuplicateSlide = async (slide: Slide) => {
    if (!user || !selectedPresentationId) return;
    await handleAddSlide(slide.template, {
      title: slide.title,
      subtitle: slide.subtitle,
      body: slide.body,
      scriptureRef: slide.scriptureRef,
      scriptureText: slide.scriptureText,
      mediaUrl: slide.mediaUrl,
      mediaType: slide.mediaType,
      backgroundImageUrl: slide.backgroundImageUrl,
      backgroundColor: slide.backgroundColor,
      textColor: slide.textColor,
      fontFamily: slide.fontFamily,
      fontSize: slide.fontSize,
      transition: slide.transition,
      autoPlayVideo: slide.autoPlayVideo,
      textPosition: slide.textPosition ?? 'center',
      textOffsetX: typeof slide.textOffsetX === 'number' ? slide.textOffsetX : 0,
      textOffsetY: typeof slide.textOffsetY === 'number' ? slide.textOffsetY : 0,
      design: slide.design ?? {},
      speakerCabin: slide.speakerCabin ?? {},
    });
  };

  const handleDeleteSlide = async (slideId: string) => {
    if (!user || !selectedPresentationId) return;
    try {
      await deleteDoc(doc(db, 'presentations', selectedPresentationId, 'slides', slideId));
      const remaining = slides
        .filter((s) => s.id !== slideId)
        .sort((a, b) => a.order - b.order);
      const batch = writeBatch(db);
      remaining.forEach((s, idx) => {
        batch.update(doc(db, 'presentations', selectedPresentationId, 'slides', s.id), {
          order: idx,
          updatedAt: serverTimestamp(),
        });
      });
      batch.update(doc(db, 'presentations', selectedPresentationId), {
        slideCount: remaining.length,
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
      await syncLiveSessionSlides(remaining.map((s, idx) => ({ ...s, order: idx })));
    } catch (err) {
      handleFirestoreError(
        err,
        OperationType.DELETE,
        `presentations/${selectedPresentationId}/slides/${slideId}`
      );
    }
  };

  const handleReorderSlides = async (orderedIds: string[]) => {
    if (!user || !selectedPresentationId) return;
    const batch = writeBatch(db);
    orderedIds.forEach((id, idx) => {
      batch.update(doc(db, 'presentations', selectedPresentationId, 'slides', id), {
        order: idx,
        updatedAt: serverTimestamp(),
      });
    });
    try {
      await batch.commit();
      const orderMap = new Map(orderedIds.map((id, idx) => [id, idx]));
      const nextOrdered = slides
        .map((s) => ({ ...s, order: orderMap.get(s.id) ?? s.order }))
        .sort((a, b) => a.order - b.order);
      await syncLiveSessionSlides(nextOrdered);
    } catch (err) {
      handleFirestoreError(
        err,
        OperationType.UPDATE,
        `presentations/${selectedPresentationId}/slides`
      );
    }
  };

  // Start Live Projection Session (QR + Numeric Code + PIN + Private Notes isolation)
  const handleStartProjection = async (presentationId: string) => {
    if (!user) return;
    setSelectedPresentationId(presentationId);

    const targetPres = presentations.find((p) => p.id === presentationId);
    if (!targetPres) return;

    let slideList = slides;
    if (selectedPresentationId !== presentationId || slideList.length === 0) {
      const snap = await getDocs(
        query(
          collection(db, 'presentations', presentationId, 'slides'),
          where('ownerId', '==', user.uid),
          limit(100)
        )
      );
      slideList = snap.docs.map((d) => d.data() as Slide).sort((a, b) => a.order - b.order);
    }

    if (slideList.length === 0) {
      setActiveModule('editor');
      showNotice('Agrega al menos una diapositiva antes de proyectar.');
      return;
    }

    const sessionId = generateSessionCode();
    const pin = generateSessionPin();
    const slidesSummary = slideList
      .sort((a, b) => a.order - b.order)
      .map(toSlideSummary);

    try {
      const batch = writeBatch(db);
      const sessionDoc = {
        id: sessionId,
        ownerId: user.uid,
        presentationId,
        presentationTitle: targetPres.title,
        status: 'active',
        currentSlideIndex: 0,
        totalSlides: slidesSummary.length,
        slidesSummary,
        isBlackScreen: false,
        isPlaying: false,
        videoCommand: 'none',
        videoCommandSeq: 0,
        videoVolume: 1,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      batch.set(doc(db, 'projectionSessions', sessionId), sessionDoc);
      batch.set(doc(db, 'projectionSessions', sessionId, 'remoteAuth', 'pin'), {
        ownerId: user.uid,
        pin,
        createdAt: serverTimestamp(),
      });
      batch.set(doc(db, 'projectionSessions', sessionId, 'privateState', 'notes'), {
        ownerId: user.uid,
        notes: targetPres.privateNotes || '',
        updatedAt: serverTimestamp(),
      });
      await batch.commit();

      setActiveSessionPin(pin);
      setActiveSession(sessionDoc as unknown as ProjectionSession);
      setActiveModule('projection');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `projectionSessions/${sessionId}`);
    }
  };

  const handleUpdateActiveSession = async (patch: Record<string, unknown>) => {
    if (!activeSession) return;
    const bc = new BroadcastChannel(`pulpito-projection-${activeSession.id}`);
    bc.postMessage(patch);
    bc.close();
    try {
      await updateDoc(doc(db, 'projectionSessions', activeSession.id), {
        ...patch,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(
        err,
        OperationType.UPDATE,
        `projectionSessions/${activeSession.id}`
      );
    }
  };

  // Offline Download Handler
  const handleDownloadOffline = async (presentationId: string) => {
    if (!user) return;
    const targetPres = presentations.find((p) => p.id === presentationId);
    if (!targetPres) return;
    const snap = await getDocs(
      query(
        collection(db, 'presentations', presentationId, 'slides'),
        where('ownerId', '==', user.uid),
        limit(100)
      )
    );
    const list = snap.docs.map((d) => d.data() as Slide).sort((a, b) => a.order - b.order);
    const bundle = await cachePresentationBundle(targetPres, list, (msg) => showNotice(msg));
    await refreshOfflineList();
    showNotice(
      `"${targetPres.title}" guardada sin internet (${bundle.slides.length} diapositivas y ${bundle.mediaCount} archivos).`
    );
  };

  // Insert media or Bible verse helpers
  const handleInsertMediaIntoSlide = async (item: MediaItem) => {
    let targetId = selectedPresentationId;
    if (!targetId) {
      targetId = await handleCreatePresentation('sermon');
    }
    await handleAddSlide(
      item.mediaType === 'video' ? 'fullscreen_video' : 'fullscreen_photo',
      {
        title: item.name,
        mediaUrl: item.downloadUrl,
        mediaType: item.mediaType,
        autoPlayVideo: item.mediaType === 'video',
      },
      targetId
    );
    setActiveModule('editor');
  };

  const handleAddVerseToSlide = async (payload: {
    reference: string;
    text: string;
    fontSize: SlideFontSize;
  }) => {
    let targetId = selectedPresentationId;
    if (!targetId) {
      targetId = await handleCreatePresentation('sermon');
    }
    const safeRef = payload.reference.slice(0, 200);
    const safeText = payload.text.slice(0, 3000);
    await handleAddSlide(
      'bible_verse',
      {
        title: safeRef,
        scriptureRef: safeRef,
        scriptureText: safeText,
        fontSize: payload.fontSize,
      },
      targetId
    );
    setActiveModule('editor');
    showNotice(`Versículo ${safeRef} agregado como diapositiva al editor.`);
  };

  const handleInsertVerseIntoCurrentSlide = async (payload: {
    reference: string;
    text: string;
    fontSize: SlideFontSize;
  }) => {
    if (!selectedPresentationId || slides.length === 0) {
      await handleAddVerseToSlide(payload);
      return;
    }
    const targetSlide = [...slides].sort((a, b) => a.order - b.order)[0];
    if (!targetSlide) {
      await handleAddVerseToSlide(payload);
      return;
    }
    const safeRef = payload.reference.slice(0, 200);
    const safeText = payload.text.slice(0, 3000);
    await handleUpdateSlide(targetSlide.id, {
      scriptureRef: safeRef,
      scriptureText: safeText,
      fontSize: payload.fontSize,
    });
    setActiveModule('editor');
    showNotice(`Versículo ${safeRef} insertado en la diapositiva.`);
  };

  const handleQuickProjectVerse = async (payload: {
    reference: string;
    text: string;
    fontSize: SlideFontSize;
  }) => {
    if (activeSession && activeSession.status === 'active') {
      const quickSlide = {
        id: generateSafeId('sld'),
        order: activeSession.slidesSummary.length,
        template: 'bible_verse' as const,
        title: payload.reference,
        subtitle: '',
        body: '',
        scriptureRef: payload.reference,
        scriptureText: payload.text,
        mediaUrl: '',
        mediaType: 'none' as const,
        backgroundImageUrl: '/src/assets/images/bg_ancient_scroll_parchment_1796740976064.jpg',
        backgroundColor: '#0B0D11',
        textColor: '#F8FAFC',
        fontFamily: 'serif',
        fontSize: payload.fontSize,
        transition: 'fade' as const,
        autoPlayVideo: false,
        textPosition: 'center' as const,
        textOffsetX: 0,
        textOffsetY: 0,
      };
      const nextList = [...activeSession.slidesSummary, quickSlide];
      await handleUpdateActiveSession({
        slidesSummary: nextList,
        totalSlides: nextList.length,
        currentSlideIndex: nextList.length - 1,
      });
      setActiveModule('projection');
      showNotice(`Proyectando ${payload.reference} en vivo.`);
    } else {
      await handleAddVerseToSlide(payload);
    }
  };

  const handleAddStudioItems = async (payload: {
    items: StudioGeneratedItem[];
    summary: StudioPresentationSummary | null;
    updatePresentationOutline: boolean;
    createNewPresentationTitle?: string;
  }) => {
    if (!user || payload.items.length === 0) return;

    let targetId = selectedPresentationId;
    let createdNew = false;
    if (!targetId) {
      targetId = await handleCreatePresentation('sermon');
      createdNew = true;
    }
    if (!targetId) return;

    const startOrder = createdNew
      ? 1
      : targetId === selectedPresentationId
      ? slides.length
      : 0;

    const batch = writeBatch(db);
    const createdSlides: Slide[] = [];
    const existingUrls = new Set(mediaItems.map((m) => m.downloadUrl));
    let savedImagesCount = 0;

    payload.items.forEach((item, idx) => {
      const { template, fields } = studioItemToSlideFields(item);
      const slideId = generateSafeId('sld');
      const order = Math.min(200, startOrder + idx);

      const safeMediaUrl =
        fields.mediaUrl && fields.mediaUrl.length <= 2000 ? fields.mediaUrl : '';
      const safeBgUrl =
        fields.backgroundImageUrl && fields.backgroundImageUrl.length <= 2000
          ? fields.backgroundImageUrl
          : '';

      const newSlideDoc: Record<string, unknown> = {
        id: slideId,
        presentationId: targetId,
        ownerId: user.uid,
        order,
        template,
        title: (fields.title || '').slice(0, 300),
        subtitle: (fields.subtitle || '').slice(0, 400),
        body: (fields.body || '').slice(0, 4000),
        scriptureRef: (fields.scriptureRef || '').slice(0, 200),
        scriptureText: (fields.scriptureText || '').slice(0, 3000),
        mediaUrl: safeMediaUrl,
        mediaType: safeMediaUrl ? fields.mediaType || 'image' : 'none',
        backgroundImageUrl: safeBgUrl,
        backgroundColor: fields.backgroundColor || '#0B0D11',
        textColor: fields.textColor || '#F8FAFC',
        fontFamily: fields.fontFamily || 'sans',
        fontSize: fields.fontSize || 'md',
        transition: fields.transition || 'fade',
        autoPlayVideo: false,
        textPosition:
          fields.textPosition ||
          (template === 'explanatory_text'
            ? 'middle-left'
            : template === 'fullscreen_photo'
            ? 'bottom-left'
            : 'center'),
        textOffsetX: 0,
        textOffsetY: 0,
        design: fields.design || {},
        speakerCabin: fields.speakerCabin || {},
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };

      batch.set(doc(db, 'presentations', targetId!, 'slides', slideId), newSlideDoc);
      createdSlides.push(newSlideDoc as unknown as Slide);

      const generatedUrl = item.imageUrl?.trim() || '';
      if (
        generatedUrl &&
        generatedUrl.length <= 2000 &&
        !existingUrls.has(generatedUrl)
      ) {
        existingUrls.add(generatedUrl);
        savedImagesCount += 1;
        const mediaId = generateSafeId('med');
        batch.set(doc(db, 'mediaItems', mediaId), {
          id: mediaId,
          ownerId: user.uid,
          name: (item.title || 'Imagen IA').slice(0, 200),
          category: 'Imágenes IA',
          mediaType: 'image',
          downloadUrl: generatedUrl,
          source: 'ai',
          createdAt: serverTimestamp(),
        });
      }
    });

    const presPatch: Record<string, unknown> = {
      slideCount: Math.min(100, startOrder + payload.items.length),
      updatedAt: serverTimestamp(),
    };

    if (createdNew) {
      const nextTitle = (
        payload.createNewPresentationTitle ||
        payload.summary?.presentationTitle ||
        'Presentación creada con IA'
      )
        .trim()
        .slice(0, 200);
      if (nextTitle) presPatch.title = nextTitle;
    }

    if (payload.updatePresentationOutline && payload.summary) {
      if (payload.summary.centralTheme?.trim()) {
        presPatch.centralTheme = payload.summary.centralTheme.trim().slice(0, 300);
      }
      if (payload.summary.mainScripture?.trim()) {
        presPatch.mainScripture = payload.summary.mainScripture.trim().slice(0, 300);
      }
      if (payload.summary.objective?.trim()) {
        presPatch.objective = payload.summary.objective.trim().slice(0, 1500);
      }
      if (payload.summary.introduction?.trim()) {
        presPatch.introduction = payload.summary.introduction.trim().slice(0, 10000);
      }
      if (payload.summary.development?.trim()) {
        presPatch.development = payload.summary.development.trim().slice(0, 30000);
      }
      if (payload.summary.conclusion?.trim()) {
        presPatch.conclusion = payload.summary.conclusion.trim().slice(0, 10000);
      }
    }

    batch.update(doc(db, 'presentations', targetId), presPatch);

    try {
      await batch.commit();
      if (targetId === selectedPresentationId && !createdNew) {
        await syncLiveSessionSlides([...slides, ...createdSlides]);
      }
      setSelectedPresentationId(targetId);
      setActiveModule('editor');
      const count = payload.items.length;
      showNotice(
        count === 1
          ? `1 diapositiva IA agregada a tu presentación${savedImagesCount ? ' y guardada en tu biblioteca' : ''}.`
          : `${count} diapositivas IA agregadas a tu presentación${savedImagesCount ? ` (${savedImagesCount} imágenes guardadas)` : ''}.`
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `presentations/${targetId}/slides`);
      throw err;
    }
  };

  // Route 1: Dedicated Clean Public Display (/display)
  if (routeState.routeType === 'display') {
    return (
      <PublicDisplayView
        initialSessionId={routeState.sessionParam}
        onExit={() => navigateRoute('/', 'projection')}
      />
    );
  }

  // Route 2: Dedicated Mobile & Tablet Predicador Window (/predicador or /remote)
  if (routeState.routeType === 'remote') {
    return (
      <RemoteControlView
        user={user}
        standalone
        initialSessionId={routeState.sessionParam || activeSession?.id}
        initialPin={routeState.pinParam || activeSessionPin || undefined}
        presentations={presentations.length > 0 ? presentations : undefined}
        selectedPresentationId={selectedPresentationId}
        localSlides={slides.length > 0 ? slides : undefined}
        onSelectPresentation={setSelectedPresentationId}
        onStartProjection={handleStartProjection}
        onUpdateSlide={handleUpdateSlide}
        onUpdatePresentation={handleUpdatePresentation}
        onExit={() => navigateRoute('/', 'home')}
      />
    );
  }

  // Auth loading state
  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#0B0D11] flex items-center justify-center">
        <div className="text-center space-y-3">
          <div className="w-8 h-8 rounded-full border-2 border-[#D4AF37] border-t-transparent animate-spin mx-auto" />
          <p className="text-xs font-mono-ui text-slate-400">Cargando Púlpito Digital...</p>
        </div>
      </div>
    );
  }

  // Unauthenticated Landing / Login
  if (!user) {
    return (
      <div className="min-h-screen bg-[#0B0D11] text-slate-100 flex flex-col">
        <header className="px-6 py-4 border-b border-white/10 flex items-center justify-between gap-4">
          <span className="font-display text-2xl font-semibold text-white whitespace-nowrap shrink-0">
            Púlpito Digital
          </span>
          <div className="flex items-center gap-3 shrink-0">
            <PWAInstallButton compact />
            <button
              type="button"
              onClick={() => navigateRoute('/display')}
              className="min-h-[40px] px-4 rounded-xl bg-white/8 hover:bg-white/15 border border-white/10 text-xs font-medium text-white whitespace-nowrap"
            >
              Abrir pantalla de TV
            </button>
          </div>
        </header>

        <main className="flex-1 grid grid-cols-1 lg:grid-cols-12 items-stretch max-w-7xl w-full mx-auto p-6 lg:p-10 gap-8">
          <div className="lg:col-span-6 flex flex-col justify-center space-y-6">
            <p className="text-xs font-mono-ui uppercase tracking-[0.2em] text-[#E5C158]">
              Plataforma para Predicadores y Conferencistas
            </p>
            <h1 className="font-display text-4xl sm:text-5xl font-semibold text-white leading-tight text-balance">
              Prepara tus mensajes y proyecta en tiempo real desde tu teléfono.
            </h1>
            <p className="text-base text-slate-300 leading-relaxed max-w-xl">
              Redacta prédicas y conferencias, diseña diapositivas panorámicas 16:9 con versículos bíblicos y multimedia, y controla tu televisor o proyector escaneando un código QR desde tu iPhone o Android.
            </p>
            {authError && (
              <p className="text-xs text-amber-200 bg-amber-500/10 border border-amber-500/30 rounded-xl p-3 max-w-xl">
                {authError}
              </p>
            )}
            <div className="flex flex-wrap items-center gap-3 pt-2">
              <button
                type="button"
                disabled={signingIn}
                onClick={async () => {
                  setSigningIn(true);
                  setAuthError(null);
                  const res = await signInWithGoogle();
                  if (!res.ok && res.error) setAuthError(res.error);
                  setSigningIn(false);
                }}
                className="min-h-[48px] px-6 rounded-xl bg-[#D4AF37] hover:bg-[#E5C158] disabled:opacity-60 text-[#0B0D11] text-sm font-bold transition-colors whitespace-nowrap"
              >
                {signingIn ? 'Conectando con Google...' : 'Iniciar sesión con Google'}
              </button>
              <button
                type="button"
                onClick={() => navigateRoute('/predicador')}
                className="min-h-[48px] px-5 rounded-xl bg-white/8 hover:bg-white/15 border border-white/10 text-sm font-medium text-white whitespace-nowrap"
              >
                Abrir Predicador
              </button>
            </div>
          </div>

          <div className="lg:col-span-6 rounded-2xl overflow-hidden border border-white/10 bg-[#12161E] relative min-h-[280px]">
            <img
              src="/src/assets/images/hero_pulpit_sanctuary_1796740974922.jpg"
              alt="Púlpito Digital auditorio"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#0B0D11]/85 via-transparent to-transparent" />
          </div>
        </main>
      </div>
    );
  }

  const activePresentation =
    presentations.find((p) => p.id === selectedPresentationId) || presentations[0] || null;
  const activeNavMeta = NAV_ITEMS.find((n) => n.id === activeModule) || NAV_ITEMS[0];

  return (
    <div className="min-h-screen bg-[#0B0D11] text-slate-100 flex">
      {/* Desktop Sidebar (10 modules) */}
      <aside className="hidden lg:flex lg:flex-col w-64 shrink-0 bg-[#12161E] border-r border-white/10 sticky top-0 h-screen">
        <div className="h-16 px-5 flex items-center border-b border-white/10">
          <button
            type="button"
            onClick={() => setActiveModule('home')}
            className="font-display text-2xl font-semibold text-white tracking-tight whitespace-nowrap"
          >
            Púlpito Digital
          </button>
        </div>

        <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeModule === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveModule(item.id)}
                className={`w-full min-h-[42px] px-3.5 rounded-xl flex items-center gap-3 text-sm font-medium transition-colors text-left ${
                  isActive
                    ? 'bg-[#D4AF37]/15 text-[#E5C158] border border-[#D4AF37]/30'
                    : 'text-slate-300 hover:text-white hover:bg-white/5 border border-transparent'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-white/10 space-y-2">
          <div className="flex items-center gap-2 text-xs">
            {isOnline ? (
              <>
                <Wifi className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                <span className="text-slate-300 truncate">En línea · Sincronizado</span>
              </>
            ) : (
              <>
                <WifiOff className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                <span className="text-amber-300 truncate">Sin conexión (caché local)</span>
              </>
            )}
          </div>
          <PWAInstallButton compact />
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0 pb-20 lg:pb-6">
        {/* Top Bar */}
        <header className="sticky top-0 z-30 h-14 lg:h-16 px-4 lg:px-8 bg-[#0B0D11]/95 backdrop-blur-md border-b border-white/10 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 -ml-2 rounded-lg text-slate-300 hover:text-white hover:bg-white/10"
              aria-label="Abrir menú"
            >
              <Menu className="w-5 h-5" />
            </button>
            <span className="font-semibold text-sm sm:text-base text-white truncate">
              {activeNavMeta.label}
            </span>
            {!isOnline && (
              <span className="hidden sm:inline-flex items-center gap-1.5 text-xs text-amber-300">
                <WifiOff className="w-3.5 h-3.5" />
                <span>Sin conexión</span>
              </span>
            )}
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <div className="hidden sm:block lg:hidden">
              <PWAInstallButton compact />
            </div>
            <button
              type="button"
              onClick={() => setShowCreateWithAIModal(true)}
              className="min-h-[38px] px-3.5 sm:px-4 rounded-xl bg-[#D4AF37]/15 hover:bg-[#D4AF37]/25 border border-[#D4AF37]/50 text-[#E5C158] text-xs font-bold tracking-wide flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
            >
              <Sparkles className="w-3.5 h-3.5 shrink-0" />
              <span>CREAR CON IA</span>
            </button>
            <button
              type="button"
              onClick={() => {
                if (activePresentation) {
                  handleStartProjection(activePresentation.id);
                } else {
                  setActiveModule('projection');
                }
              }}
              className="min-h-[38px] px-4 rounded-xl bg-[#D4AF37] hover:bg-[#E5C158] text-[#0B0D11] text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Monitor className="w-3.5 h-3.5" />
              <span>Proyectar</span>
            </button>
          </div>
        </header>

        {statusBanner && (
          <div className="mx-4 lg:mx-8 mt-4 px-4 py-3 rounded-xl bg-emerald-500/15 border border-emerald-500/35 text-xs text-emerald-200">
            {statusBanner}
          </div>
        )}

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto">
          {activeModule === 'home' && (
            <HomeModule
              displayName={user.displayName || userProfile?.displayName || 'Predicador'}
              presentations={presentations}
              mediaCount={mediaItems.length}
              offlineCount={cachedBundles.length}
              onNavigate={setActiveModule}
              onCreatePresentation={handleCreatePresentation}
              onSelectPresentationAndEdit={(id) => {
                setSelectedPresentationId(id);
                setActiveModule('editor');
              }}
            />
          )}

          {activeModule === 'sermons' && (
            <PresentationsModule
              kind="sermon"
              presentations={presentations}
              selectedId={selectedPresentationId}
              onSelect={setSelectedPresentationId}
              onCreate={handleCreatePresentation}
              onUpdate={handleUpdatePresentation}
              onDuplicate={handleDuplicatePresentation}
              onDelete={handleDeletePresentation}
              onOpenEditor={(id) => {
                setSelectedPresentationId(id);
                setActiveModule('editor');
              }}
              onStartProjection={handleStartProjection}
              onDownloadOffline={handleDownloadOffline}
            />
          )}

          {activeModule === 'conferences' && (
            <PresentationsModule
              kind="conference"
              presentations={presentations}
              selectedId={selectedPresentationId}
              onSelect={setSelectedPresentationId}
              onCreate={handleCreatePresentation}
              onUpdate={handleUpdatePresentation}
              onDuplicate={handleDuplicatePresentation}
              onDelete={handleDeletePresentation}
              onOpenEditor={(id) => {
                setSelectedPresentationId(id);
                setActiveModule('editor');
              }}
              onStartProjection={handleStartProjection}
              onDownloadOffline={handleDownloadOffline}
            />
          )}

          {activeModule === 'editor' && (
            <SlideEditorModule
              ownerId={user.uid}
              presentation={activePresentation}
              presentations={presentations}
              slides={slides}
              mediaItems={mediaItems}
              activeSession={activeSession}
              activeSessionPin={activeSessionPin}
              onSelectPresentation={setSelectedPresentationId}
              onUpdatePresentation={handleUpdatePresentation}
              onAddSlide={handleAddSlide}
              onUpdateSlide={handleUpdateSlide}
              onDuplicateSlide={handleDuplicateSlide}
              onDeleteSlide={handleDeleteSlide}
              onReorderSlides={handleReorderSlides}
              onUpdateActiveSession={handleUpdateActiveSession}
              onOpenBiblePicker={() => setActiveModule('bible')}
              onOpenMediaPicker={() => setActiveModule('media')}
              onOpenPreacherView={() => setActiveModule('remote')}
              onStartProjection={handleStartProjection}
              onShowNotice={showNotice}
            />
          )}

          {activeModule === 'media' && (
            <MediaLibraryModule
              ownerId={user.uid}
              folders={mediaFolders}
              items={mediaItems}
              hasActivePresentation={Boolean(activePresentation)}
              onInsertIntoSlide={handleInsertMediaIntoSlide}
            />
          )}

          {activeModule === 'bible' && (
            <BibleLibraryModule
              ownerId={user.uid}
              favorites={bibleFavorites}
              customVerses={bibleCustomVerses}
              defaultTranslation={userProfile?.defaultTranslation || 'RV1960'}
              hasActiveSlide={Boolean(activePresentation && slides.length > 0)}
              onInsertVerseIntoCurrentSlide={handleInsertVerseIntoCurrentSlide}
              onAddVerseToSlide={handleAddVerseToSlide}
              onQuickProjectVerse={handleQuickProjectVerse}
            />
          )}

          {activeModule === 'remote' && (
            <RemoteControlView
              user={user}
              initialSessionId={activeSession?.id || routeState.sessionParam}
              initialPin={activeSessionPin || routeState.pinParam}
              presentations={presentations}
              selectedPresentationId={selectedPresentationId}
              localSlides={slides}
              onSelectPresentation={setSelectedPresentationId}
              onStartProjection={handleStartProjection}
              onUpdateSlide={handleUpdateSlide}
              onUpdatePresentation={handleUpdatePresentation}
            />
          )}

          {activeModule === 'projection' && (
            <ProjectionManagerModule
              presentations={presentations}
              selectedPresentationId={selectedPresentationId}
              slides={slides}
              activeSession={activeSession}
              activeSessionPin={activeSessionPin}
              onSelectPresentation={setSelectedPresentationId}
              onStartSession={handleStartProjection}
              onUpdateSession={handleUpdateActiveSession}
              onOpenDisplayWindow={(sid) => {
                navigateRoute(`/display?session=${encodeURIComponent(sid)}`);
                document.documentElement.requestFullscreen?.().catch(() => undefined);
              }}
              onOpenRemoteView={(sid, pin) => {
                setActiveSessionPin(pin);
                setActiveModule('remote');
                window.history.pushState(
                  {},
                  '',
                  `/predicador?session=${encodeURIComponent(sid)}${pin ? `&pin=${encodeURIComponent(pin)}` : ''}`
                );
              }}
              onDownloadOffline={handleDownloadOffline}
            />
          )}

          {activeModule === 'ai' && (
            <AIAssistantModule
              hasActivePresentation={Boolean(activePresentation)}
              onCreatePresentationFromAI={async (payload) => {
                const newId = await handleCreatePresentation('sermon');
                if (newId) {
                  await handleUpdatePresentation(newId, {
                    title: payload.title,
                    mainScripture: payload.mainScripture,
                    objective: payload.objective,
                    introduction: payload.introduction,
                    development: payload.development,
                    conclusion: payload.conclusion,
                  });
                  setActiveModule('sermons');
                }
              }}
              onAddSlidesFromAI={async (aiSlides) => {
                let targetId = selectedPresentationId;
                if (!targetId) {
                  targetId = await handleCreatePresentation('sermon');
                }
                for (const s of aiSlides) {
                  await handleAddSlide(
                    s.template || 'explanatory_text',
                    {
                      title: s.title || '',
                      subtitle: s.subtitle || '',
                      body: s.body || '',
                      scriptureRef: s.scriptureRef || '',
                      scriptureText: s.scriptureText || '',
                    },
                    targetId
                  );
                }
                setActiveModule('editor');
              }}
            />
          )}

          {activeModule === 'settings' && (
            <SettingsModule
              user={user}
              defaultTranslation={userProfile?.defaultTranslation || 'RVR1909'}
              preferredTheme={userProfile?.preferredTheme || 'obsidian-gold'}
              cachedBundles={cachedBundles}
              onSavePreferences={async (defaultTranslation, preferredTheme) => {
                await updateDoc(doc(db, 'users', user.uid), {
                  defaultTranslation,
                  preferredTheme,
                  updatedAt: serverTimestamp(),
                });
              }}
              onRemoveCached={async (pid) => {
                await removeCachedPresentation(pid);
                await refreshOfflineList();
              }}
              onSignOut={() => signOut(auth)}
            />
          )}
        </main>
      </div>

      {/* Mobile Slide-Over Navigation Drawer */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-50 lg:hidden bg-black/75 backdrop-blur-sm flex"
          onClick={() => setMobileMenuOpen(false)}
        >
          <div
            className="w-72 bg-[#12161E] border-r border-white/10 h-full flex flex-col p-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-4 border-b border-white/10">
              <span className="font-display text-2xl font-semibold text-white">
                Púlpito Digital
              </span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="p-2 rounded-lg text-slate-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 py-3 space-y-1 overflow-y-auto">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const isActive = activeModule === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveModule(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`w-full min-h-[44px] px-3.5 rounded-xl flex items-center gap-3 text-sm font-medium ${
                      isActive
                        ? 'bg-[#D4AF37]/15 text-[#E5C158]'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
            <div className="pt-3 border-t border-white/10">
              <PWAInstallButton />
            </div>
          </div>
        </div>
      )}

      {/* Mobile Fixed Bottom Thumb Navigation (hidden in Predicador mode so Prev/Next thumb bar owns the bottom zone cleanly) */}
      {activeModule !== 'remote' && (
        <nav className="lg:hidden fixed bottom-0 inset-x-0 z-40 h-16 bg-[#12161E]/95 backdrop-blur-md border-t border-white/10 grid grid-cols-4 items-center">
          {[
            { id: 'home' as AppModule, label: 'Inicio', icon: Home },
            { id: 'sermons' as AppModule, label: 'Prédicas', icon: Mic },
            { id: 'editor' as AppModule, label: 'Editor', icon: Layers },
            { id: 'remote' as AppModule, label: 'Predicador', icon: Smartphone },
          ].map((tab) => {
            const Icon = tab.icon;
            const isActive = activeModule === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveModule(tab.id)}
                className={`h-full flex flex-col items-center justify-center gap-1 ${
                  isActive ? 'text-[#E5C158]' : 'text-slate-400'
                }`}
              >
                <Icon className="w-5 h-5" />
                <span className="text-[10px] font-medium">{tab.label}</span>
              </button>
            );
          })}
        </nav>
      )}

      <CreateWithAIModal
        open={showCreateWithAIModal}
        onClose={() => setShowCreateWithAIModal(false)}
        activePresentation={activePresentation}
        defaultBibleTranslation={userProfile?.defaultTranslation || 'RV1960'}
        onAddStudioItems={handleAddStudioItems}
      />
    </div>
  );
}
