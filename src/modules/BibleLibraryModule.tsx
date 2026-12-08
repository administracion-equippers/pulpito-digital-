import React, { useEffect, useMemo, useState } from 'react';
import { deleteDoc, doc, serverTimestamp, setDoc } from 'firebase/firestore';
import {
  Bookmark,
  BookOpen,
  Check,
  Loader2,
  Monitor,
  Plus,
  Search,
  Trash2,
  Type as TypeIcon,
} from 'lucide-react';
import {
  BIBLE_BOOKS,
  BIBLE_TRANSLATIONS,
  getBibleBookNameByNumber,
  getBibleBookNumber,
  parseBibleReference,
  RVR1909_CHAPTERS,
  searchBibleVerses,
} from '../data/bibleData';
import { db, generateSafeId, handleFirestoreError, OperationType } from '../firebase';
import { BibleCustomVerse, BibleFavorite, SlideFontSize } from '../types';

interface BibleLibraryModuleProps {
  ownerId: string;
  favorites: BibleFavorite[];
  customVerses: BibleCustomVerse[];
  defaultTranslation: string;
  hasActiveSlide?: boolean;
  onInsertVerseIntoCurrentSlide?: (payload: {
    reference: string;
    text: string;
    fontSize: SlideFontSize;
  }) => Promise<void>;
  onAddVerseToSlide: (payload: {
    reference: string;
    text: string;
    fontSize: SlideFontSize;
  }) => Promise<void>;
  onQuickProjectVerse: (payload: {
    reference: string;
    text: string;
    fontSize: SlideFontSize;
  }) => Promise<void>;
}

export const BibleLibraryModule: React.FC<BibleLibraryModuleProps> = ({
  ownerId,
  favorites,
  customVerses,
  defaultTranslation,
  hasActiveSlide = false,
  onInsertVerseIntoCurrentSlide,
  onAddVerseToSlide,
  onQuickProjectVerse,
}) => {
  const [translation, setTranslation] = useState(
    defaultTranslation && defaultTranslation !== 'RVR1909' ? defaultTranslation : 'RV1960'
  );
  const [testamentFilter, setTestamentFilter] = useState<'ALL' | 'AT' | 'NT'>('ALL');
  const [bookSearch, setBookSearch] = useState('');
  const [selectedBook, setSelectedBook] = useState('Salmos');
  const [selectedChapter, setSelectedChapter] = useState(23);
  const [selectedVerses, setSelectedVerses] = useState<number[]>([1]);
  const [keywordQuery, setKeywordQuery] = useState('');
  const [previewSize, setPreviewSize] = useState<SlideFontSize>('lg');

  // Manual entry form for authorized translations / unlisted chapters
  const [manualVerseNum, setManualVerseNum] = useState(1);
  const [manualText, setManualText] = useState('');
  const [manualTranslationName, setManualTranslationName] = useState('Traducción Autorizada');
  const [toast, setToast] = useState<string | null>(null);

  const visibleBooks = useMemo(() => {
    return BIBLE_BOOKS.filter((b) => {
      if (testamentFilter !== 'ALL' && b.testament !== testamentFilter) return false;
      if (!bookSearch.trim()) return true;
      return b.name.toLowerCase().includes(bookSearch.trim().toLowerCase());
    });
  }, [testamentFilter, bookSearch]);

  const activeBookMeta =
    BIBLE_BOOKS.find((b) => b.name === selectedBook) || BIBLE_BOOKS[18];

  // Live Bible chapter & keyword search from backend
  const [remoteChapterVerses, setRemoteChapterVerses] = useState<
    Array<{ verse: number; text: string }>
  >([]);
  const [loadingChapter, setLoadingChapter] = useState(false);
  const [remoteSearchResults, setRemoteSearchResults] = useState<
    Array<{ book: string; chapter: number; verse: number; text: string; translation: string }>
  >([]);

  useEffect(() => {
    let cancelled = false;
    if (translation === 'PERSONAL') {
      setRemoteChapterVerses([]);
      return;
    }
    const localBuiltIn =
      translation === 'RVR1909' ? RVR1909_CHAPTERS[selectedBook]?.[selectedChapter] : undefined;
    if (localBuiltIn) {
      setRemoteChapterVerses([]);
      return;
    }

    const apiTranslation = translation === 'RVR1909' ? 'RV1960' : translation;
    setLoadingChapter(true);
    fetch(
      `/api/bible/chapter?translation=${encodeURIComponent(apiTranslation)}&book=${getBibleBookNumber(
        selectedBook
      )}&chapter=${selectedChapter}`
    )
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (cancelled) return;
        setRemoteChapterVerses(Array.isArray(data?.verses) ? data.verses : []);
      })
      .catch(() => {
        if (!cancelled) setRemoteChapterVerses([]);
      })
      .finally(() => {
        if (!cancelled) setLoadingChapter(false);
      });

    return () => {
      cancelled = true;
    };
  }, [translation, selectedBook, selectedChapter]);

  useEffect(() => {
    const q = keywordQuery.trim();
    if (!q || q.length < 2) {
      setRemoteSearchResults([]);
      return;
    }
    const parsedRef = parseBibleReference(q);
    if (parsedRef) {
      setRemoteSearchResults([]);
      return;
    }
    if (translation === 'PERSONAL') return;

    let cancelled = false;
    const timer = window.setTimeout(() => {
      const apiTranslation = translation === 'RVR1909' ? 'RV1960' : translation;
      fetch(
        `/api/bible/search?translation=${encodeURIComponent(apiTranslation)}&q=${encodeURIComponent(q)}`
      )
        .then((res) => (res.ok ? res.json() : null))
        .then((data) => {
          if (cancelled || !Array.isArray(data?.results)) return;
          setRemoteSearchResults(
            data.results.map((r: { book: number; chapter: number; verse: number; text: string }) => ({
              book: getBibleBookNameByNumber(r.book),
              chapter: r.chapter,
              verse: r.verse,
              text: r.text,
              translation: apiTranslation,
            }))
          );
        })
        .catch(() => undefined);
    }, 350);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [keywordQuery, translation]);

  const chapterVerses = useMemo(() => {
    const builtIn: Record<number, string> =
      translation === 'RVR1909'
        ? RVR1909_CHAPTERS[selectedBook]?.[selectedChapter] || {}
        : {};
    for (const rv of remoteChapterVerses) {
      if (!builtIn[rv.verse]) {
        builtIn[rv.verse] = rv.text;
      }
    }
    const customMap: Record<number, string> = {};
    for (const cv of customVerses) {
      if (cv.book === selectedBook && cv.chapter === selectedChapter) {
        if (translation === 'PERSONAL' || cv.translationName === translation) {
          customMap[cv.verse] = cv.text;
        }
      }
    }
    const merged: { verse: number; text: string; isCustom: boolean }[] = [];
    const verseKeys = new Set<number>([
      ...Object.keys(builtIn).map(Number),
      ...Object.keys(customMap).map(Number),
    ]);
    for (const v of Array.from(verseKeys).sort((a, b) => a - b)) {
      merged.push({
        verse: v,
        text: customMap[v] || builtIn[v],
        isCustom: Boolean(customMap[v]),
      });
    }
    return merged;
  }, [translation, selectedBook, selectedChapter, customVerses, remoteChapterVerses]);

  const parsedKeywordReference = useMemo(
    () => parseBibleReference(keywordQuery),
    [keywordQuery]
  );

  const keywordResults = useMemo(() => {
    const local = searchBibleVerses(keywordQuery, translation, customVerses);
    if (local.length >= 15) return local;
    const seen = new Set(local.map((l) => `${l.book}:${l.chapter}:${l.verse}`));
    const combined = [...local];
    for (const r of remoteSearchResults) {
      const k = `${r.book}:${r.chapter}:${r.verse}`;
      if (!seen.has(k)) {
        seen.add(k);
        combined.push(r);
      }
    }
    return combined;
  }, [keywordQuery, translation, customVerses, remoteSearchResults]);

  const selectedVerseText = useMemo(() => {
    const picked = chapterVerses.filter((v) => selectedVerses.includes(v.verse));
    if (picked.length === 0) return '';
    return picked
      .map((v) => (picked.length > 1 ? `${v.verse}. ${v.text}` : v.text))
      .join(' ')
      .slice(0, 3000);
  }, [chapterVerses, selectedVerses]);

  const selectedReference = useMemo(() => {
    if (selectedVerses.length === 0) return `${selectedBook} ${selectedChapter}`;
    const sorted = [...selectedVerses].sort((a, b) => a - b);
    const isContiguous =
      sorted.length > 1 && sorted.every((num, idx) => idx === 0 || num === sorted[idx - 1] + 1);
    const label =
      sorted.length === 1
        ? String(sorted[0])
        : isContiguous
        ? `${sorted[0]}-${sorted[sorted.length - 1]}`
        : sorted.join(', ');
    const transSuffix = translation === 'PERSONAL' ? manualTranslationName : translation;
    return `${selectedBook} ${selectedChapter}:${label} (${transSuffix})`.slice(0, 200);
  }, [selectedBook, selectedChapter, selectedVerses, translation, manualTranslationName]);

  const toggleVerse = (verseNum: number) => {
    setSelectedVerses((prev) =>
      prev.includes(verseNum) ? prev.filter((x) => x !== verseNum) : [...prev, verseNum]
    );
  };

  const handleSaveManualVerse = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualText.trim()) return;
    const id = generateSafeId('ver');
    try {
      await setDoc(doc(db, 'bibleCustomVerses', id), {
        id,
        ownerId,
        translationName: manualTranslationName.trim() || 'Traducción Personal',
        book: selectedBook,
        chapter: selectedChapter,
        verse: Number(manualVerseNum) || 1,
        text: manualText.trim().slice(0, 3000),
        createdAt: serverTimestamp(),
      });
      setSelectedVerses([Number(manualVerseNum) || 1]);
      setManualText('');
      setToast('Versículo guardado en tu biblioteca autorizada.');
      window.setTimeout(() => setToast(null), 3000);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `bibleCustomVerses/${id}`);
    }
  };

  const handleSaveFavorite = async () => {
    if (!selectedVerseText) return;
    const id = generateSafeId('fav');
    try {
      await setDoc(doc(db, 'bibleFavorites', id), {
        id,
        ownerId,
        translation: translation === 'RVR1909' ? 'RVR1909' : manualTranslationName,
        book: selectedBook,
        chapter: selectedChapter,
        verseRange: [...selectedVerses].sort((a, b) => a - b).join(','),
        text: selectedVerseText.slice(0, 4000),
        note: '',
        createdAt: serverTimestamp(),
      });
      setToast('Guardado en versículos favoritos.');
      window.setTimeout(() => setToast(null), 3000);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `bibleFavorites/${id}`);
    }
  };

  const handleDeleteFavorite = async (id: string) => {
    try {
      await deleteDoc(doc(db, 'bibleFavorites', id));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `bibleFavorites/${id}`);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-semibold text-white">Biblioteca Bíblica</h1>
          <p className="text-sm text-slate-400 mt-0.5">
            Selecciona pasajes verificados o registra versículos de tus traducciones autorizadas para proyectar con su referencia siempre visible.
          </p>
        </div>

        <select
          value={translation}
          onChange={(e) => setTranslation(e.target.value)}
          aria-label="Traducción bíblica"
          className="px-4 py-2.5 rounded-xl bg-[#12161E] border border-white/15 text-sm text-white focus:outline-none focus:border-[#D4AF37]"
        >
          {BIBLE_TRANSLATIONS.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
        </select>
      </div>

      {toast && (
        <div className="bg-emerald-500/15 border border-emerald-500/35 rounded-xl px-4 py-3 text-xs text-emerald-200">
          {toast}
        </div>
      )}

      {/* Keyword Search */}
      <div className="bg-[#12161E] border border-white/10 rounded-2xl p-4 space-y-3">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={keywordQuery}
            onChange={(e) => setKeywordQuery(e.target.value)}
            placeholder="Buscar por palabras, frases o referencia (ej. pastor, amor, Juan 3)..."
            className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-[#0B0D11] border border-white/10 text-sm text-white focus:outline-none focus:border-[#D4AF37]"
          />
        </div>

        {keywordQuery.trim() && (
          <div className="space-y-2 max-h-60 overflow-y-auto pt-1">
            {parsedKeywordReference && (
              <button
                type="button"
                onClick={() => {
                  setSelectedBook(parsedKeywordReference.book);
                  setSelectedChapter(parsedKeywordReference.chapter);
                  setSelectedVerses(
                    parsedKeywordReference.verses.length > 0 ? parsedKeywordReference.verses : [1]
                  );
                  setKeywordQuery('');
                }}
                className="w-full text-left p-3 rounded-xl bg-[#D4AF37]/15 border border-[#D4AF37]/45 hover:bg-[#D4AF37]/25 transition-colors"
              >
                <p className="text-xs font-semibold text-[#E5C158]">
                  Ir directamente a {parsedKeywordReference.book} {parsedKeywordReference.chapter}
                  {parsedKeywordReference.verses.length > 0
                    ? `:${parsedKeywordReference.verses[0]}${
                        parsedKeywordReference.verses.length > 1
                          ? `-${parsedKeywordReference.verses[parsedKeywordReference.verses.length - 1]}`
                          : ''
                      }`
                    : ''}
                </p>
              </button>
            )}
            {keywordResults.length === 0 && !parsedKeywordReference ? (
              <p className="text-xs text-slate-400 py-2">
                No se encontraron coincidencias. Escribe una cita como «Lucas 2:41-49» o selecciona el libro y capítulo abajo.
              </p>
            ) : (
              keywordResults.map((res, idx) => (
                <button
                  key={`${res.book}-${res.chapter}-${res.verse}-${idx}`}
                  type="button"
                  onClick={() => {
                    setSelectedBook(res.book);
                    setSelectedChapter(res.chapter);
                    setSelectedVerses([res.verse]);
                    setKeywordQuery('');
                  }}
                  className="w-full text-left p-3 rounded-xl bg-[#0B0D11] border border-white/10 hover:border-[#D4AF37] transition-colors"
                >
                  <p className="text-xs font-mono-ui text-[#E5C158]">
                    {res.book} {res.chapter}:{res.verse} · {res.translation}
                  </p>
                  <p className="text-sm text-slate-200 mt-1">{res.text}</p>
                </button>
              ))
            )}
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Books & Chapters */}
        <div className="lg:col-span-4 bg-[#12161E] border border-white/10 rounded-2xl p-4 space-y-3">
          <div className="flex items-center gap-1 p-1 rounded-xl bg-[#0B0D11]">
            {(['ALL', 'AT', 'NT'] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setTestamentFilter(tab)}
                className={`flex-1 py-1.5 rounded-lg text-xs font-medium ${
                  testamentFilter === tab
                    ? 'bg-[#D4AF37] text-[#0B0D11]'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {tab === 'ALL' ? 'Todos (66)' : tab === 'AT' ? 'Antiguo T.' : 'Nuevo T.'}
              </button>
            ))}
          </div>

          <input
            type="text"
            value={bookSearch}
            onChange={(e) => setBookSearch(e.target.value)}
            placeholder="Filtrar libro..."
            className="w-full px-3 py-2 rounded-xl bg-[#0B0D11] border border-white/10 text-xs text-white focus:outline-none focus:border-[#D4AF37]"
          />

          <div className="grid grid-cols-2 gap-1.5 max-h-64 overflow-y-auto pr-1">
            {visibleBooks.map((b) => (
              <button
                key={b.name}
                type="button"
                onClick={() => {
                  setSelectedBook(b.name);
                  setSelectedChapter(1);
                  setSelectedVerses([1]);
                }}
                className={`px-2.5 py-2 rounded-lg text-left text-xs truncate transition-colors ${
                  selectedBook === b.name
                    ? 'bg-[#D4AF37]/20 border border-[#D4AF37]/50 text-[#E5C158] font-semibold'
                    : 'bg-[#0B0D11]/70 text-slate-300 hover:bg-white/5'
                }`}
              >
                {b.name}
              </button>
            ))}
          </div>

          <div className="pt-2 border-t border-white/10">
            <label className="block text-xs text-slate-400 mb-2">
              Capítulo de {activeBookMeta.name} (1 – {activeBookMeta.chapters})
            </label>
            <div className="flex flex-wrap gap-1.5 max-h-36 overflow-y-auto">
              {Array.from({ length: activeBookMeta.chapters }, (_, i) => i + 1).map((ch) => (
                <button
                  key={ch}
                  type="button"
                  onClick={() => {
                    setSelectedChapter(ch);
                    setSelectedVerses([1]);
                  }}
                  className={`w-9 h-9 rounded-lg font-mono-ui text-xs ${
                    selectedChapter === ch
                      ? 'bg-[#D4AF37] text-[#0B0D11] font-bold'
                      : 'bg-[#0B0D11] text-slate-300 hover:bg-white/10'
                  }`}
                >
                  {ch}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Verses & Projection Actions */}
        <div className="lg:col-span-8 space-y-4">
          <div className="bg-[#12161E] border border-white/10 rounded-2xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-2xl font-semibold text-white">
                  {selectedBook} {selectedChapter}
                </h2>
                <p className="text-xs text-slate-400">
                  Toca uno o varios versículos para seleccionarlos juntos.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <TypeIcon className="w-4 h-4 text-slate-400" />
                {(['sm', 'md', 'lg', 'xl'] as SlideFontSize[]).map((sz) => (
                  <button
                    key={sz}
                    type="button"
                    onClick={() => setPreviewSize(sz)}
                    className={`px-2.5 py-1 rounded-lg text-xs font-mono-ui uppercase ${
                      previewSize === sz
                        ? 'bg-[#D4AF37] text-[#0B0D11] font-bold'
                        : 'bg-[#0B0D11] text-slate-400'
                    }`}
                  >
                    {sz}
                  </button>
                ))}
              </div>
            </div>

            {loadingChapter ? (
              <div className="py-10 flex items-center justify-center gap-2 text-xs text-slate-400">
                <Loader2 className="w-4 h-4 text-[#D4AF37] animate-spin" />
                <span>Cargando {selectedBook} {selectedChapter}...</span>
              </div>
            ) : chapterVerses.length === 0 ? (
              <div className="p-5 rounded-xl bg-[#0B0D11] border border-white/10 space-y-2">
                <p className="text-sm font-medium text-amber-200">
                  Texto no disponible sin conexión para {selectedBook} {selectedChapter}
                </p>
                <p className="text-xs text-slate-400 leading-relaxed">
                  Selecciona RV1960, NTV o LBLA arriba para consultar todos los capítulos, o ingresa el versículo manualmente abajo desde tu traducción autorizada.
                </p>
              </div>
            ) : (
              <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                {chapterVerses.map((v) => {
                  const isPicked = selectedVerses.includes(v.verse);
                  return (
                    <button
                      key={v.verse}
                      type="button"
                      onClick={() => toggleVerse(v.verse)}
                      className={`w-full text-left p-3.5 rounded-xl border transition-colors flex items-start gap-3 ${
                        isPicked
                          ? 'bg-[#181E2A] border-[#D4AF37] text-white'
                          : 'bg-[#0B0D11]/70 border-white/8 text-slate-300 hover:border-white/20'
                      }`}
                    >
                      <span className="font-mono-ui text-xs font-bold text-[#E5C158] mt-1 shrink-0">
                        {v.verse}
                      </span>
                      <span
                        className={`leading-relaxed ${
                          previewSize === 'xl'
                            ? 'text-xl'
                            : previewSize === 'lg'
                            ? 'text-lg'
                            : previewSize === 'md'
                            ? 'text-base'
                            : 'text-sm'
                        }`}
                      >
                        {v.text}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}

            {selectedVerseText && (
              <div className="pt-3 border-t border-white/10 flex flex-wrap items-center justify-between gap-3">
                <span className="text-xs font-mono-ui text-[#E5C158]">{selectedReference}</span>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleSaveFavorite}
                    className="min-h-[40px] px-3.5 rounded-xl bg-white/8 hover:bg-white/15 border border-white/10 text-xs font-medium text-white flex items-center gap-1.5"
                  >
                    <Bookmark className="w-3.5 h-3.5 text-[#D4AF37]" />
                    <span>Guardar favorito</span>
                  </button>
                  {hasActiveSlide && onInsertVerseIntoCurrentSlide && (
                    <button
                      type="button"
                      onClick={() =>
                        onInsertVerseIntoCurrentSlide({
                          reference: selectedReference,
                          text: selectedVerseText,
                          fontSize: previewSize,
                        })
                      }
                      className="min-h-[40px] px-4 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 text-xs font-semibold text-white flex items-center gap-1.5"
                    >
                      <Check className="w-3.5 h-3.5 text-[#D4AF37]" />
                      <span>Insertar en diapositiva actual</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() =>
                      onAddVerseToSlide({
                        reference: selectedReference,
                        text: selectedVerseText,
                        fontSize: previewSize,
                      })
                    }
                    className="min-h-[40px] px-4 rounded-xl bg-[#D4AF37] text-[#0B0D11] text-xs font-semibold flex items-center gap-1.5 hover:bg-[#E5C158]"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Agregar nueva diapositiva</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onQuickProjectVerse({
                        reference: selectedReference,
                        text: selectedVerseText,
                        fontSize: previewSize,
                      })
                    }
                    className="min-h-[40px] px-4 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/35 text-xs font-semibold text-emerald-200 flex items-center gap-1.5"
                  >
                    <Monitor className="w-3.5 h-3.5" />
                    <span>Proyectar versículo</span>
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Manual Authorized Translation Verse Entry */}
          <form
            onSubmit={handleSaveManualVerse}
            className="bg-[#12161E] border border-white/10 rounded-2xl p-5 space-y-3"
          >
            <div className="flex items-center gap-2">
              <BookOpen className="w-4 h-4 text-[#D4AF37]" />
              <h3 className="text-sm font-semibold text-white">
                Ingresar versículo manualmente ({selectedBook} {selectedChapter})
              </h3>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs text-slate-400 mb-1">Traducción</label>
                <input
                  type="text"
                  value={manualTranslationName}
                  onChange={(e) => setManualTranslationName(e.target.value)}
                  placeholder="Ej. NVI, LBLA, RVR1960"
                  className="w-full px-3 py-2 rounded-xl bg-[#0B0D11] border border-white/10 text-xs text-white"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">Número de versículo</label>
                <input
                  type="number"
                  min={1}
                  max={200}
                  value={manualVerseNum}
                  onChange={(e) => setManualVerseNum(Number(e.target.value))}
                  className="w-full px-3 py-2 rounded-xl bg-[#0B0D11] border border-white/10 text-xs font-mono-ui text-white"
                />
              </div>
              <div className="flex items-end">
                <button
                  type="submit"
                  className="w-full min-h-[38px] rounded-xl bg-white/10 hover:bg-white/15 text-xs font-semibold text-white"
                >
                  Guardar versículo
                </button>
              </div>
            </div>
            <textarea
              rows={2}
              value={manualText}
              onChange={(e) => setManualText(e.target.value)}
              placeholder={`Escribe o pega aquí el texto exacto de ${selectedBook} ${selectedChapter}:${manualVerseNum}...`}
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#0B0D11] border border-white/10 text-sm text-white focus:outline-none focus:border-[#D4AF37]"
            />
          </form>

          {/* Favorites */}
          {favorites.length > 0 && (
            <div className="bg-[#12161E] border border-white/10 rounded-2xl p-5 space-y-3">
              <h3 className="text-sm font-semibold text-white">Versículos Favoritos</h3>
              <div className="space-y-2">
                {favorites.map((fav) => (
                  <div
                    key={fav.id}
                    className="p-3.5 rounded-xl bg-[#0B0D11] border border-white/8 flex items-start justify-between gap-3"
                  >
                    <div className="space-y-1">
                      <p className="text-xs font-mono-ui text-[#E5C158]">
                        {fav.book} {fav.chapter}:{fav.verseRange} ({fav.translation})
                      </p>
                      <p className="text-sm text-slate-200">{fav.text}</p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          onAddVerseToSlide({
                            reference: `${fav.book} ${fav.chapter}:${fav.verseRange} (${fav.translation})`,
                            text: fav.text,
                            fontSize: previewSize,
                          })
                        }
                        className="px-3 py-1.5 rounded-lg bg-[#D4AF37]/20 text-[#E5C158] text-xs font-semibold"
                      >
                        Usar
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteFavorite(fav.id)}
                        className="p-1.5 text-slate-400 hover:text-red-400"
                        aria-label="Quitar favorito"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
