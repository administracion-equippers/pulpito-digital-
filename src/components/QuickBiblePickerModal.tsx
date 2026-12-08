import React, { useEffect, useMemo, useState } from 'react';
import { BookOpen, Check, ExternalLink, Loader2, Plus, Search, X } from 'lucide-react';
import {
  BIBLE_BOOKS,
  BIBLE_TRANSLATIONS,
  getBibleBookNameByNumber,
  getBibleBookNumber,
  parseBibleReference,
  RVR1909_CHAPTERS,
} from '../data/bibleData';
import { SlideFontSize } from '../types';

interface QuickBiblePickerModalProps {
  open: boolean;
  hasActiveSlide: boolean;
  initialQuery?: string;
  defaultTranslation?: string;
  primaryActionLabel?: string;
  onClose: () => void;
  onInsertIntoCurrentSlide: (payload: {
    reference: string;
    text: string;
    fontSize: SlideFontSize;
  }) => Promise<void>;
  onCreateVerseSlide: (payload: {
    reference: string;
    text: string;
    fontSize: SlideFontSize;
  }) => Promise<void>;
  onOpenFullBibleLibrary?: () => void;
}

interface VerseEntry {
  verse: number;
  text: string;
}

export const QuickBiblePickerModal: React.FC<QuickBiblePickerModalProps> = ({
  open,
  hasActiveSlide,
  initialQuery,
  defaultTranslation,
  primaryActionLabel,
  onClose,
  onInsertIntoCurrentSlide,
  onCreateVerseSlide,
  onOpenFullBibleLibrary,
}) => {
  const initialTrans: 'RV1960' | 'RVR1909' | 'NTV' | 'LBLA' =
    defaultTranslation === 'RVR1909' ||
    defaultTranslation === 'NTV' ||
    defaultTranslation === 'LBLA'
      ? defaultTranslation
      : 'RV1960';
  const [translation, setTranslation] = useState<'RV1960' | 'RVR1909' | 'NTV' | 'LBLA'>(initialTrans);
  const [selectedBook, setSelectedBook] = useState('Lucas');
  const [selectedChapter, setSelectedChapter] = useState(2);
  const [selectedVerses, setSelectedVerses] = useState<number[]>([49]);
  const [searchInput, setSearchInput] = useState('');
  const [verses, setVerses] = useState<VerseEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [searchResults, setSearchResults] = useState<
    Array<{ book: string; chapter: number; verse: number; text: string }>
  >([]);
  const [searchingKeywords, setSearchingKeywords] = useState(false);
  const [fontSize, setFontSize] = useState<SlideFontSize>('lg');
  const [submitting, setSubmitting] = useState(false);

  // Sync initialQuery if opened from a slide that already has a scriptureRef
  useEffect(() => {
    if (!open) return;
    if (initialQuery && initialQuery.trim()) {
      const parsed = parseBibleReference(initialQuery);
      if (parsed) {
        setSelectedBook(parsed.book);
        setSelectedChapter(parsed.chapter);
        if (parsed.verses.length > 0) {
          setSelectedVerses(parsed.verses);
        }
        setSearchInput(initialQuery.trim());
      }
    }
  }, [open, initialQuery]);

  const activeBookMeta = useMemo(
    () => BIBLE_BOOKS.find((b) => b.name === selectedBook) || BIBLE_BOOKS[41],
    [selectedBook]
  );

  // Fetch chapter verses (live RV1960/NTV/LBLA via /api/bible/chapter + local RVR1909 fallback)
  useEffect(() => {
    if (!open) return;
    let cancelled = false;

    const loadChapter = async () => {
      setFetchError(null);
      const localChapter = RVR1909_CHAPTERS[selectedBook]?.[selectedChapter];

      if (translation === 'RVR1909') {
        if (localChapter) {
          const list = Object.entries(localChapter)
            .map(([v, text]) => ({ verse: Number(v), text }))
            .sort((a, b) => a.verse - b.verse);
          if (!cancelled) setVerses(list);
          return;
        }
        // Fallback to RV1960 live API when chapter isn't cached in offline RVR1909 bundle
      }

      setLoading(true);
      try {
        const apiTranslation = translation === 'RVR1909' ? 'RV1960' : translation;
        const bookNum = getBibleBookNumber(selectedBook);
        const resp = await fetch(
          `/api/bible/chapter?translation=${encodeURIComponent(apiTranslation)}&book=${bookNum}&chapter=${selectedChapter}`
        );
        const data = await resp.json();
        if (!resp.ok || !Array.isArray(data.verses)) {
          throw new Error(data.error || 'No se pudo cargar este capítulo.');
        }
        if (!cancelled) {
          setVerses(data.verses);
        }
      } catch (err) {
        if (localChapter && !cancelled) {
          const list = Object.entries(localChapter)
            .map(([v, text]) => ({ verse: Number(v), text }))
            .sort((a, b) => a.verse - b.verse);
          setVerses(list);
        } else if (!cancelled) {
          setVerses([]);
          setFetchError(
            err instanceof Error ? err.message : 'No se pudo cargar el capítulo bíblico.'
          );
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    loadChapter();
    return () => {
      cancelled = true;
    };
  }, [open, translation, selectedBook, selectedChapter]);

  const handleSearchSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = searchInput.trim();
    if (!q) return;

    const parsed = parseBibleReference(q);
    if (parsed) {
      setSelectedBook(parsed.book);
      setSelectedChapter(parsed.chapter);
      setSelectedVerses(parsed.verses.length > 0 ? parsed.verses : [1]);
      setSearchResults([]);
      return;
    }

    setSearchingKeywords(true);
    try {
      const apiTranslation = translation === 'RVR1909' ? 'RV1960' : translation;
      const resp = await fetch(
        `/api/bible/search?translation=${encodeURIComponent(apiTranslation)}&q=${encodeURIComponent(q)}`
      );
      const data = await resp.json();
      const mapped = Array.isArray(data.results)
        ? data.results.map((r: { book: number; chapter: number; verse: number; text: string }) => ({
            book: getBibleBookNameByNumber(r.book),
            chapter: r.chapter,
            verse: r.verse,
            text: r.text,
          }))
        : [];
      setSearchResults(mapped);
    } catch {
      setSearchResults([]);
    } finally {
      setSearchingKeywords(false);
    }
  };

  const toggleVerse = (verseNum: number) => {
    setSelectedVerses((prev) =>
      prev.includes(verseNum) ? prev.filter((x) => x !== verseNum) : [...prev, verseNum]
    );
  };

  const selectedVerseText = useMemo(() => {
    const sortedPicked = verses
      .filter((v) => selectedVerses.includes(v.verse))
      .sort((a, b) => a.verse - b.verse);
    if (sortedPicked.length === 0) return '';
    return sortedPicked
      .map((v) => (sortedPicked.length > 1 ? `${v.verse} ${v.text}` : v.text))
      .join(' ')
      .slice(0, 3000);
  }, [verses, selectedVerses]);

  const selectedReference = useMemo(() => {
    const sorted = [...selectedVerses].sort((a, b) => a - b);
    if (sorted.length === 0) return `${selectedBook} ${selectedChapter} (${translation})`;
    const isContiguous =
      sorted.length > 1 &&
      sorted.every((num, idx) => idx === 0 || num === sorted[idx - 1] + 1);
    const label =
      sorted.length === 1
        ? String(sorted[0])
        : isContiguous
        ? `${sorted[0]}-${sorted[sorted.length - 1]}`
        : sorted.join(', ');
    return `${selectedBook} ${selectedChapter}:${label} (${translation})`.slice(0, 200);
  }, [selectedBook, selectedChapter, selectedVerses, translation]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-3 sm:p-5"
      onClick={onClose}
    >
      <div
        className="w-full max-w-3xl bg-[#12161E] border border-white/15 rounded-2xl shadow-2xl flex flex-col max-h-[90vh] overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-white/10 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <BookOpen className="w-5 h-5 text-[#D4AF37]" />
            <div>
              <h3 className="font-display text-xl font-semibold text-white">
                Agregar Versículo Bíblico
              </h3>
              <p className="text-[11px] text-slate-400">
                Busca por cita (ej. Lucas 2:41-49) o palabra clave e insértalo directo en tu presentación.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {onOpenFullBibleLibrary && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenFullBibleLibrary();
                }}
                className="hidden sm:inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-white/8 hover:bg-white/15 text-[11px] font-medium text-slate-200 whitespace-nowrap"
              >
                <ExternalLink className="w-3 h-3 text-[#D4AF37]" />
                <span>Biblioteca completa</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-white/10"
              aria-label="Cerrar selector bíblico"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Search & Book/Chapter Controls */}
        <div className="px-5 py-3.5 border-b border-white/10 bg-[#0B0D11]/70 space-y-3">
          <form onSubmit={handleSearchSubmit} className="flex flex-col sm:flex-row gap-2">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Escribe cita o palabra (ej. Lucas 2:41-49, Juan 3:16, pastor)..."
                className="w-full h-10 pl-9 pr-3 rounded-xl bg-[#12161E] border border-white/15 text-xs text-white focus:outline-none focus:border-[#D4AF37]"
              />
            </div>
            <button
              type="submit"
              disabled={searchingKeywords}
              className="h-10 px-4 rounded-xl bg-[#D4AF37] hover:bg-[#E5C158] text-[#0B0D11] text-xs font-bold whitespace-nowrap shrink-0"
            >
              {searchingKeywords ? 'Buscando...' : 'Buscar'}
            </button>
          </form>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <select
              value={translation}
              onChange={(e) =>
                setTranslation(e.target.value as 'RV1960' | 'RVR1909' | 'NTV' | 'LBLA')
              }
              aria-label="Traducción"
              className="h-10 px-3 rounded-xl bg-[#12161E] border border-white/15 text-xs text-white focus:outline-none focus:border-[#D4AF37]"
            >
              {BIBLE_TRANSLATIONS.filter((t) => t.id !== 'PERSONAL').map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>

            <select
              value={selectedBook}
              onChange={(e) => {
                setSelectedBook(e.target.value);
                setSelectedChapter(1);
                setSelectedVerses([1]);
                setSearchResults([]);
              }}
              aria-label="Libro bíblico"
              className="h-10 px-3 rounded-xl bg-[#12161E] border border-white/15 text-xs text-white focus:outline-none focus:border-[#D4AF37]"
            >
              {BIBLE_BOOKS.map((b) => (
                <option key={b.name} value={b.name}>
                  {b.name}
                </option>
              ))}
            </select>

            <select
              value={selectedChapter}
              onChange={(e) => {
                setSelectedChapter(Number(e.target.value));
                setSelectedVerses([1]);
                setSearchResults([]);
              }}
              aria-label="Capítulo"
              className="h-10 px-3 rounded-xl bg-[#12161E] border border-white/15 text-xs font-mono-ui text-white focus:outline-none focus:border-[#D4AF37]"
            >
              {Array.from({ length: activeBookMeta.chapters }, (_, i) => i + 1).map((ch) => (
                <option key={ch} value={ch}>
                  Capítulo {ch}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Verse List */}
        <div className="flex-1 overflow-y-auto p-5 space-y-2">
          {searchResults.length > 0 && (
            <div className="mb-4 space-y-1.5">
              <div className="flex items-center justify-between text-xs text-[#E5C158]">
                <span>Resultados de búsqueda ({searchResults.length})</span>
                <button
                  type="button"
                  onClick={() => setSearchResults([])}
                  className="text-slate-400 hover:text-white underline"
                >
                  Ver capítulo actual
                </button>
              </div>
              {searchResults.map((res, idx) => (
                <button
                  key={`${res.book}-${res.chapter}-${res.verse}-${idx}`}
                  type="button"
                  onClick={() => {
                    setSelectedBook(res.book);
                    setSelectedChapter(res.chapter);
                    setSelectedVerses([res.verse]);
                    setSearchResults([]);
                  }}
                  className="w-full text-left p-3 rounded-xl bg-[#0B0D11] border border-white/10 hover:border-[#D4AF37] transition-colors"
                >
                  <p className="text-[11px] font-mono-ui text-[#E5C158]">
                    {res.book} {res.chapter}:{res.verse}
                  </p>
                  <p className="text-xs text-slate-200 mt-0.5">{res.text}</p>
                </button>
              ))}
            </div>
          )}

          {loading ? (
            <div className="py-10 flex flex-col items-center justify-center gap-2 text-xs text-slate-400">
              <Loader2 className="w-5 h-5 text-[#D4AF37] animate-spin" />
              <span>
                Cargando {selectedBook} {selectedChapter} ({translation})...
              </span>
            </div>
          ) : fetchError ? (
            <div className="p-4 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-200">
              {fetchError}
            </div>
          ) : verses.length === 0 ? (
            <p className="text-xs text-slate-400 text-center py-8">
              No hay versículos disponibles para este capítulo.
            </p>
          ) : (
            verses.map((v) => {
              const picked = selectedVerses.includes(v.verse);
              return (
                <button
                  key={v.verse}
                  type="button"
                  onClick={() => toggleVerse(v.verse)}
                  className={`w-full text-left p-3 rounded-xl border transition-colors flex items-start gap-3 ${
                    picked
                      ? 'bg-[#181E2A] border-[#D4AF37] text-white'
                      : 'bg-[#0B0D11]/75 border-white/8 text-slate-300 hover:border-white/25'
                  }`}
                >
                  <span className="font-mono-ui text-xs font-bold text-[#E5C158] mt-0.5 w-6 shrink-0">
                    {v.verse}
                  </span>
                  <span className="text-sm leading-relaxed flex-1">{v.text}</span>
                </button>
              );
            })
          )}
        </div>

        {/* Footer Actions */}
        <div className="px-5 py-4 border-t border-white/10 bg-[#0B0D11]/90 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-1 min-w-0">
            <p className="text-xs font-mono-ui text-[#E5C158] truncate">{selectedReference}</p>
            <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
              <span>Tamaño:</span>
              {(['sm', 'md', 'lg', 'xl'] as SlideFontSize[]).map((sz) => (
                <button
                  key={sz}
                  type="button"
                  onClick={() => setFontSize(sz)}
                  className={`px-2 py-0.5 rounded font-mono-ui uppercase ${
                    fontSize === sz
                      ? 'bg-[#D4AF37] text-[#0B0D11] font-bold'
                      : 'bg-[#12161E] text-slate-400'
                  }`}
                >
                  {sz}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {hasActiveSlide && (
              <button
                type="button"
                disabled={submitting || !selectedVerseText}
                onClick={async () => {
                  if (!selectedVerseText) return;
                  setSubmitting(true);
                  try {
                    await onInsertIntoCurrentSlide({
                      reference: selectedReference,
                      text: selectedVerseText,
                      fontSize,
                    });
                    onClose();
                  } finally {
                    setSubmitting(false);
                  }
                }}
                className="min-h-[42px] px-4 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 text-xs font-semibold text-white flex items-center gap-1.5 disabled:opacity-40 whitespace-nowrap"
              >
                <Check className="w-4 h-4 text-[#D4AF37]" />
                <span>Insertar en esta diapositiva</span>
              </button>
            )}
            <button
              type="button"
              disabled={submitting || !selectedVerseText}
              onClick={async () => {
                if (!selectedVerseText) return;
                setSubmitting(true);
                try {
                  await onCreateVerseSlide({
                    reference: selectedReference,
                    text: selectedVerseText,
                    fontSize,
                  });
                  onClose();
                } finally {
                  setSubmitting(false);
                }
              }}
              className="min-h-[42px] px-4 rounded-xl bg-[#D4AF37] hover:bg-[#E5C158] text-[#0B0D11] text-xs font-bold flex items-center gap-1.5 disabled:opacity-40 whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              <span>{primaryActionLabel || 'Crear diapositiva de versículo'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
