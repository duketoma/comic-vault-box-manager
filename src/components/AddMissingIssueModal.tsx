import React, { useEffect, useMemo, useState } from 'react';
import { useBackdropClose } from '../hooks/useBackdropClose';
import { readSanitizedNumericInput } from '../utils/numericInput';
import { Bookmark, Calendar, Info, PlusCircle, X } from 'lucide-react';
import { ComicBook, SeriesIssueTotal } from '../types';
import { MONTH_NAMES } from '../utils/dateUtils';
import {
  buildMissingWishlistComic,
  projectSeriesIssueDate,
  projectSeriesAnnualDate,
} from '../utils/seriesDateProjection';

interface AddMissingIssueModalProps {
  isOpen: boolean;
  onClose: () => void;
  seriesName: string;
  issueNumber: number | null;
  isAnnual?: boolean;
  seriesComics: ComicBook[];
  seriesTotal?: SeriesIssueTotal | null;
  onAddComic: (comic: ComicBook) => void;
}

export const AddMissingIssueModal: React.FC<AddMissingIssueModalProps> = ({
  isOpen,
  onClose,
  seriesName,
  issueNumber,
  isAnnual = false,
  seriesComics,
  seriesTotal,
  onAddComic,
}) => {
  const projected = useMemo(() => {
    if (!isOpen || issueNumber === null) return null;
    return isAnnual
      ? projectSeriesAnnualDate(issueNumber, seriesComics)
      : projectSeriesIssueDate(issueNumber, seriesComics);
  }, [isOpen, issueNumber, isAnnual, seriesComics]);

  const inferred = useMemo(() => {
    const ref = projected?.referenceComic;
    const publisher =
      seriesTotal?.publisher ||
      ref?.publisher ||
      seriesComics.find((c) => c.publisher)?.publisher ||
      'Marvel Comics';
    const volume =
      seriesTotal?.volume ||
      ref?.volume ||
      seriesComics.find((c) => c.volume)?.volume ||
      '';
    const baseTitle = (
      ref?.title ||
      seriesComics.find((c) => c.title)?.title ||
      seriesName
        .replace(/\s*\(Vol\.\s*\d+\)/i, '')
        .replace(/\s*\(\d{4}(?:\s*-\s*\d{4})?\)/i, '')
    ).trim();
    const cleanTitle = isAnnual
      ? /\bannual\b/i.test(baseTitle)
        ? baseTitle
        : `${baseTitle} Annual`
      : baseTitle;
    const genre =
      ref?.genre ||
      seriesComics.find((c) => c.genre)?.genre ||
      'Superhero';
    const writer = ref?.writer || seriesComics.find((c) => c.writer)?.writer || '';
    const artist = ref?.artist || seriesComics.find((c) => c.artist)?.artist || '';
    const publicationYear = projected?.publicationYear ?? new Date().getFullYear();
    const publicationMonth = projected?.publicationMonth ?? '';

    return {
      title: cleanTitle,
      publisher,
      volume,
      genre,
      writer,
      artist,
      publicationYear,
      publicationMonth,
    };
  }, [projected, seriesComics, seriesName, seriesTotal]);

  const [title, setTitle] = useState('');
  const [publisher, setPublisher] = useState('');
  const [volume, setVolume] = useState('');
  const [issueInput, setIssueInput] = useState('');
  const [publicationYear, setPublicationYear] = useState<string>('');
  const [publicationMonth, setPublicationMonth] = useState<string>('');
  const [genre, setGenre] = useState('');
  const [writer, setWriter] = useState('');
  const [artist, setArtist] = useState('');
  const [notes, setNotes] = useState('');

  useEffect(() => {
    if (!isOpen || issueNumber === null) return;
    setTitle(inferred.title);
    setPublisher(inferred.publisher);
    setVolume(inferred.volume);
    setIssueInput(String(issueNumber));
    setPublicationYear(String(inferred.publicationYear));
    setPublicationMonth(inferred.publicationMonth);
    setGenre(inferred.genre);
    setWriter(inferred.writer);
    setArtist(inferred.artist);
    setNotes(
      isAnnual
        ? 'Auto-generated wishlist entry for missing series annual'
        : 'Auto-generated wishlist entry for missing series issue'
    );
  }, [isOpen, issueNumber, isAnnual, inferred]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  const backdropClose = useBackdropClose(onClose);

  if (!isOpen || issueNumber === null) return null;

  const parsedYear = Number(publicationYear);
  const validYear =
    Number.isFinite(parsedYear) && parsedYear >= 1900 && parsedYear <= 2100
      ? Math.round(parsedYear)
      : inferred.publicationYear;

  const refComic = projected?.referenceComic;
  const refDateLabel = refComic
    ? [refComic.publicationMonth, refComic.publicationYear].filter(Boolean).join(' ')
    : '';

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const issueStr = issueInput.trim() || String(issueNumber);
    const comic = buildMissingWishlistComic({
      seriesName,
      issueNumber: issueStr,
      publisher: publisher.trim() || inferred.publisher,
      volume: volume.trim() || undefined,
      title: title.trim() || inferred.title,
      genre: genre.trim() || 'Superhero',
      writer: writer.trim(),
      artist: artist.trim(),
      publicationYear: validYear,
      publicationMonth: publicationMonth || undefined,
      isAnnual,
    });
    comic.notes = notes.trim();
    onAddComic(comic);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="add-missing-issue-title"
      {...backdropClose}
    >
      <form
        onSubmit={handleSubmit}
        className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 w-full max-w-lg rounded-2xl shadow-2xl overflow-hidden my-8 text-slate-900 dark:text-slate-100 flex flex-col"
      >
        {/* Header */}
        <div className="px-5 py-4 bg-slate-50 dark:bg-slate-800/60 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="p-2 rounded-xl bg-rose-100 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-900/60 shrink-0">
              <Bookmark className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3
                id="add-missing-issue-title"
                className="font-bold text-slate-900 dark:text-slate-100 text-sm sm:text-base truncate"
              >
                Add Missing {isAnnual ? `Annual #${issueNumber}` : `Issue #${issueNumber}`} to Wishlist
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                {seriesName}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Add Missing Issue Modal"
            title="Close"
            className="text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
            <span className="sr-only">Close</span>
          </button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="sm:col-span-2">
              <label
                htmlFor="missing-issue-title"
                className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1"
              >
                Title
              </label>
              <input
                id="missing-issue-title"
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-2 text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:border-indigo-500"
                required
              />
            </div>

            <div>
              <label
                htmlFor="missing-issue-publisher"
                className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1"
              >
                Publisher
              </label>
              <input
                id="missing-issue-publisher"
                type="text"
                value={publisher}
                onChange={(e) => setPublisher(e.target.value)}
                className="w-full bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-2 text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:border-indigo-500"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label
                  htmlFor="missing-issue-number"
                  className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1"
                >
                  Issue #
                </label>
                <input
                  id="missing-issue-number"
                  type="text"
                  value={issueInput}
                  onChange={(e) => setIssueInput(e.target.value)}
                  className="w-full bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-2 text-xs text-slate-800 dark:text-slate-100 font-bold focus:outline-none focus:border-indigo-500"
                  required
                />
              </div>
              <div>
                <label
                  htmlFor="missing-issue-volume"
                  className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1"
                >
                  Volume
                </label>
                <input
                  id="missing-issue-volume"
                  type="text"
                  value={volume}
                  onChange={(e) => setVolume(e.target.value)}
                  placeholder="e.g. Vol. 1"
                  className="w-full bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-2 text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:border-indigo-500"
                />
              </div>
            </div>
          </div>

          {/* Predicted Release Date */}
          <div className="bg-indigo-50/60 dark:bg-indigo-950/30 border border-indigo-200/80 dark:border-indigo-900/60 rounded-xl p-3 space-y-2.5">
            <div className="flex items-center gap-1.5 text-xs font-bold text-indigo-900 dark:text-indigo-200">
              <Calendar className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
              <span>Release Date (Predicted)</span>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label
                  htmlFor="missing-issue-month"
                  className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1"
                >
                  Release Month
                </label>
                <select
                  id="missing-issue-month"
                  value={publicationMonth}
                  onChange={(e) => setPublicationMonth(e.target.value)}
                  className="w-full bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-2 text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:border-indigo-500"
                >
                  <option value="">Unknown / Unspecified</option>
                  {MONTH_NAMES.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label
                  htmlFor="missing-issue-year"
                  className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1"
                >
                  Release Year
                </label>
                <input
                  id="missing-issue-year"
                  type="number"
                  min={1900}
                  max={2100}
                  value={publicationYear}
                  onChange={(e) => setPublicationYear(readSanitizedNumericInput(e))}
                  className="w-full bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-2 text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:border-indigo-500"
                  required
                />
              </div>
            </div>

            <p className="text-[11px] text-slate-600 dark:text-slate-400">
              {projected?.isProjected && refComic ? (
                isAnnual ? (
                  <>
                    Estimated from <strong>{refComic.title} #{refComic.issueNumber}</strong>
                    {refDateLabel ? ` (${refDateLabel})` : ''} assuming 1 annual/year. Adjust as needed.
                  </>
                ) : (
                  <>
                    Estimated from nearest issue <strong>#{refComic.issueNumber}</strong>
                    {refDateLabel ? ` (${refDateLabel})` : ''} assuming 1 issue/month. Adjust if double-shipped or skipped.
                  </>
                )
              ) : (
                <>No dated reference issue found in this series — using fallback year. Adjust as needed.</>
              )}
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <div>
              <label
                htmlFor="missing-issue-genre"
                className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1"
              >
                Genre
              </label>
              <input
                id="missing-issue-genre"
                type="text"
                value={genre}
                onChange={(e) => setGenre(e.target.value)}
                className="w-full bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-2 text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:border-indigo-500"
              />
            </div>
            <div>
              <label
                htmlFor="missing-issue-writer"
                className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1"
              >
                Writer
              </label>
              <input
                id="missing-issue-writer"
                type="text"
                value={writer}
                onChange={(e) => setWriter(e.target.value)}
                placeholder="Optional"
                className="w-full bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-2 text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:border-indigo-500"
              />
            </div>
            <div>
              <label
                htmlFor="missing-issue-artist"
                className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1"
              >
                Artist
              </label>
              <input
                id="missing-issue-artist"
                type="text"
                value={artist}
                onChange={(e) => setArtist(e.target.value)}
                placeholder="Optional"
                className="w-full bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-2 text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:border-indigo-500"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="missing-issue-notes"
              className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1"
            >
              Notes
            </label>
            <input
              id="missing-issue-notes"
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-2 text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:border-indigo-500"
            />
          </div>

          <div className="p-2.5 bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-800 rounded-xl text-[11px] text-slate-600 dark:text-slate-400 flex items-center gap-1.5">
            <Info className="w-3.5 h-3.5 text-slate-500 shrink-0" />
            <span>Defaults: Wishlist • Box -1 (Unassigned) • 0 Copies Owned • Single Issue</span>
          </div>
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 bg-slate-50 dark:bg-slate-800/60 border-t border-slate-100 dark:border-slate-800 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-semibold text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 rounded-lg hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            className="px-4 py-2 bg-rose-900 hover:bg-rose-800 text-white text-xs font-bold rounded-xl shadow-xs transition-all flex items-center gap-1.5 cursor-pointer"
          >
            <PlusCircle className="w-3.5 h-3.5" />
            <span>Add {isAnnual ? `Annual #${issueNumber}` : `Issue #${issueNumber}`} to Wishlist</span>
          </button>
        </div>
      </form>
    </div>
  );
};
