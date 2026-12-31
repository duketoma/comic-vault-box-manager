import React, { useEffect, useMemo, useState } from 'react';
import { ComicBook, EventProfile } from '../types';
import { getComicCoverUrl, handleImageError } from '../utils/imageUtils';
import { getComicCanonicalOrderKey, slugifyEvent } from '../utils/eventUtils';
import { compareComicDates, formatPublicationDate } from '../utils/dateUtils';
import { compareIssueNumbersWithAnnuals } from '../utils/comicSortUtils';
import { saveEventProfile } from '../services/postgresService';
import {
  ArrowDown,
  ArrowUp,
  GripVertical,
  RefreshCw,
  Save,
  Sparkles,
  X,
  AlertCircle,
  CheckCircle2,
  BookOpen,
} from 'lucide-react';

const ACCENT_PRESETS = [
  '#9333EA', // Purple
  '#2563EB', // Blue
  '#DC2626', // Red
  '#D97706', // Amber
  '#059669', // Emerald
  '#DB2777', // Pink
  '#4F46E5', // Indigo
  '#334155', // Slate
];

interface EventOrderModalProps {
  isOpen: boolean;
  onClose: () => void;
  eventName: string;
  eventComics: ComicBook[];
  existingProfile: EventProfile | null;
  onSaved: (profile: EventProfile) => void;
}

function sortByReleaseDate(list: ComicBook[]): ComicBook[] {
  return [...list].sort((a, b) => {
    const dateDiff = compareComicDates(a, b);
    if (dateDiff !== 0) return dateDiff;
    const sA = (a.seriesName || a.title || '').trim();
    const sB = (b.seriesName || b.title || '').trim();
    const sCmp = sA.localeCompare(sB, undefined, { numeric: true, sensitivity: 'base' });
    if (sCmp !== 0) return sCmp;
    return compareIssueNumbersWithAnnuals(a, b, true);
  });
}

function buildInitialOrderedComics(
  eventComics: ComicBook[],
  existingProfile: EventProfile | null
): ComicBook[] {
  const byDate = sortByReleaseDate(eventComics);
  if (!existingProfile || !Array.isArray(existingProfile.issueOrder) || existingProfile.issueOrder.length === 0) {
    return byDate;
  }

  const rankMap = new Map<string, number>();
  existingProfile.issueOrder.forEach((id, idx) => {
    const clean = String(id || '').trim();
    if (clean && !rankMap.has(clean)) rankMap.set(clean, idx);
  });

  const ranked: ComicBook[] = [];
  const unranked: ComicBook[] = [];

  for (const c of byDate) {
    const key = getComicCanonicalOrderKey(c);
    if (rankMap.has(key) || (c.id && rankMap.has(c.id))) {
      ranked.push(c);
    } else {
      unranked.push(c);
    }
  }

  ranked.sort((a, b) => {
    const kA = getComicCanonicalOrderKey(a);
    const kB = getComicCanonicalOrderKey(b);
    const rA = rankMap.has(kA) ? rankMap.get(kA)! : rankMap.get(a.id)!;
    const rB = rankMap.has(kB) ? rankMap.get(kB)! : rankMap.get(b.id)!;
    return rA - rB;
  });

  return [...ranked, ...unranked];
}

export const EventOrderModal: React.FC<EventOrderModalProps> = ({
  isOpen,
  onClose,
  eventName,
  eventComics,
  existingProfile,
  onSaved,
}) => {
  const [name, setName] = useState(eventName);
  const [publisher, setPublisher] = useState('');
  const [startYear, setStartYear] = useState('');
  const [endYear, setEndYear] = useState('');
  const [accentColor, setAccentColor] = useState('#9333EA');
  const [aliases, setAliases] = useState('');
  const [blurb, setBlurb] = useState('');
  const [orderedComics, setOrderedComics] = useState<ComicBook[]>([]);
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [dragOverIndex, setDragOverIndex] = useState<number | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const inferredDefaults = useMemo(() => {
    const years = eventComics
      .map((c) => Number(c.publicationYear))
      .filter((y) => Number.isFinite(y) && y >= 1930);
    const pubCounts = new Map<string, number>();
    for (const c of eventComics) {
      const p = (c.publisher || '').trim();
      if (p) pubCounts.set(p, (pubCounts.get(p) || 0) + 1);
    }
    const topPub = Array.from(pubCounts.entries()).sort((a, b) => b[1] - a[1])[0]?.[0] || '';
    return {
      publisher: topPub,
      startYear: years.length > 0 ? String(Math.min(...years)) : '',
      endYear: years.length > 0 ? String(Math.max(...years)) : '',
    };
  }, [eventComics]);

  useEffect(() => {
    if (!isOpen) return;
    setName(existingProfile?.name || eventName);
    setPublisher(existingProfile?.publisher || inferredDefaults.publisher);
    setStartYear(
      existingProfile?.startYear != null
        ? String(existingProfile.startYear)
        : inferredDefaults.startYear
    );
    setEndYear(
      existingProfile?.endYear != null
        ? String(existingProfile.endYear)
        : inferredDefaults.endYear
    );
    setAccentColor(existingProfile?.accentColor || '#9333EA');
    setAliases(
      Array.isArray(existingProfile?.aliases) ? existingProfile!.aliases!.join(', ') : ''
    );
    setBlurb(existingProfile?.blurb || '');
    setOrderedComics(buildInitialOrderedComics(eventComics, existingProfile));
    setError(null);
    setSuccess(null);
    setDragIndex(null);
    setDragOverIndex(null);
  }, [isOpen, eventName, existingProfile, eventComics, inferredDefaults]);

  if (!isOpen) return null;

  const moveItem = (fromIdx: number, toIdx: number) => {
    if (toIdx < 0 || toIdx >= orderedComics.length || fromIdx === toIdx) return;
    setOrderedComics((prev) => {
      const next = [...prev];
      const [moved] = next.splice(fromIdx, 1);
      next.splice(toIdx, 0, moved);
      return next;
    });
  };

  const handleResetToReleaseDate = () => {
    setOrderedComics((prev) => sortByReleaseDate(prev));
  };

  const handleSave = async () => {
    const cleanName = name.trim();
    if (!cleanName) {
      setError('Event name is required.');
      return;
    }

    const slug = existingProfile?.slug || slugifyEvent(cleanName);
    const parsedAliases = aliases
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const parsedStart = startYear.trim() && Number.isFinite(Number(startYear)) ? Math.round(Number(startYear)) : null;
    const parsedEnd = endYear.trim() && Number.isFinite(Number(endYear)) ? Math.round(Number(endYear)) : null;
    const issueOrder = orderedComics
      .map((c) => getComicCanonicalOrderKey(c))
      .filter(Boolean);

    setIsSaving(true);
    setError(null);
    setSuccess(null);
    try {
      const saved = await saveEventProfile(slug, {
        slug,
        name: cleanName,
        aliases: parsedAliases,
        blurb,
        publisher: publisher.trim() || null,
        startYear: parsedStart,
        endYear: parsedEnd,
        accentColor: accentColor.trim() || '#9333EA',
        issueOrder,
      });
      setSuccess(`Saved canonical reading order for "${saved.name}".`);
      onSaved(saved);
      setTimeout(() => onClose(), 500);
    } catch (err: any) {
      setError(err?.message || 'Failed to save canonical event order.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/70 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl max-w-4xl w-full max-h-[92vh] flex flex-col shadow-2xl overflow-hidden">
        {/* Header */}
        <div
          className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-start justify-between gap-3 shrink-0"
          style={{ borderTop: `4px solid ${accentColor}` }}
        >
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-purple-600 dark:text-purple-400 shrink-0" />
              <span className="text-[11px] font-extrabold uppercase tracking-wider text-purple-600 dark:text-purple-400">
                Canonical Master DB · Admin Only
              </span>
            </div>
            <h2 className="text-lg font-black text-slate-900 dark:text-white truncate mt-0.5">
              Edit Event & Reading Order: {eventName}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Drag comics (or use ↑/↓ buttons) to set the community canonical reading order. Applies to all users.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Event Editor"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="p-5 overflow-y-auto space-y-5 flex-1">
          {error && (
            <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs font-semibold flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}
          {success && (
            <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 text-xs font-semibold flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{success}</span>
            </div>
          )}

          {/* Event Metadata Section */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="sm:col-span-2">
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">
                Event Name
              </label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-1.5 text-xs text-slate-900 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">
                Publisher
              </label>
              <input
                type="text"
                value={publisher}
                onChange={(e) => setPublisher(e.target.value)}
                placeholder="e.g. Marvel Comics"
                className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-1.5 text-xs text-slate-900 dark:text-slate-100"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">
                  Start Year
                </label>
                <input
                  type="number"
                  value={startYear}
                  onChange={(e) => setStartYear(e.target.value)}
                  placeholder="1995"
                  className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-1.5 text-xs text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">
                  End Year
                </label>
                <input
                  type="number"
                  value={endYear}
                  onChange={(e) => setEndYear(e.target.value)}
                  placeholder="1995"
                  className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-1.5 text-xs text-slate-900 dark:text-slate-100"
                />
              </div>
            </div>

            <div className="sm:col-span-2">
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">
                Aliases (comma-separated)
              </label>
              <input
                type="text"
                value={aliases}
                onChange={(e) => setAliases(e.target.value)}
                placeholder="e.g. AoA, Age of Apocalypse Crossover"
                className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-1.5 text-xs text-slate-900 dark:text-slate-100"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">
                Accent Color
              </label>
              <div className="flex items-center gap-2 flex-wrap pt-0.5">
                {ACCENT_PRESETS.map((color) => (
                  <button
                    key={color}
                    type="button"
                    onClick={() => setAccentColor(color)}
                    className={`w-6 h-6 rounded-full border cursor-pointer transition-transform ${
                      accentColor === color ? 'ring-2 ring-slate-900 dark:ring-white ring-offset-2 scale-110' : 'hover:scale-105'
                    }`}
                    style={{ backgroundColor: color }}
                  />
                ))}
              </div>
            </div>

            <div className="sm:col-span-2 lg:col-span-4">
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">
                Event Blurb / Description
              </label>
              <textarea
                rows={3}
                value={blurb}
                onChange={(e) => setBlurb(e.target.value)}
                placeholder="Write a concise summary of this crossover event and its reading order context..."
                className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
              />
            </div>
          </div>

          {/* Reading Order Drag-and-Drop List */}
          <div className="space-y-2.5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2 border-b border-slate-200 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <BookOpen className="w-4 h-4 text-purple-600 dark:text-purple-400" />
                <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-800 dark:text-slate-200">
                  Reading Order ({orderedComics.length} Issues)
                </h3>
              </div>
              <button
                type="button"
                onClick={handleResetToReleaseDate}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-[11px] font-bold border border-slate-200 dark:border-slate-700 cursor-pointer self-start sm:self-auto"
              >
                <RefreshCw className="w-3 h-3" />
                <span>Reset to Release Date Order</span>
              </button>
            </div>

            <div className="space-y-1.5">
              {orderedComics.map((comic, idx) => {
                const isDragging = dragIndex === idx;
                const isDragOver = dragOverIndex === idx && dragIndex !== idx;
                const releaseLabel = formatPublicationDate(comic.publicationYear, comic.publicationMonth);

                return (
                  <div
                    key={comic.id}
                    draggable
                    onDragStart={(e) => {
                      setDragIndex(idx);
                      e.dataTransfer.effectAllowed = 'move';
                      e.dataTransfer.setData('text/plain', String(idx));
                    }}
                    onDragOver={(e) => {
                      e.preventDefault();
                      if (dragOverIndex !== idx) setDragOverIndex(idx);
                    }}
                    onDragLeave={() => {
                      if (dragOverIndex === idx) setDragOverIndex(null);
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      const fromRaw = dragIndex ?? Number(e.dataTransfer.getData('text/plain'));
                      if (Number.isInteger(fromRaw)) {
                        moveItem(fromRaw, idx);
                      }
                      setDragIndex(null);
                      setDragOverIndex(null);
                    }}
                    onDragEnd={() => {
                      setDragIndex(null);
                      setDragOverIndex(null);
                    }}
                    className={`p-2 rounded-xl border flex items-center justify-between gap-2.5 cursor-grab active:cursor-grabbing transition-all ${
                      isDragging
                        ? 'opacity-50 border-purple-500 bg-purple-50 dark:bg-purple-950/30'
                        : isDragOver
                        ? 'border-purple-500 ring-2 ring-purple-400/40 bg-purple-50/70 dark:bg-purple-950/40'
                        : 'bg-slate-50 dark:bg-slate-800/60 border-slate-200 dark:border-slate-700/80 hover:border-purple-300 dark:hover:border-purple-700'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <GripVertical className="w-4 h-4 text-slate-400 shrink-0" />
                      <span className="w-7 text-center text-[11px] font-black text-purple-700 dark:text-purple-300 bg-purple-100 dark:bg-purple-950/70 border border-purple-200 dark:border-purple-800 rounded-md py-0.5 shrink-0">
                        #{idx + 1}
                      </span>
                      <img
                        src={getComicCoverUrl(comic.coverImage)}
                        alt=""
                        onError={handleImageError}
                        referrerPolicy="no-referrer"
                        loading="lazy"
                        className="w-8 h-11 object-cover rounded border border-slate-200 dark:border-slate-700 shrink-0"
                      />
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                          {comic.title || comic.fullTitle || comic.seriesName || 'Untitled'} #{comic.issueNumber}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                          {comic.seriesName || comic.publisher}
                          {releaseLabel ? ` • ${releaseLabel}` : ''}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => moveItem(idx, idx - 1)}
                        aria-label={`Move ${comic.title} #${comic.issueNumber} up`}
                        className="p-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-30 cursor-pointer disabled:cursor-not-allowed"
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === orderedComics.length - 1}
                        onClick={() => moveItem(idx, idx + 1)}
                        aria-label={`Move ${comic.title} #${comic.issueNumber} down`}
                        className="p-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-30 cursor-pointer disabled:cursor-not-allowed"
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/90 flex items-center justify-end gap-2 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-slate-200/80 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={isSaving}
            onClick={handleSave}
            className="px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-500 disabled:opacity-50 text-white text-xs font-extrabold flex items-center gap-1.5 shadow-sm cursor-pointer"
          >
            <Save className="w-3.5 h-3.5" />
            <span>{isSaving ? 'Saving...' : 'Save Canonical Order'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};

export default EventOrderModal;
