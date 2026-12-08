import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  collection,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { User } from 'firebase/auth';
import { Html5Qrcode } from 'html5-qrcode';
import {
  BookOpen,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Clock,
  Edit3,
  Eye,
  EyeOff,
  FileText,
  Lightbulb,
  MessageSquareQuote,
  Monitor,
  Pause,
  Play,
  Power,
  QrCode,
  RotateCcw,
  Save,
  ScrollText,
  Smartphone,
  Volume2,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { SlideCanvas } from '../components/SlideCanvas';
import { db, handleFirestoreError, OperationType, signInWithGoogle } from '../firebase';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import {
  Presentation,
  ProjectionSession,
  Slide,
  SlideSpeakerCabin,
  SlideSummary,
  VideoCommand,
} from '../types';
import { resolveSlideListWithOfflineMedia } from '../utils/offlineCache';

interface RemoteControlViewProps {
  user: User | null;
  initialSessionId?: string;
  initialPin?: string;
  standalone?: boolean;
  presentations?: Presentation[];
  selectedPresentationId?: string | null;
  localSlides?: Slide[];
  onSelectPresentation?: (id: string) => void;
  onStartProjection?: (presentationId: string) => Promise<void>;
  onUpdateSlide?: (slideId: string, patch: Partial<Slide>) => Promise<void>;
  onUpdatePresentation?: (presentationId: string, patch: Partial<Presentation>) => Promise<void>;
  onExit?: () => void;
}

type ReadingFontScale = 'sm' | 'md' | 'lg';

function formatChrono(seconds: number): string {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  if (h > 0) {
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function toTimestampMs(val: unknown): number {
  if (!val) return 0;
  if (typeof val === 'object' && val !== null && 'toMillis' in val && typeof (val as { toMillis?: () => number }).toMillis === 'function') {
    return (val as { toMillis: () => number }).toMillis();
  }
  if (typeof val === 'object' && val !== null && 'seconds' in val && typeof (val as { seconds?: number }).seconds === 'number') {
    return (val as { seconds: number }).seconds * 1000;
  }
  return 0;
}

function slideToSummary(s: Slide): SlideSummary {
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
    textPosition: s.textPosition || 'center',
    textOffsetX: typeof s.textOffsetX === 'number' ? s.textOffsetX : 0,
    textOffsetY: typeof s.textOffsetY === 'number' ? s.textOffsetY : 0,
    design: s.design || {},
  };
}

export const RemoteControlView: React.FC<RemoteControlViewProps> = ({
  user,
  initialSessionId,
  initialPin,
  standalone = false,
  presentations: propPresentations,
  selectedPresentationId: propSelectedPresId,
  localSlides: propLocalSlides,
  onSelectPresentation,
  onStartProjection,
  onUpdateSlide,
  onUpdatePresentation,
  onExit,
}) => {
  const isOnline = useOnlineStatus();

  // Live session pairing state
  const [sessionId, setSessionId] = useState<string>(() => {
    if (initialSessionId) return initialSessionId.toUpperCase();
    const params = new URLSearchParams(window.location.search);
    return (params.get('session') || '').toUpperCase();
  });
  const [pinCode, setPinCode] = useState<string>(() => {
    if (initialPin) return initialPin;
    const params = new URLSearchParams(window.location.search);
    return params.get('pin') || '';
  });

  useEffect(() => {
    if (initialSessionId && initialSessionId.toUpperCase() !== sessionId) {
      setSessionId(initialSessionId.toUpperCase());
    }
  }, [initialSessionId]);

  useEffect(() => {
    if (initialPin && initialPin !== pinCode) {
      setPinCode(initialPin);
    }
  }, [initialPin]);

  const [manualCode, setManualCode] = useState(sessionId);
  const [manualPin, setManualPin] = useState(pinCode);
  const [showPairModal, setShowPairModal] = useState(false);
  const [isScanningQR, setIsScanningQR] = useState(false);
  const [scanError, setScanError] = useState<string | null>(null);
  const scannerRef = useRef<Html5Qrcode | null>(null);

  const [session, setSession] = useState<ProjectionSession | null>(null);
  const [sessionSlides, setSessionSlides] = useState<SlideSummary[]>([]);
  const [isPaired, setIsPaired] = useState(false);
  const [pairError, setPairError] = useState<string | null>(null);
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  // Standalone owner presentations & slides fallback (when opened directly on /predicador without active session)
  const [fetchedPresentations, setFetchedPresentations] = useState<Presentation[]>([]);
  const [localSelectedPresId, setLocalSelectedPresId] = useState<string | null>(
    propSelectedPresId || null
  );
  const [fetchedLocalSlides, setFetchedLocalSlides] = useState<Slide[]>([]);
  const [localSlideIndex, setLocalSlideIndex] = useState(0);
  const [startingProjection, setStartingProjection] = useState(false);

  // Owner private data (NEVER exposed on public /display)
  const [privateNotes, setPrivateNotes] = useState('');
  const [notesSaving, setNotesSaving] = useState(false);
  const [ownerPresentation, setOwnerPresentation] = useState<Presentation | null>(null);
  const [ownerActiveSlide, setOwnerActiveSlide] = useState<Slide | null>(null);

  // Predicador UI state
  const [cabinTab, setCabinTab] = useState<'slide' | 'message'>('slide');
  const [isEditMode, setIsEditMode] = useState(false);
  const [showMobilePreview, setShowMobilePreview] = useState(true);
  const [fontScale, setFontScale] = useState<ReadingFontScale>('md');

  // Inline editable drafts (synced smoothly to Firestore)
  const [cabinDraft, setCabinDraft] = useState<SlideSpeakerCabin>({});
  const [cabinDirty, setCabinDirty] = useState(false);
  const [presDraft, setPresDraft] = useState({
    centralTheme: '',
    mainScripture: '',
    introduction: '',
    development: '',
    conclusion: '',
    privateNotes: '',
  });
  const [presDirty, setPresDirty] = useState(false);

  // Live slide text quick-edit draft
  const [editingSlideText, setEditingSlideText] = useState(false);
  const [editTitle, setEditTitle] = useState('');
  const [editSubtitle, setEditSubtitle] = useState('');
  const [editBody, setEditBody] = useState('');
  const [editScriptureRef, setEditScriptureRef] = useState('');
  const [editSaving, setEditSaving] = useState(false);

  // Sermon stopwatch
  const [elapsedSec, setElapsedSec] = useState(0);
  const [timerRunning, setTimerRunning] = useState(false);

  // Touch swipe tracking on slide monitor
  const touchStartXRef = useRef<number | null>(null);
  const touchStartYRef = useRef<number | null>(null);

  useEffect(() => {
    if (!timerRunning) return;
    const id = window.setInterval(() => setElapsedSec((p) => p + 1), 1000);
    return () => window.clearInterval(id);
  }, [timerRunning]);

  // Auto-discover owner's latest active projection session when opened on phone/tablet without explicit ?session=
  useEffect(() => {
    if (!user) return;
    if (sessionId) return;
    const q = query(
      collection(db, 'projectionSessions'),
      where('ownerId', '==', user.uid),
      limit(15)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const activeRows = snap.docs
          .map((d) => d.data() as ProjectionSession)
          .filter((s) => s.status === 'active')
          .sort((a, b) => toTimestampMs(b.updatedAt) - toTimestampMs(a.updatedAt));
        if (activeRows.length > 0) {
          setSessionId(activeRows[0].id);
          setManualCode(activeRows[0].id);
        }
      },
      () => undefined
    );
    return unsub;
  }, [user, sessionId]);

  // When standalone without props, also fetch user's presentations so Predicador works even before projecting
  useEffect(() => {
    if (!user || propPresentations) return;
    const q = query(
      collection(db, 'presentations'),
      where('ownerId', '==', user.uid),
      limit(30)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const rows = snap.docs
          .map((d) => d.data() as Presentation)
          .sort((a, b) => toTimestampMs(b.updatedAt) - toTimestampMs(a.updatedAt));
        setFetchedPresentations(rows);
        setLocalSelectedPresId((prev) => {
          if (prev && rows.some((r) => r.id === prev)) return prev;
          return rows[0]?.id ?? null;
        });
      },
      () => undefined
    );
    return unsub;
  }, [user, propPresentations]);

  const availablePresentations = propPresentations ?? fetchedPresentations;
  const effectiveLocalPresId =
    propSelectedPresId || localSelectedPresId || availablePresentations[0]?.id || null;

  // Fetch slides for standalone local presentation mode (when no live projection session is active)
  useEffect(() => {
    if (!user || propLocalSlides || !effectiveLocalPresId) return;
    const q = query(
      collection(db, 'presentations', effectiveLocalPresId, 'slides'),
      where('ownerId', '==', user.uid),
      limit(100)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const ordered = snap.docs
          .map((d) => d.data() as Slide)
          .sort((a, b) => a.order - b.order);
        setFetchedLocalSlides(ordered);
      },
      () => undefined
    );
    return unsub;
  }, [user, propLocalSlides, effectiveLocalPresId]);

  const localSlidesList = useMemo(
    () => [...(propLocalSlides ?? fetchedLocalSlides)].sort((a, b) => a.order - b.order),
    [propLocalSlides, fetchedLocalSlides]
  );

  // Clamp local slide index if presentation changes
  useEffect(() => {
    setLocalSlideIndex((prev) =>
      localSlidesList.length === 0 ? 0 : Math.min(prev, localSlidesList.length - 1)
    );
  }, [localSlidesList.length, effectiveLocalPresId]);

  // QR Scanner lifecycle
  useEffect(() => {
    if (!isScanningQR) {
      if (scannerRef.current) {
        scannerRef.current.stop().catch(() => undefined);
        scannerRef.current = null;
      }
      return;
    }

    const startScanner = async () => {
      setScanError(null);
      try {
        const scanner = new Html5Qrcode('pulpito-qr-reader');
        scannerRef.current = scanner;
        await scanner.start(
          { facingMode: 'environment' },
          { fps: 10, qrbox: { width: 220, height: 220 } },
          (decodedText) => {
            try {
              const url = new URL(decodedText);
              const s = (url.searchParams.get('session') || '').toUpperCase();
              const p = url.searchParams.get('pin') || '';
              if (s) {
                setSessionId(s);
                setManualCode(s);
                if (p) {
                  setPinCode(p);
                  setManualPin(p);
                }
                setIsScanningQR(false);
                setShowPairModal(false);
              }
            } catch {
              const clean = decodedText.trim().toUpperCase();
              if (clean.length >= 4) {
                setSessionId(clean);
                setManualCode(clean);
                setIsScanningQR(false);
                setShowPairModal(false);
              }
            }
          },
          () => undefined
        );
      } catch (err) {
        setScanError(
          err instanceof Error
            ? `No se pudo iniciar la cámara: ${err.message}`
            : 'Permite el acceso a la cámara para escanear el código QR.'
        );
      }
    };

    startScanner();
    return () => {
      if (scannerRef.current) {
        scannerRef.current.stop().catch(() => undefined);
        scannerRef.current = null;
      }
    };
  }, [isScanningQR]);

  // Pair controller and subscribe to live session + private notes
  useEffect(() => {
    if (!user || !sessionId) {
      setSession(null);
      setSessionSlides([]);
      setIsPaired(false);
      return;
    }
    setPairError(null);
    let cancelled = false;

    const pairAndSubscribe = async () => {
      const sessionRef = doc(db, 'projectionSessions', sessionId);
      try {
        const snap = await getDoc(sessionRef);
        if (!snap.exists()) {
          if (!cancelled) {
            setPairError('La sesión indicada no existe o ya expiró.');
            setIsPaired(false);
          }
          return;
        }
        const data = snap.data() as ProjectionSession;
        const isOwner = data.ownerId === user.uid;

        if (!isOwner) {
          if (!pinCode) {
            if (!cancelled) {
              setPairError('Ingresa el PIN de conexión del código QR.');
              setIsPaired(false);
            }
            return;
          }
          const controllerRef = doc(db, 'projectionSessions', sessionId, 'controllers', user.uid);
          const ctrlSnap = await getDoc(controllerRef);
          if (!ctrlSnap.exists()) {
            await setDoc(controllerRef, {
              uid: user.uid,
              pinAttempt: pinCode,
              joinedAt: serverTimestamp(),
            });
          }
        }
        if (!cancelled) setIsPaired(true);
      } catch (err) {
        if (!cancelled) {
          setPairError(
            'PIN inválido o sin autorización para controlar esta sesión. Verifica el código QR.'
          );
          setIsPaired(false);
          console.error(err);
        }
        return;
      }
    };

    pairAndSubscribe();

    const unsubSession = onSnapshot(
      doc(db, 'projectionSessions', sessionId),
      async (snap) => {
        if (!snap.exists()) return;
        const data = snap.data() as ProjectionSession;
        setSession(data);
        const resolved = await resolveSlideListWithOfflineMedia(data.slidesSummary || []);
        setSessionSlides(resolved);
      },
      (err) => {
        handleFirestoreError(err, OperationType.GET, `projectionSessions/${sessionId}`);
      }
    );

    const unsubPrivate = onSnapshot(
      doc(db, 'projectionSessions', sessionId, 'privateState', 'notes'),
      (snap) => {
        if (snap.exists()) {
          setPrivateNotes((snap.data() as { notes?: string }).notes || '');
        }
      },
      () => undefined
    );

    return () => {
      cancelled = true;
      unsubSession();
      unsubPrivate();
    };
  }, [user, sessionId, pinCode]);

  // Live vs local presentation resolution
  const isLiveSessionActive = Boolean(session && isPaired && session.status === 'active');
  const activeSlides: SlideSummary[] = useMemo(() => {
    if (isLiveSessionActive && sessionSlides.length > 0) return sessionSlides;
    return localSlidesList.map(slideToSummary);
  }, [isLiveSessionActive, sessionSlides, localSlidesList]);

  const currentIndex = isLiveSessionActive
    ? Math.max(0, Math.min(session?.currentSlideIndex || 0, Math.max(0, activeSlides.length - 1)))
    : Math.max(0, Math.min(localSlideIndex, Math.max(0, activeSlides.length - 1)));

  const currentSlideSummary = activeSlides[currentIndex] || null;
  const prevSlideSummary = currentIndex > 0 ? activeSlides[currentIndex - 1] : null;
  const nextSlideSummary = currentIndex < activeSlides.length - 1 ? activeSlides[currentIndex + 1] : null;

  const activePresentationId = isLiveSessionActive
    ? session?.presentationId || null
    : effectiveLocalPresId;
  const isOwner = Boolean(
    user &&
      (isLiveSessionActive ? session?.ownerId === user.uid : Boolean(activePresentationId))
  );

  // Subscribe to owner's full presentation document (for private teaching development & outline)
  useEffect(() => {
    if (!user || !activePresentationId || !isOwner) {
      setOwnerPresentation(null);
      return;
    }
    const unsubPres = onSnapshot(
      doc(db, 'presentations', activePresentationId),
      (snap) => {
        if (snap.exists()) {
          setOwnerPresentation(snap.data() as Presentation);
        }
      },
      () => undefined
    );
    return unsubPres;
  }, [user, activePresentationId, isOwner]);

  // Subscribe to owner's active slide document (for private speakerCabin notes)
  const currentSlideId = currentSlideSummary?.id || '';
  useEffect(() => {
    if (!user || !activePresentationId || !isOwner || !currentSlideId) {
      setOwnerActiveSlide(null);
      return;
    }
    const unsubSlide = onSnapshot(
      doc(db, 'presentations', activePresentationId, 'slides', currentSlideId),
      (snap) => {
        if (snap.exists()) {
          setOwnerActiveSlide(snap.data() as Slide);
        }
      },
      () => undefined
    );
    return unsubSlide;
  }, [user, activePresentationId, isOwner, currentSlideId]);

  // Sync editable drafts when slide or presentation changes
  useEffect(() => {
    if (!cabinDirty) {
      setCabinDraft(ownerActiveSlide?.speakerCabin || {});
    }
  }, [ownerActiveSlide?.id, ownerActiveSlide?.speakerCabin, cabinDirty]);

  useEffect(() => {
    setCabinDirty(false);
    setCabinDraft(ownerActiveSlide?.speakerCabin || {});
  }, [currentSlideId]);

  useEffect(() => {
    if (!ownerPresentation || presDirty) return;
    setPresDraft({
      centralTheme: ownerPresentation.centralTheme || '',
      mainScripture: ownerPresentation.mainScripture || '',
      introduction: ownerPresentation.introduction || '',
      development: ownerPresentation.development || '',
      conclusion: ownerPresentation.conclusion || '',
      privateNotes: ownerPresentation.privateNotes || privateNotes || '',
    });
  }, [ownerPresentation, privateNotes, presDirty]);

  useEffect(() => {
    setPresDirty(false);
  }, [activePresentationId]);

  useEffect(() => {
    if (currentSlideSummary) {
      setEditTitle(currentSlideSummary.title || '');
      setEditSubtitle(currentSlideSummary.subtitle || '');
      setEditBody(currentSlideSummary.body || '');
      setEditScriptureRef(currentSlideSummary.scriptureRef || '');
    }
  }, [currentSlideId, currentSlideSummary?.title, currentSlideSummary?.subtitle, currentSlideSummary?.body, currentSlideSummary?.scriptureRef]);

  // Auto-save private speaker cabin edits from phone/tablet
  useEffect(() => {
    if (!cabinDirty || !user || !isOwner || !activePresentationId || !currentSlideId) return;
    const timer = window.setTimeout(async () => {
      try {
        if (onUpdateSlide && activePresentationId === propSelectedPresId) {
          await onUpdateSlide(currentSlideId, { speakerCabin: cabinDraft });
        } else {
          await updateDoc(
            doc(db, 'presentations', activePresentationId, 'slides', currentSlideId),
            {
              speakerCabin: cabinDraft,
              updatedAt: serverTimestamp(),
            }
          );
        }
      } catch {
        // Ignore transient offline errors
      } finally {
        setCabinDirty(false);
      }
    }, 850);
    return () => window.clearTimeout(timer);
  }, [cabinDirty, cabinDraft, user, isOwner, activePresentationId, currentSlideId, onUpdateSlide, propSelectedPresId]);

  // Auto-save full presentation development & private notes from phone/tablet
  useEffect(() => {
    if (!presDirty || !user || !isOwner || !activePresentationId) return;
    const timer = window.setTimeout(async () => {
      setNotesSaving(true);
      try {
        if (onUpdatePresentation) {
          await onUpdatePresentation(activePresentationId, presDraft);
        } else {
          await updateDoc(doc(db, 'presentations', activePresentationId), {
            ...presDraft,
            updatedAt: serverTimestamp(),
          });
          if (isLiveSessionActive && sessionId) {
            await updateDoc(doc(db, 'projectionSessions', sessionId, 'privateState', 'notes'), {
              notes: presDraft.privateNotes,
              updatedAt: serverTimestamp(),
            }).catch(() => undefined);
          }
        }
      } catch {
        // Ignore transient offline errors
      } finally {
        setNotesSaving(false);
        setPresDirty(false);
      }
    }, 950);
    return () => window.clearTimeout(timer);
  }, [presDirty, presDraft, user, isOwner, activePresentationId, isLiveSessionActive, sessionId, onUpdatePresentation]);

  const sendUpdate = async (patch: Record<string, unknown>) => {
    if (!sessionId || !session) return;
    try {
      const bc = new BroadcastChannel(`pulpito-projection-${sessionId}`);
      bc.postMessage(patch);
      bc.close();
    } catch {
      // BroadcastChannel optional
    }

    setSession((prev) => (prev ? { ...prev, ...patch } : prev));

    if (!isOnline) return;
    try {
      await updateDoc(doc(db, 'projectionSessions', sessionId), {
        ...patch,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `projectionSessions/${sessionId}`);
    }
  };

  const goToSlideIndex = (nextIdx: number) => {
    const maxIdx = Math.max(0, activeSlides.length - 1);
    const clamped = Math.max(0, Math.min(maxIdx, nextIdx));
    if (isLiveSessionActive) {
      sendUpdate({ currentSlideIndex: clamped });
    } else {
      setLocalSlideIndex(clamped);
    }
  };

  const handlePrev = () => {
    if (currentIndex <= 0) return;
    goToSlideIndex(currentIndex - 1);
  };

  const handleNext = () => {
    if (currentIndex >= activeSlides.length - 1) return;
    goToSlideIndex(currentIndex + 1);
  };

  // Keyboard navigation on tablet/desktop (when not typing)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.key === 'ArrowRight' || e.key === 'PageDown') {
        e.preventDefault();
        handleNext();
      } else if (e.key === 'ArrowLeft' || e.key === 'PageUp') {
        e.preventDefault();
        handlePrev();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  const handleTogglePlayPause = () => {
    if (!session || !isLiveSessionActive) return;
    const nextPlay = !session.isPlaying;
    const nextCmd: VideoCommand = nextPlay ? 'play' : 'pause';
    sendUpdate({
      isPlaying: nextPlay,
      videoCommand: nextCmd,
      videoCommandSeq: (session.videoCommandSeq || 0) + 1,
    });
  };

  const handleRestartVideo = () => {
    if (!session || !isLiveSessionActive) return;
    sendUpdate({
      isPlaying: true,
      videoCommand: 'restart',
      videoCommandSeq: (session.videoCommandSeq || 0) + 1,
    });
  };

  const handleVolumeChange = (vol: number) => {
    if (!session || !isLiveSessionActive) return;
    sendUpdate({ videoVolume: vol });
  };

  const handleToggleBlack = () => {
    if (!session || !isLiveSessionActive) return;
    sendUpdate({ isBlackScreen: !session.isBlackScreen });
  };

  const handleEndSession = async () => {
    if (!session || !isLiveSessionActive) return;
    await sendUpdate({ status: 'ended', isPlaying: false });
    setSessionId('');
    setSession(null);
    setIsPaired(false);
  };

  const handleSaveMobileSlideEdit = async () => {
    if (!user || !isOwner || !currentSlideSummary) return;
    setEditSaving(true);
    try {
      if (isLiveSessionActive && session) {
        const updatedSummary = (session.slidesSummary || []).map((s, i) =>
          i === currentIndex
            ? {
                ...s,
                title: editTitle,
                subtitle: editSubtitle,
                body: editBody,
                scriptureRef: editScriptureRef,
              }
            : s
        );
        await sendUpdate({ slidesSummary: updatedSummary });
      }
      if (activePresentationId) {
        await updateDoc(
          doc(db, 'presentations', activePresentationId, 'slides', currentSlideSummary.id),
          {
            title: editTitle,
            subtitle: editSubtitle,
            body: editBody,
            scriptureRef: editScriptureRef,
            updatedAt: serverTimestamp(),
          }
        ).catch(() => undefined);
      }
      setEditingSlideText(false);
    } finally {
      setEditSaving(false);
    }
  };

  // Sign-in gate when unauthenticated
  if (!user) {
    return (
      <div className="min-h-screen bg-[#0B0D11] text-slate-100 flex items-center justify-center p-5">
        <div className="max-w-md w-full bg-[#12161E] border border-white/10 rounded-2xl p-7 space-y-5 text-center">
          <Smartphone className="w-10 h-10 text-[#D4AF37] mx-auto" />
          <div className="space-y-2">
            <p className="text-xs font-medium text-[#E5C158]">Ventana Predicador · Teléfono y Tablet</p>
            <h1 className="font-display text-3xl font-semibold text-white">
              Predicador
            </h1>
            <p className="text-sm text-slate-400">
              Inicia sesión con tu cuenta de Google para abrir tu guía privada y cambiar de diapositiva en tiempo real desde tu celular o tablet.
            </p>
          </div>
          {sessionId && (
            <div className="py-2.5 px-4 rounded-xl bg-[#0B0D11] border border-white/10 text-xs font-mono-ui text-[#E5C158]">
              Sesión detectada: {sessionId}
            </div>
          )}
          {authError && (
            <p className="text-xs text-amber-200 bg-amber-500/10 border border-amber-500/30 rounded-xl p-3 text-left">
              {authError}
            </p>
          )}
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
            className="w-full min-h-[48px] rounded-xl bg-[#D4AF37] text-[#0B0D11] font-semibold text-sm hover:bg-[#E5C158] disabled:opacity-60 transition-colors"
          >
            {signingIn ? 'Abriendo Google...' : 'Conectar con Google'}
          </button>
        </div>
      </div>
    );
  }

  // If URL had an explicit ?session= that failed PIN pairing (non-owner guest controller)
  const needsExplicitPairing = Boolean(sessionId && !isPaired && pairError);

  const presentationTitle =
    (isLiveSessionActive ? session?.presentationTitle : ownerPresentation?.title) ||
    availablePresentations.find((p) => p.id === effectiveLocalPresId)?.title ||
    'Predicador';

  const totalSlides = activeSlides.length;
  const progressPct = totalSlides > 0 ? Math.round(((currentIndex + 1) / totalSlides) * 100) : 0;
  const isVideoSlide = currentSlideSummary?.template === 'fullscreen_video';

  const bodyTextClass =
    fontScale === 'lg'
      ? 'text-[19px] sm:text-[21px] leading-[1.7]'
      : fontScale === 'sm'
      ? 'text-[14px] sm:text-[15px] leading-[1.6]'
      : 'text-[16px] sm:text-[17px] leading-[1.65]';

  const headingTextClass =
    fontScale === 'lg'
      ? 'text-2xl sm:text-3xl'
      : fontScale === 'sm'
      ? 'text-lg sm:text-xl'
      : 'text-xl sm:text-2xl';

  const patchCabinField = (field: keyof SlideSpeakerCabin, value: string) => {
    setCabinDraft((prev) => ({ ...prev, [field]: value }));
    setCabinDirty(true);
  };

  const patchPresField = (field: keyof typeof presDraft, value: string) => {
    setPresDraft((prev) => ({ ...prev, [field]: value }));
    setPresDirty(true);
  };

  const handleTouchStart = (e: React.TouchEvent) => {
    touchStartXRef.current = e.touches[0]?.clientX ?? null;
    touchStartYRef.current = e.touches[0]?.clientY ?? null;
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (touchStartXRef.current === null || touchStartYRef.current === null) return;
    const dx = (e.changedTouches[0]?.clientX ?? 0) - touchStartXRef.current;
    const dy = (e.changedTouches[0]?.clientY ?? 0) - touchStartYRef.current;
    touchStartXRef.current = null;
    touchStartYRef.current = null;
    if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.4) {
      if (dx < 0) handleNext();
      else handlePrev();
    }
  };

  return (
    <div
      className={`${
        standalone ? 'min-h-screen' : 'min-h-[calc(100vh-5rem)]'
      } bg-[#0B0D11] text-slate-100 flex flex-col pb-24 lg:pb-6`}
    >
      {/* Compact Top Bar (<= 52px on standalone mobile so sticky total stays <= 15%) */}
      <header
        className={`${
          standalone ? 'sticky top-0 z-30 h-[52px] px-3 sm:px-5 bg-[#12161E]/95 backdrop-blur-md border-b border-white/10' : 'rounded-2xl bg-[#12161E] border border-white/10 px-3.5 py-2.5 mb-3'
        } flex items-center justify-between gap-2`}
      >
        <div className="flex items-center gap-2 min-w-0 flex-1">
          {standalone && onExit && (
            <button
              type="button"
              onClick={onExit}
              className="min-h-[40px] min-w-[40px] -ml-1 rounded-xl text-slate-300 hover:text-white hover:bg-white/10 flex items-center justify-center shrink-0"
              aria-label="Volver a Púlpito Digital"
            >
              <ChevronLeft className="w-5 h-5" />
            </button>
          )}
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 text-[11px] font-medium text-[#E5C158] leading-tight">
              <EyeOff className="w-3 h-3 shrink-0" />
              <span className="truncate">
                Predicador ·{' '}
                {isLiveSessionActive
                  ? isOnline
                    ? `En vivo ${sessionId}`
                    : `Local ${sessionId}`
                  : 'Privada (no se proyecta)'}
              </span>
            </div>
            <h1 className="text-sm sm:text-base font-semibold text-white truncate leading-snug">
              {presentationTitle}
            </h1>
          </div>
        </div>

        {/* Compact Utility Controls: Stopwatch + Reading Size + QR Link */}
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setTimerRunning((p) => !p)}
            title={timerRunning ? 'Pausar cronómetro' : 'Iniciar cronómetro'}
            className={`min-h-[38px] px-2.5 rounded-xl border text-xs font-mono-ui tabular-nums flex items-center gap-1.5 whitespace-nowrap ${
              timerRunning
                ? 'bg-[#D4AF37]/15 border-[#D4AF37]/40 text-[#E5C158]'
                : 'bg-[#0B0D11] border-white/10 text-slate-200'
            }`}
          >
            <Clock className="w-3.5 h-3.5 shrink-0" />
            <span>{formatChrono(elapsedSec)}</span>
          </button>

          {elapsedSec > 0 && (
            <button
              type="button"
              onClick={() => {
                setTimerRunning(false);
                setElapsedSec(0);
              }}
              aria-label="Reiniciar cronómetro"
              className="min-h-[38px] min-w-[36px] rounded-xl bg-[#0B0D11] border border-white/10 text-slate-400 hover:text-white flex items-center justify-center"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          )}

          <button
            type="button"
            onClick={() =>
              setFontScale((prev) => (prev === 'sm' ? 'md' : prev === 'md' ? 'lg' : 'sm'))
            }
            title="Cambiar tamaño de lectura"
            className="min-h-[38px] px-2.5 rounded-xl bg-[#0B0D11] border border-white/10 text-xs font-semibold text-slate-200 hover:border-[#D4AF37]/50 whitespace-nowrap"
          >
            {fontScale === 'lg' ? 'A++' : fontScale === 'md' ? 'A+' : 'A'}
          </button>

          <button
            type="button"
            onClick={() => setShowPairModal(true)}
            title="Conectar a sesión por QR o código"
            className="min-h-[38px] min-w-[38px] px-2.5 rounded-xl bg-[#0B0D11] border border-white/10 text-slate-200 hover:border-[#D4AF37]/50 flex items-center justify-center gap-1 text-xs whitespace-nowrap"
          >
            <QrCode className="w-4 h-4 text-[#D4AF37]" />
            <span className="hidden sm:inline">Enlazar</span>
          </button>
        </div>
      </header>

      {/* Main Content Wrapper (Mobile-first 1-col, Tablet/Desktop 2-col cockpit) */}
      <div
        className={`flex-1 w-full max-w-7xl mx-auto ${
          standalone ? 'px-3 sm:px-5 py-3' : 'px-0 py-0'
        } space-y-3`}
      >
        {/* Presentation Switcher & Live Projection Launcher when NOT yet live */}
        {!isLiveSessionActive && (
          <div className="bg-[#12161E] border border-white/10 rounded-2xl p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="flex items-center gap-2 min-w-0 flex-1">
              {availablePresentations.length > 0 ? (
                <select
                  value={effectiveLocalPresId || ''}
                  onChange={(e) => {
                    setLocalSelectedPresId(e.target.value);
                    onSelectPresentation?.(e.target.value);
                  }}
                  aria-label="Seleccionar presentación"
                  className="flex-1 min-w-0 h-11 px-3 rounded-xl bg-[#0B0D11] border border-white/15 text-sm font-medium text-white focus:outline-none focus:border-[#D4AF37]"
                >
                  {availablePresentations.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.title}
                    </option>
                  ))}
                </select>
              ) : (
                <span className="text-xs text-slate-400">
                  No hay presentaciones todavía o enlaza una sesión con código QR.
                </span>
              )}
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {onStartProjection && effectiveLocalPresId && totalSlides > 0 && (
                <button
                  type="button"
                  disabled={startingProjection}
                  onClick={async () => {
                    setStartingProjection(true);
                    try {
                      await onStartProjection(effectiveLocalPresId);
                    } finally {
                      setStartingProjection(false);
                    }
                  }}
                  className="flex-1 sm:flex-none min-h-[44px] px-4 rounded-xl bg-[#D4AF37] hover:bg-[#E5C158] text-[#0B0D11] text-xs font-bold flex items-center justify-center gap-1.5 whitespace-nowrap"
                >
                  <Monitor className="w-4 h-4" />
                  <span>{startingProjection ? 'Conectando...' : 'Proyectar en TV'}</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowPairModal(true)}
                className="min-h-[44px] px-3.5 rounded-xl bg-white/8 hover:bg-white/15 border border-white/10 text-xs font-medium text-white flex items-center justify-center gap-1.5 whitespace-nowrap"
              >
                <QrCode className="w-4 h-4 text-[#D4AF37]" />
                <span>Escanear QR</span>
              </button>
            </div>
          </div>
        )}

        {/* Pairing Error Notice (for non-owner guest links needing PIN) */}
        {needsExplicitPairing && (
          <div className="bg-amber-500/10 border border-amber-500/35 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <p className="text-xs text-amber-200">{pairError}</p>
            <button
              type="button"
              onClick={() => setShowPairModal(true)}
              className="min-h-[40px] px-4 rounded-xl bg-[#D4AF37] text-[#0B0D11] text-xs font-bold whitespace-nowrap shrink-0"
            >
              Ingresar PIN / Escanear QR
            </button>
          </div>
        )}

        {/* Progress Bar + Quick Horizontal Slide Selector (1 tap to jump to any slide) */}
        {totalSlides > 0 && (
          <div className="bg-[#12161E] border border-white/10 rounded-2xl p-3 space-y-2.5">
            <div className="flex items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2 min-w-0">
                <span className="font-mono-ui font-semibold text-[#E5C158] tabular-nums shrink-0">
                  {currentIndex + 1} / {totalSlides}
                </span>
                <span className="text-slate-400 truncate">
                  {currentSlideSummary?.title || `Diapositiva ${currentIndex + 1}`}
                </span>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {!isOnline && (
                  <span className="text-[11px] text-amber-300 flex items-center gap-1">
                    <WifiOff className="w-3 h-3" />
                    <span>Offline</span>
                  </span>
                )}
                {isLiveSessionActive && isOnline && (
                  <span className="text-[11px] text-emerald-300 flex items-center gap-1">
                    <Wifi className="w-3 h-3" />
                    <span>TV sincronizada</span>
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => setShowMobilePreview((v) => !v)}
                  className="lg:hidden min-h-[32px] px-2.5 rounded-lg bg-[#0B0D11] border border-white/10 text-[11px] font-medium text-slate-300 flex items-center gap-1 whitespace-nowrap"
                >
                  {showMobilePreview ? (
                    <>
                      <ChevronUp className="w-3.5 h-3.5" />
                      <span>Ocultar TV</span>
                    </>
                  ) : (
                    <>
                      <ChevronDown className="w-3.5 h-3.5" />
                      <span>Ver TV</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            <div className="w-full h-1.5 rounded-full bg-white/10 overflow-hidden">
              <div
                className="h-full bg-[#D4AF37] transition-all duration-200"
                style={{ width: `${progressPct}%` }}
              />
            </div>

            <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
              {activeSlides.map((s, idx) => {
                const isActive = idx === currentIndex;
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => goToSlideIndex(idx)}
                    className={`min-h-[40px] px-3 rounded-xl border text-xs font-medium flex items-center gap-1.5 shrink-0 max-w-[190px] transition-colors ${
                      isActive
                        ? 'bg-[#D4AF37] border-[#D4AF37] text-[#0B0D11] font-bold'
                        : 'bg-[#0B0D11] border-white/10 text-slate-300 hover:border-white/25'
                    }`}
                  >
                    <span className="font-mono-ui tabular-nums opacity-80">
                      {String(idx + 1).padStart(2, '0')}
                    </span>
                    <span className="truncate">
                      {s.title || s.scriptureRef || `Diapositiva ${idx + 1}`}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Responsive 2-Column Cockpit: Left = Live TV Monitor & Controls | Right = Predicador Reading & Notes */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          {/* LEFT COLUMN: Slide Monitor + Next Slide + Desktop/Tablet Prev/Next + Live TV Controls */}
          <div
            className={`lg:col-span-5 space-y-3 ${
              showMobilePreview ? 'block' : 'hidden lg:block'
            }`}
          >
            <div
              onTouchStart={handleTouchStart}
              onTouchEnd={handleTouchEnd}
              className="bg-[#12161E] border border-white/10 rounded-2xl p-3 space-y-2.5"
            >
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span className="truncate">
                  {isLiveSessionActive ? 'En pantalla TV ahora' : 'Vista previa 16:9'}
                  {session?.isBlackScreen ? ' · Pantalla en negro' : ''}
                </span>
                <span className="text-[11px] text-slate-500 hidden sm:inline">
                  Desliza para cambiar
                </span>
              </div>

              <div className="rounded-xl overflow-hidden border border-white/15">
                {currentSlideSummary ? (
                  <SlideCanvas
                    slide={currentSlideSummary}
                    isBlackScreen={isLiveSessionActive && Boolean(session?.isBlackScreen)}
                    compact
                  />
                ) : (
                  <div className="aspect-video bg-[#0B0D11] flex items-center justify-center text-xs text-slate-500">
                    Sin diapositivas disponibles
                  </div>
                )}
              </div>

              {/* Compact Next Slide Strip */}
              <div className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl bg-[#0B0D11] border border-white/8 text-xs">
                <span className="text-slate-400 shrink-0">Siguiente:</span>
                <span className="text-slate-200 font-medium truncate flex-1 text-right">
                  {nextSlideSummary
                    ? `${currentIndex + 2}. ${
                        nextSlideSummary.title ||
                        nextSlideSummary.scriptureRef ||
                        `Diapositiva ${currentIndex + 2}`
                      }`
                    : 'Fin de la presentación'}
                </span>
              </div>
            </div>

            {/* Desktop & Landscape Tablet Primary Slide Controls (Mobile uses Fixed Bottom Thumb Bar) */}
            <div className="hidden lg:grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={handlePrev}
                disabled={currentIndex <= 0 || totalSlides === 0}
                className="min-h-[56px] px-4 rounded-2xl bg-[#12161E] border border-white/10 hover:border-white/25 active:scale-[0.98] disabled:opacity-35 flex items-center gap-2 text-left transition-all"
              >
                <ChevronLeft className="w-5 h-5 text-slate-300 shrink-0" />
                <div className="min-w-0">
                  <span className="block text-[10px] text-slate-400">Anterior</span>
                  <span className="block text-sm font-semibold text-white truncate">
                    {prevSlideSummary
                      ? prevSlideSummary.title || `Diapositiva ${currentIndex}`
                      : 'Inicio'}
                  </span>
                </div>
              </button>
              <button
                type="button"
                onClick={handleNext}
                disabled={currentIndex >= totalSlides - 1 || totalSlides === 0}
                className="min-h-[56px] px-4 rounded-2xl bg-[#D4AF37] hover:bg-[#E5C158] active:scale-[0.98] disabled:opacity-35 flex items-center justify-between gap-2 text-right transition-all"
              >
                <div className="min-w-0 flex-1">
                  <span className="block text-[10px] text-[#0B0D11]/75 font-medium">Siguiente</span>
                  <span className="block text-sm font-bold text-[#0B0D11] truncate">
                    {nextSlideSummary
                      ? nextSlideSummary.title || `Diapositiva ${currentIndex + 2}`
                      : 'Fin'}
                  </span>
                </div>
                <ChevronRight className="w-5 h-5 text-[#0B0D11] shrink-0" />
              </button>
            </div>

            {/* Live TV Controls (Black screen, Video playback, End projection) */}
            {isLiveSessionActive && (
              <div className="bg-[#12161E] border border-white/10 rounded-2xl p-3 space-y-2.5">
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={handleToggleBlack}
                    className={`min-h-[44px] px-3 rounded-xl border text-xs font-semibold flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors ${
                      session?.isBlackScreen
                        ? 'bg-emerald-500/20 border-emerald-500/40 text-emerald-200'
                        : 'bg-[#0B0D11] border-white/10 text-white hover:border-white/25'
                    }`}
                  >
                    {session?.isBlackScreen ? (
                      <>
                        <Eye className="w-4 h-4" />
                        <span>Volver a TV</span>
                      </>
                    ) : (
                      <>
                        <EyeOff className="w-4 h-4" />
                        <span>Pantalla negra</span>
                      </>
                    )}
                  </button>

                  {isVideoSlide ? (
                    <button
                      type="button"
                      onClick={handleTogglePlayPause}
                      className="min-h-[44px] px-3 rounded-xl bg-[#0B0D11] border border-white/10 hover:border-[#D4AF37]/40 text-xs font-semibold text-white flex items-center justify-center gap-1.5 whitespace-nowrap"
                    >
                      {session?.isPlaying ? (
                        <>
                          <Pause className="w-4 h-4 text-[#D4AF37]" />
                          <span>Pausar video</span>
                        </>
                      ) : (
                        <>
                          <Play className="w-4 h-4 text-[#D4AF37]" />
                          <span>Reproducir</span>
                        </>
                      )}
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={handleEndSession}
                      className="min-h-[44px] px-3 rounded-xl bg-red-500/10 hover:bg-red-500/20 border border-red-500/25 text-xs font-semibold text-red-200 flex items-center justify-center gap-1.5 whitespace-nowrap"
                    >
                      <Power className="w-4 h-4" />
                      <span>Finalizar TV</span>
                    </button>
                  )}
                </div>

                {isVideoSlide && (
                  <div className="flex items-center gap-2.5 pt-2 border-t border-white/10">
                    <button
                      type="button"
                      onClick={handleRestartVideo}
                      className="min-h-[36px] px-2.5 rounded-lg bg-white/8 text-xs text-slate-200 flex items-center gap-1 whitespace-nowrap"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>Reiniciar</span>
                    </button>
                    <Volume2 className="w-4 h-4 text-[#D4AF37] shrink-0" />
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.05}
                      value={session?.videoVolume ?? 1}
                      onChange={(e) => handleVolumeChange(Number(e.target.value))}
                      className="w-full accent-[#D4AF37] h-2 cursor-pointer"
                    />
                    <span className="text-xs font-mono-ui text-slate-400 tabular-nums w-9 text-right">
                      {Math.round((session?.videoVolume ?? 1) * 100)}%
                    </span>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* RIGHT COLUMN (PRIMARY ON PHONE/TABLET): PREDICADOR GUIDE & FULL TEACHING */}
          <div className="lg:col-span-7 bg-[#12161E] border border-white/10 rounded-2xl p-4 sm:p-5 space-y-4">
            {/* Sub-Tabs + Reading/Edit Toggle */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#0B0D11] border border-white/10 flex-1">
                <button
                  type="button"
                  onClick={() => setCabinTab('slide')}
                  className={`min-h-[42px] px-3 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors ${
                    cabinTab === 'slide'
                      ? 'bg-[#D4AF37] text-[#0B0D11]'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  <Lightbulb className="w-3.5 h-3.5 shrink-0" />
                  <span>Guía de esta diapositiva</span>
                </button>
                <button
                  type="button"
                  onClick={() => setCabinTab('message')}
                  className={`min-h-[42px] px-3 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors ${
                    cabinTab === 'message'
                      ? 'bg-[#D4AF37] text-[#0B0D11]'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  <ScrollText className="w-3.5 h-3.5 shrink-0" />
                  <span>Desarrollo completo</span>
                </button>
              </div>

              {isOwner && (
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => setIsEditMode((v) => !v)}
                    className={`min-h-[42px] px-3.5 rounded-xl border text-xs font-semibold flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors ${
                      isEditMode
                        ? 'bg-[#D4AF37]/20 border-[#D4AF37] text-[#E5C158]'
                        : 'bg-[#0B0D11] border-white/10 text-slate-200 hover:border-white/25'
                    }`}
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    <span>{isEditMode ? 'Listo (Lectura)' : 'Editar notas'}</span>
                  </button>
                  {currentSlideSummary && (
                    <button
                      type="button"
                      onClick={() => setEditingSlideText((v) => !v)}
                      className={`min-h-[42px] px-3 rounded-xl border text-xs font-medium flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors ${
                        editingSlideText
                          ? 'bg-white/15 border-white/30 text-white'
                          : 'bg-[#0B0D11] border-white/10 text-slate-300 hover:text-white'
                      }`}
                    >
                      <span>Texto TV</span>
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* Quick Live Slide Text Editor (Updates TV in real time) */}
            {editingSlideText && isOwner && currentSlideSummary && (
              <div className="p-3.5 rounded-xl bg-[#0B0D11] border border-[#D4AF37]/30 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-[#E5C158]">
                    Editar texto proyectado en TV (Diapositiva {currentIndex + 1})
                  </span>
                  <button
                    type="button"
                    onClick={() => setEditingSlideText(false)}
                    className="p-1 text-slate-400 hover:text-white"
                    aria-label="Cerrar edición de texto TV"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
                <input
                  type="text"
                  value={editTitle}
                  onChange={(e) => setEditTitle(e.target.value)}
                  placeholder="Título de la diapositiva"
                  className="w-full h-11 px-3 rounded-xl bg-[#12161E] border border-white/10 text-sm text-white focus:outline-none focus:border-[#D4AF37]"
                />
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={editSubtitle}
                    onChange={(e) => setEditSubtitle(e.target.value)}
                    placeholder="Subtítulo o contexto"
                    className="w-full h-11 px-3 rounded-xl bg-[#12161E] border border-white/10 text-xs text-slate-200 focus:outline-none focus:border-[#D4AF37]"
                  />
                  <input
                    type="text"
                    value={editScriptureRef}
                    onChange={(e) => setEditScriptureRef(e.target.value)}
                    placeholder="Cita bíblica (ej. Lucas 2:49)"
                    className="w-full h-11 px-3 rounded-xl bg-[#12161E] border border-white/10 text-xs text-[#E5C158] focus:outline-none focus:border-[#D4AF37]"
                  />
                </div>
                <textarea
                  rows={3}
                  value={editBody}
                  onChange={(e) => setEditBody(e.target.value)}
                  placeholder="Texto principal visible en pantalla..."
                  className="w-full px-3 py-2 rounded-xl bg-[#12161E] border border-white/10 text-sm text-slate-100 focus:outline-none focus:border-[#D4AF37]"
                />
                <button
                  type="button"
                  onClick={handleSaveMobileSlideEdit}
                  disabled={editSaving}
                  className="w-full min-h-[44px] rounded-xl bg-[#D4AF37] hover:bg-[#E5C158] text-[#0B0D11] text-xs font-bold flex items-center justify-center gap-1.5"
                >
                  <Save className="w-4 h-4" />
                  <span>{editSaving ? 'Actualizando TV...' : 'Aplicar cambio en TV'}</span>
                </button>
              </div>
            )}

            {/* TAB 1: GUÍA DE ESTA DIAPOSITIVA */}
            {cabinTab === 'slide' ? (
              !currentSlideSummary ? (
                <div className="py-10 text-center space-y-2">
                  <p className="text-sm text-slate-400">
                    Selecciona una presentación o enlaza tu sesión en vivo para ver la guía de cada diapositiva.
                  </p>
                </div>
              ) : isEditMode && isOwner ? (
                <div className="space-y-3.5">
                  <div className="flex items-center justify-between text-[11px] text-slate-400">
                    <span>Guardado automático en tu cabina privada</span>
                    <span className="text-[#E5C158]">
                      {cabinDirty ? 'Guardando...' : 'Sincronizado'}
                    </span>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-400 mb-1">
                      Tema de la diapositiva actual
                    </label>
                    <input
                      type="text"
                      value={cabinDraft.topic ?? ''}
                      onChange={(e) => patchCabinField('topic', e.target.value)}
                      maxLength={250}
                      placeholder={currentSlideSummary.title || 'Ej. Punto 1: Fidelidad en lo poco'}
                      className="w-full h-11 px-3.5 rounded-xl bg-[#0B0D11] border border-white/12 text-sm text-white focus:outline-none focus:border-[#D4AF37]"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-400 mb-1">
                      Explicación y contexto bíblico
                    </label>
                    <textarea
                      rows={4}
                      value={cabinDraft.biblicalContext ?? ''}
                      onChange={(e) => patchCabinField('biblicalContext', e.target.value)}
                      maxLength={3000}
                      placeholder="Contexto histórico, trasfondo del pasaje y explicación teológica..."
                      className="w-full px-3.5 py-2.5 rounded-xl bg-[#0B0D11] border border-white/12 text-sm leading-relaxed text-white focus:outline-none focus:border-[#D4AF37]"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-400 mb-1">
                      Ideas principales
                    </label>
                    <textarea
                      rows={3}
                      value={cabinDraft.keyIdeas ?? ''}
                      onChange={(e) => patchCabinField('keyIdeas', e.target.value)}
                      maxLength={2000}
                      placeholder="• Verdad central · Aplicación práctica..."
                      className="w-full px-3.5 py-2.5 rounded-xl bg-[#0B0D11] border border-white/12 text-sm leading-relaxed text-white focus:outline-none focus:border-[#D4AF37]"
                    />
                  </div>

                  <div>
                    <label className="flex items-center gap-1.5 text-xs font-medium text-[#E5C158] mb-1">
                      <MessageSquareQuote className="w-3.5 h-3.5" />
                      <span>Frases que debo recordar</span>
                    </label>
                    <textarea
                      rows={3}
                      value={cabinDraft.rememberPhrases ?? ''}
                      onChange={(e) => patchCabinField('rememberPhrases', e.target.value)}
                      maxLength={1500}
                      placeholder="Frases clave, transiciones o énfasis importantes..."
                      className="w-full px-3.5 py-2.5 rounded-xl bg-[#0B0D11] border border-[#D4AF37]/25 text-sm leading-relaxed text-white focus:outline-none focus:border-[#D4AF37]"
                    />
                  </div>

                  <div>
                    <label className="flex items-center gap-1.5 text-xs font-medium text-slate-400 mb-1">
                      <FileText className="w-3.5 h-3.5" />
                      <span>Notas personales de esta diapositiva</span>
                    </label>
                    <textarea
                      rows={3}
                      value={cabinDraft.privateSlideNotes ?? ''}
                      onChange={(e) => patchCabinField('privateSlideNotes', e.target.value)}
                      maxLength={2500}
                      placeholder="Pausas, testimonios, indicaciones de voz o llamados..."
                      className="w-full px-3.5 py-2.5 rounded-xl bg-[#0B0D11] border border-white/12 text-sm leading-relaxed text-white focus:outline-none focus:border-[#D4AF37]"
                    />
                  </div>
                </div>
              ) : (
                /* OPTIMIZED PULPIT READING MODE FOR PHONE & TABLET */
                <div className="space-y-4">
                  {/* Slide Topic & Headline */}
                  <div className="pb-3 border-b border-white/10 space-y-1">
                    <p className="text-xs font-medium text-slate-400">
                      Tema de la diapositiva {currentIndex + 1}
                    </p>
                    <h2
                      className={`font-display font-semibold text-white leading-snug text-balance ${headingTextClass}`}
                    >
                      {cabinDraft.topic || currentSlideSummary.title || `Diapositiva ${currentIndex + 1}`}
                    </h2>
                    {currentSlideSummary.subtitle && (
                      <p className="text-sm text-slate-400">{currentSlideSummary.subtitle}</p>
                    )}
                  </div>

                  {/* Scripture Reference Card */}
                  {(currentSlideSummary.scriptureRef || currentSlideSummary.scriptureText) && (
                    <div className="p-4 rounded-xl bg-[#0B0D11] border border-[#D4AF37]/30 space-y-1.5">
                      <div className="flex items-center gap-1.5 text-xs font-mono-ui font-semibold text-[#E5C158]">
                        <BookOpen className="w-4 h-4 shrink-0" />
                        <span>{currentSlideSummary.scriptureRef || 'Versículo de referencia'}</span>
                      </div>
                      {currentSlideSummary.scriptureText && (
                        <p className={`font-display text-amber-50/95 whitespace-pre-wrap ${bodyTextClass}`}>
                          “{currentSlideSummary.scriptureText}”
                        </p>
                      )}
                    </div>
                  )}

                  {/* Slide Body Content if present */}
                  {currentSlideSummary.body && (
                    <div className="space-y-1">
                      <p className="text-xs font-medium text-slate-400">Texto en pantalla</p>
                      <p className={`text-slate-200 whitespace-pre-wrap ${bodyTextClass}`}>
                        {currentSlideSummary.body}
                      </p>
                    </div>
                  )}

                  {/* Biblical Context & Explanation */}
                  {cabinDraft.biblicalContext && (
                    <div className="pt-3 border-t border-white/10 space-y-1.5">
                      <p className="text-xs font-medium text-slate-400">
                        Explicación y contexto bíblico
                      </p>
                      <p className={`text-slate-100 whitespace-pre-wrap ${bodyTextClass}`}>
                        {cabinDraft.biblicalContext}
                      </p>
                    </div>
                  )}

                  {/* Key Ideas */}
                  {cabinDraft.keyIdeas && (
                    <div className="pt-3 border-t border-white/10 space-y-1.5">
                      <p className="text-xs font-medium text-slate-400">Ideas principales</p>
                      <p className={`text-slate-100 whitespace-pre-wrap ${bodyTextClass}`}>
                        {cabinDraft.keyIdeas}
                      </p>
                    </div>
                  )}

                  {/* Phrases to Remember */}
                  {cabinDraft.rememberPhrases && (
                    <div className="p-4 rounded-xl bg-[#0B0D11] border border-[#D4AF37]/30 space-y-1.5">
                      <div className="flex items-center gap-1.5 text-xs font-semibold text-[#E5C158]">
                        <MessageSquareQuote className="w-4 h-4 shrink-0" />
                        <span>Frases que debo recordar</span>
                      </div>
                      <p className={`text-white font-medium whitespace-pre-wrap ${bodyTextClass}`}>
                        {cabinDraft.rememberPhrases}
                      </p>
                    </div>
                  )}

                  {/* Private Slide Notes */}
                  {cabinDraft.privateSlideNotes && (
                    <div className="pt-3 border-t border-white/10 space-y-1.5">
                      <p className="text-xs font-medium text-slate-400">
                        Notas personales de esta diapositiva
                      </p>
                      <p className={`text-amber-100/90 whitespace-pre-wrap ${bodyTextClass}`}>
                        {cabinDraft.privateSlideNotes}
                      </p>
                    </div>
                  )}

                  {/* Empty private notes prompt */}
                  {isOwner &&
                    !cabinDraft.biblicalContext &&
                    !cabinDraft.keyIdeas &&
                    !cabinDraft.rememberPhrases &&
                    !cabinDraft.privateSlideNotes && (
                      <div className="p-4 rounded-xl bg-[#0B0D11] border border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <p className="text-xs text-slate-400">
                          Aún no hay apuntes privados en esta diapositiva. Puedes agregarlos ahora mismo desde aquí o desde el editor.
                        </p>
                        <button
                          type="button"
                          onClick={() => setIsEditMode(true)}
                          className="min-h-[40px] px-3.5 rounded-xl bg-white/8 hover:bg-white/15 border border-white/10 text-xs font-semibold text-[#E5C158] whitespace-nowrap shrink-0"
                        >
                          Agregar apuntes
                        </button>
                      </div>
                    )}
                </div>
              )
            ) : (
              /* TAB 2: DESARROLLO COMPLETO DEL MENSAJE */
              isEditMode && isOwner ? (
                <div className="space-y-3.5">
                  <div className="flex items-center justify-between text-[11px] text-slate-400">
                    <span>Desarrollo privado completo (nunca visible en TV)</span>
                    <span className="text-[#E5C158]">
                      {presDirty || notesSaving ? 'Guardando...' : 'Sincronizado'}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div>
                      <label className="block text-xs text-slate-400 mb-1">Pasaje principal</label>
                      <input
                        type="text"
                        value={presDraft.mainScripture}
                        onChange={(e) => patchPresField('mainScripture', e.target.value)}
                        maxLength={300}
                        placeholder="Ej. Lucas 2:49"
                        className="w-full h-11 px-3.5 rounded-xl bg-[#0B0D11] border border-white/12 text-sm text-[#E5C158] focus:outline-none focus:border-[#D4AF37]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs text-slate-400 mb-1">Tema central</label>
                      <input
                        type="text"
                        value={presDraft.centralTheme}
                        onChange={(e) => patchPresField('centralTheme', e.target.value)}
                        maxLength={300}
                        placeholder="Tema del mensaje"
                        className="w-full h-11 px-3.5 rounded-xl bg-[#0B0D11] border border-white/12 text-sm text-white focus:outline-none focus:border-[#D4AF37]"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs text-slate-400 mb-1">Introducción</label>
                    <textarea
                      rows={3}
                      value={presDraft.introduction}
                      onChange={(e) => patchPresField('introduction', e.target.value)}
                      maxLength={10000}
                      placeholder="Cómo abrirás el mensaje..."
                      className="w-full px-3.5 py-2.5 rounded-xl bg-[#0B0D11] border border-white/12 text-sm leading-relaxed text-white focus:outline-none focus:border-[#D4AF37]"
                    />
                  </div>

                  <div>
                    <label className="block text-xs text-slate-400 mb-1">
                      Desarrollo completo de la enseñanza
                    </label>
                    <textarea
                      rows={6}
                      value={presDraft.development}
                      onChange={(e) => patchPresField('development', e.target.value)}
                      maxLength={30000}
                      placeholder="Bosquejo completo, puntos principales y argumento bíblico..."
                      className="w-full px-3.5 py-2.5 rounded-xl bg-[#0B0D11] border border-white/12 text-sm leading-relaxed text-white focus:outline-none focus:border-[#D4AF37]"
                    />
                  </div>

                  <div>
                    <label className="block text-xs text-slate-400 mb-1">Conclusión y llamado</label>
                    <textarea
                      rows={3}
                      value={presDraft.conclusion}
                      onChange={(e) => patchPresField('conclusion', e.target.value)}
                      maxLength={10000}
                      placeholder="Cierre y oración final..."
                      className="w-full px-3.5 py-2.5 rounded-xl bg-[#0B0D11] border border-white/12 text-sm leading-relaxed text-white focus:outline-none focus:border-[#D4AF37]"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-[#E5C158] mb-1">
                      Notas privadas generales del predicador
                    </label>
                    <textarea
                      rows={4}
                      value={presDraft.privateNotes}
                      onChange={(e) => patchPresField('privateNotes', e.target.value)}
                      maxLength={20000}
                      placeholder="Apuntes personales privados de todo el mensaje..."
                      className="w-full px-3.5 py-2.5 rounded-xl bg-[#0B0D11] border border-[#D4AF37]/25 text-sm leading-relaxed text-slate-100 focus:outline-none focus:border-[#D4AF37]"
                    />
                  </div>
                </div>
              ) : (
                /* CLEAN FULL-MESSAGE READING VIEW */
                <div className="space-y-4">
                  {(presDraft.mainScripture || presDraft.centralTheme) && (
                    <div className="pb-3 border-b border-white/10 space-y-1">
                      {presDraft.mainScripture && (
                        <p className="text-xs font-mono-ui text-[#E5C158]">
                          {presDraft.mainScripture}
                        </p>
                      )}
                      {presDraft.centralTheme && (
                        <h2 className={`font-display font-semibold text-white ${headingTextClass}`}>
                          {presDraft.centralTheme}
                        </h2>
                      )}
                    </div>
                  )}

                  {presDraft.introduction && (
                    <div className="space-y-1.5">
                      <p className="text-xs font-medium text-slate-400">Introducción</p>
                      <p className={`text-slate-100 whitespace-pre-wrap ${bodyTextClass}`}>
                        {presDraft.introduction}
                      </p>
                    </div>
                  )}

                  {presDraft.development && (
                    <div className="pt-3 border-t border-white/10 space-y-1.5">
                      <p className="text-xs font-medium text-slate-400">
                        Desarrollo completo de la enseñanza
                      </p>
                      <p className={`text-slate-100 whitespace-pre-wrap ${bodyTextClass}`}>
                        {presDraft.development}
                      </p>
                    </div>
                  )}

                  {presDraft.conclusion && (
                    <div className="pt-3 border-t border-white/10 space-y-1.5">
                      <p className="text-xs font-medium text-slate-400">Conclusión y llamado</p>
                      <p className={`text-slate-100 whitespace-pre-wrap ${bodyTextClass}`}>
                        {presDraft.conclusion}
                      </p>
                    </div>
                  )}

                  {presDraft.privateNotes && (
                    <div className="p-4 rounded-xl bg-[#0B0D11] border border-[#D4AF37]/25 space-y-1.5">
                      <p className="text-xs font-semibold text-[#E5C158]">
                        Notas privadas del predicador
                      </p>
                      <p className={`text-amber-50/95 whitespace-pre-wrap ${bodyTextClass}`}>
                        {presDraft.privateNotes}
                      </p>
                    </div>
                  )}

                  {isOwner &&
                    !presDraft.introduction &&
                    !presDraft.development &&
                    !presDraft.conclusion &&
                    !presDraft.privateNotes && (
                      <div className="p-4 rounded-xl bg-[#0B0D11] border border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <p className="text-xs text-slate-400">
                          Aún no has escrito el desarrollo completo de esta enseñanza.
                        </p>
                        <button
                          type="button"
                          onClick={() => setIsEditMode(true)}
                          className="min-h-[40px] px-3.5 rounded-xl bg-white/8 hover:bg-white/15 border border-white/10 text-xs font-semibold text-[#E5C158] whitespace-nowrap shrink-0"
                        >
                          Escribir desarrollo
                        </button>
                      </div>
                    )}

                  {!isOwner && (
                    <p className="text-xs text-slate-400">
                      El desarrollo privado y las notas pastorales pertenecen únicamente al autor de la presentación.
                    </p>
                  )}
                </div>
              )
            )}
          </div>
        </div>
      </div>

      {/* FIXED BOTTOM THUMB-ZONE SLIDE CHANGER FOR PHONE & PORTRAIT TABLET (<= 66px) */}
      {totalSlides > 0 && (
        <div className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-[#0B0D11]/95 backdrop-blur-md border-t border-white/10 px-3 py-2">
          <div className="max-w-2xl mx-auto grid grid-cols-12 items-center gap-2">
            <button
              type="button"
              onClick={handlePrev}
              disabled={currentIndex <= 0}
              className="col-span-5 min-h-[48px] px-3 rounded-xl bg-[#161C26] border border-white/12 active:scale-[0.98] disabled:opacity-35 flex items-center justify-center gap-1.5 text-sm font-semibold text-white transition-transform whitespace-nowrap"
            >
              <ChevronLeft className="w-5 h-5 shrink-0" />
              <span>Anterior</span>
            </button>

            <div className="col-span-2 flex flex-col items-center justify-center">
              <span className="font-mono-ui text-xs font-bold text-white tabular-nums">
                {currentIndex + 1}/{totalSlides}
              </span>
              {isLiveSessionActive && (
                <button
                  type="button"
                  onClick={handleToggleBlack}
                  aria-label={session?.isBlackScreen ? 'Volver a proyectar' : 'Pantalla negra'}
                  className={`text-[10px] font-medium mt-0.5 ${
                    session?.isBlackScreen ? 'text-emerald-300' : 'text-slate-400'
                  }`}
                >
                  {session?.isBlackScreen ? 'Mostrar' : 'Negro'}
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={handleNext}
              disabled={currentIndex >= totalSlides - 1}
              className="col-span-5 min-h-[48px] px-3 rounded-xl bg-[#D4AF37] active:bg-[#E5C158] active:scale-[0.98] disabled:opacity-35 flex items-center justify-center gap-1.5 text-sm font-bold text-[#0B0D11] transition-transform whitespace-nowrap"
            >
              <span>Siguiente</span>
              <ChevronRight className="w-5 h-5 shrink-0" />
            </button>
          </div>
        </div>
      )}

      {/* QR / Session Code Pairing Sheet */}
      {showPairModal && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => {
            setIsScanningQR(false);
            setShowPairModal(false);
          }}
        >
          <div
            className="w-full sm:max-w-md bg-[#12161E] border border-white/15 rounded-t-3xl sm:rounded-2xl p-5 space-y-4 max-h-[90vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-10 h-1.5 bg-white/20 rounded-full mx-auto sm:hidden" />
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="text-xs font-medium text-[#E5C158]">Sincronización en vivo</p>
                <h2 className="font-display text-2xl font-semibold text-white">
                  Enlazar con Pantalla TV
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Escanea el código QR de la proyección o ingresa el código de sesión.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setIsScanningQR(false);
                  setShowPairModal(false);
                }}
                className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-white/10"
                aria-label="Cerrar"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <button
              type="button"
              onClick={() => setIsScanningQR((p) => !p)}
              className="w-full min-h-[48px] rounded-xl bg-[#D4AF37] text-[#0B0D11] font-semibold text-sm flex items-center justify-center gap-2 hover:bg-[#E5C158] transition-colors"
            >
              <QrCode className="w-5 h-5" />
              <span>{isScanningQR ? 'Cerrar cámara QR' : 'Escanear código QR con cámara'}</span>
            </button>

            {isScanningQR && (
              <div className="rounded-xl overflow-hidden bg-black border border-white/10 p-2">
                <div id="pulpito-qr-reader" className="w-full" />
                {scanError && <p className="text-xs text-amber-300 mt-2 text-center">{scanError}</p>}
              </div>
            )}

            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (manualCode.trim()) {
                  setSessionId(manualCode.trim().toUpperCase());
                  setPinCode(manualPin.trim().toUpperCase());
                  setIsScanningQR(false);
                  setShowPairModal(false);
                }
              }}
              className="space-y-3 pt-2 border-t border-white/10"
            >
              <div>
                <label className="block text-xs text-slate-400 mb-1">Código de sesión</label>
                <input
                  type="text"
                  value={manualCode}
                  onChange={(e) => setManualCode(e.target.value.toUpperCase())}
                  placeholder="Ej. F86HSU"
                  className="w-full h-12 px-4 rounded-xl bg-[#0B0D11] border border-white/15 font-mono-ui text-base tracking-widest text-white focus:outline-none focus:border-[#D4AF37]"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">
                  PIN de seguridad (opcional si eres el autor)
                </label>
                <input
                  type="text"
                  value={manualPin}
                  onChange={(e) => setManualPin(e.target.value.toUpperCase())}
                  placeholder="Ej. 482915"
                  className="w-full h-12 px-4 rounded-xl bg-[#0B0D11] border border-white/15 font-mono-ui text-base tracking-widest text-white focus:outline-none focus:border-[#D4AF37]"
                />
              </div>

              {pairError && (
                <p className="text-xs text-red-300 bg-red-500/10 border border-red-500/25 rounded-lg p-3">
                  {pairError}
                </p>
              )}

              <button
                type="submit"
                className="w-full min-h-[48px] rounded-xl bg-white/10 hover:bg-white/15 text-white font-semibold text-sm transition-colors"
              >
                Conectar a esta sesión
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
