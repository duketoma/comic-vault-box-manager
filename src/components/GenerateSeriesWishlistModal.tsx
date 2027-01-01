import React, { useState, useMemo, useEffect } from 'react';
import { ComicBook, SeriesIssueTotal } from '../types';
import { Bookmark, Sparkles, Check, X, Calendar, AlertCircle, CheckCircle2, ChevronRight, Layers, Target, Info, Loader2, PlusCircle } from 'lucide-react';
import {
  parseIntegerIssueNumber,
  isAnnualComic,
  isYearDesignatedAnnual,
  extractAnnualNumber,
} from '../utils/comicSortUtils';
import {
  projectSeriesIssueDate,
  projectSeriesAnnualDate,
  buildMissingWishlistComic,
} from '../utils/seriesDateProjection';
import { readSanitizedNumericInput } from '../utils/numericInput';

interface GenerateSeriesWishlistModalProps {
  isOpen: boolean;
  onClose: () => void;
  comics: ComicBook[];
  seriesTotals?: SeriesIssueTotal[];
  initialSeriesName?: string;
  onBatchAddComics: (newComics: ComicBook[]) => Promise<void> | void;
}

export const GenerateSeriesWishlistModal: React.FC<GenerateSeriesWishlistModalProps> = ({
  isOpen,
  onClose,
  comics,
  seriesTotals = [],
  initialSeriesName = '',
  onBatchAddComics,
}) => {
  // Collect all unique series names from collection and seriesTotals
  const allSeriesNames = useMemo(() => {
    const set = new Set<string>();
    comics.forEach((c) => {
      const name = (c.seriesName || c.title || '').trim();
      if (name) set.add(name);
    });
    seriesTotals.forEach((st) => {
      if (st.seriesName && st.seriesName.trim()) set.add(st.seriesName.trim());
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }));
  }, [comics, seriesTotals]);

  const [selectedSeries, setSelectedSeries] = useState<string>('');
  const [customRegularIssues, setCustomRegularIssues] = useState<number | ''>('');
  const [customAnnualIssues, setCustomAnnualIssues] = useState<number | ''>('');
  const [projectDates, setProjectDates] = useState<boolean>(true);
  const [selectedIssueNumbers, setSelectedIssueNumbers] = useState<number[]>([]);
  const [selectedAnnualNumbers, setSelectedAnnualNumbers] = useState<number[]>([]);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  // Initialize selected series when modal opens
  useEffect(() => {
    if (isOpen) {
      setSuccessMessage(null);
      setIsSubmitting(false);
      if (initialSeriesName && allSeriesNames.includes(initialSeriesName)) {
        setSelectedSeries(initialSeriesName);
      } else if (initialSeriesName) {
        // Case-insensitive match fallback
        const match = allSeriesNames.find(s => s.toLowerCase() === initialSeriesName.toLowerCase());
        setSelectedSeries(match || allSeriesNames[0] || '');
      } else if (!selectedSeries && allSeriesNames.length > 0) {
        setSelectedSeries(allSeriesNames[0]);
      }
    }
  }, [isOpen, initialSeriesName, allSeriesNames]);

  // Handle Escape key to close modal
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isOpen) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  // Existing comics for the selected series
  const seriesComics = useMemo(() => {
    if (!selectedSeries) return [];
    const sKey = selectedSeries.toLowerCase().trim();
    return comics.filter((c) => (c.seriesName || c.title || '').trim().toLowerCase() === sKey);
  }, [comics, selectedSeries]);

  // Matching SeriesIssueTotal entry
  const matchedSeriesTotal = useMemo(() => {
    if (!selectedSeries) return null;
    const sKey = selectedSeries.toLowerCase().trim();
    return seriesTotals.find((st) => st.seriesName.trim().toLowerCase() === sKey) || null;
  }, [seriesTotals, selectedSeries]);

  // Derive series metadata (publisher, volume, clean title)
  const seriesMetadata = useMemo(() => {
    const publisher = matchedSeriesTotal?.publisher || seriesComics.find((c) => c.publisher)?.publisher || 'Marvel Comics';
    const volume = matchedSeriesTotal?.volume || seriesComics.find((c) => c.volume)?.volume || '';
    const cleanTitle = (
      seriesComics.find((c) => c.title)?.title ||
      selectedSeries.replace(/\s*\(Vol\.\s*\d+\)/i, '').replace(/\s*\(\d{4}(?:\s*-\s*\d{4})?\)/i, '')
    ).trim();
    const genre = seriesComics.find((c) => c.genre)?.genre || 'Superhero';

    return { publisher, volume, cleanTitle, genre };
  }, [selectedSeries, seriesComics, matchedSeriesTotal]);

  // Known total issues (and optional explicit regular / annual split)
  const verifiedTotal = matchedSeriesTotal?.issueCount || 0;
  const verifiedRegular =
    matchedSeriesTotal?.regularIssueCount !== undefined && matchedSeriesTotal?.regularIssueCount !== null
      ? matchedSeriesTotal.regularIssueCount
      : undefined;
  const verifiedAnnual =
    matchedSeriesTotal?.annualIssueCount !== undefined && matchedSeriesTotal?.annualIssueCount !== null
      ? matchedSeriesTotal.annualIssueCount
      : undefined;

  // Sync customRegularIssues & customAnnualIssues when series changes
  useEffect(() => {
    let annualsInSeries = 0;
    let specialsInSeries = 0;
    let highestRegular = 0;
    seriesComics.forEach((c) => {
      if (isAnnualComic(c)) {
        annualsInSeries += 1;
        return;
      }
      const num = parseIntegerIssueNumber(c.issueNumber);
      if (!isNaN(num)) {
        if (num <= 0) specialsInSeries += 1;
        else if (num > highestRegular) highestRegular = num;
      }
    });

    if (verifiedRegular !== undefined) {
      setCustomRegularIssues(verifiedRegular);
      setCustomAnnualIssues(verifiedAnnual ?? annualsInSeries);
    } else if (verifiedTotal > 0) {
      setCustomAnnualIssues(annualsInSeries);
      setCustomRegularIssues(Math.max(highestRegular, verifiedTotal - annualsInSeries - specialsInSeries));
    } else {
      setCustomRegularIssues(highestRegular > 0 ? highestRegular : 10);
      setCustomAnnualIssues(annualsInSeries);
    }
  }, [selectedSeries, verifiedTotal, verifiedRegular, verifiedAnnual, seriesComics]);

  const effectiveRegular =
    typeof customRegularIssues === 'number' && customRegularIssues > 0
      ? customRegularIssues
      : verifiedRegular ?? verifiedTotal;
  const effectiveAnnual =
    typeof customAnnualIssues === 'number' && customAnnualIssues >= 0
      ? customAnnualIssues
      : verifiedAnnual ?? 0;
  const effectiveTotal = effectiveRegular + effectiveAnnual;

  // Analyze owned, wishlist, annual, special (#-1 / #0), and missing issue numbers
  const analysis = useMemo(() => {
    const ownedSet = new Set<number>();
    const wishlistSet = new Set<number>();
    const ownedAnnualSet = new Set<number>();
    const wishlistAnnualSet = new Set<number>();
    let annualCount = 0;
    let yearDesignatedAnnualCount = 0;
    let specialCount = 0;
    let maxRegular = 0;
    let maxAnnualNum = 0;

    seriesComics.forEach((c) => {
      if (isAnnualComic(c)) {
        annualCount += 1;
        if (isYearDesignatedAnnual(c)) {
          yearDesignatedAnnualCount += 1;
        } else {
          const annNum = extractAnnualNumber(c);
          if (annNum !== null && annNum > 0) {
            if (annNum > maxAnnualNum) maxAnnualNum = annNum;
            if (c.readingStatus === 'Wishlist') {
              wishlistAnnualSet.add(annNum);
            } else {
              ownedAnnualSet.add(annNum);
            }
          }
        }
        return;
      }
      const num = parseIntegerIssueNumber(c.issueNumber);
      if (!isNaN(num)) {
        if (num <= 0) {
          specialCount += 1;
          return;
        }
        if (num > maxRegular) maxRegular = num;
        if (c.readingStatus === 'Wishlist') {
          wishlistSet.add(num);
        } else {
          ownedSet.add(num);
        }
      }
    });

    const regularTotal = effectiveRegular > 0 ? Math.max(maxRegular, effectiveRegular) : maxRegular;
    const sequentialAnnualCap =
      effectiveAnnual > 0
        ? Math.max(maxAnnualNum, Math.max(0, effectiveAnnual - yearDesignatedAnnualCount))
        : maxAnnualNum;

    const missing: number[] = [];
    if (regularTotal > 0) {
      for (let i = 1; i <= Math.min(regularTotal, 500); i++) {
        if (!ownedSet.has(i) && !wishlistSet.has(i)) {
          missing.push(i);
        }
      }
    }

    const missingAnnuals: number[] = [];
    if (sequentialAnnualCap > 0) {
      for (let i = 1; i <= Math.min(sequentialAnnualCap, 100); i++) {
        if (!ownedAnnualSet.has(i) && !wishlistAnnualSet.has(i)) {
          missingAnnuals.push(i);
        }
      }
    }

    return {
      ownedNums: Array.from(ownedSet).sort((a, b) => a - b),
      wishlistNums: Array.from(wishlistSet).sort((a, b) => a - b),
      ownedAnnualNums: Array.from(ownedAnnualSet).sort((a, b) => a - b),
      wishlistAnnualNums: Array.from(wishlistAnnualSet).sort((a, b) => a - b),
      annualCount,
      yearDesignatedAnnualCount,
      sequentialAnnualCap,
      specialCount,
      regularTotal,
      missingNums: missing,
      missingAnnualNums: missingAnnuals,
    };
  }, [seriesComics, effectiveRegular, effectiveAnnual]);

  // Pre-select all missing regular issues & annuals when series or totals change
  useEffect(() => {
    setSelectedIssueNumbers(analysis.missingNums);
    setSelectedAnnualNumbers(analysis.missingAnnualNums);
  }, [analysis.missingNums, analysis.missingAnnualNums]);

  const totalSelectedCount = selectedIssueNumbers.length + selectedAnnualNumbers.length;

  // Live date projection preview samples for missing regular issues & annuals
  const projectionPreview = useMemo(() => {
    if (
      !projectDates ||
      (analysis.missingNums.length === 0 && analysis.missingAnnualNums.length === 0) ||
      seriesComics.length === 0
    ) {
      return null;
    }
    const regularSamples = analysis.missingNums.slice(0, 3).map((num) => {
      const proj = projectSeriesIssueDate(num, seriesComics);
      return {
        key: `reg-${num}`,
        label: `Issue #${num}`,
        dateStr: proj.publicationMonth ? `${proj.publicationMonth} ${proj.publicationYear}` : `${proj.publicationYear}`,
      };
    });
    const annualSamples = analysis.missingAnnualNums.slice(0, 2).map((num) => {
      const proj = projectSeriesAnnualDate(num, seriesComics);
      return {
        key: `ann-${num}`,
        label: `Annual #${num}`,
        dateStr: proj.publicationMonth ? `${proj.publicationMonth} ${proj.publicationYear}` : `${proj.publicationYear}`,
      };
    });
    return [...regularSamples, ...annualSamples];
  }, [projectDates, analysis.missingNums, analysis.missingAnnualNums, seriesComics]);

  const toggleIssueSelection = (issueNum: number) => {
    setSelectedIssueNumbers((prev) =>
      prev.includes(issueNum) ? prev.filter((n) => n !== issueNum) : [...prev, issueNum].sort((a, b) => a - b)
    );
  };

  const toggleAnnualSelection = (annNum: number) => {
    setSelectedAnnualNumbers((prev) =>
      prev.includes(annNum) ? prev.filter((n) => n !== annNum) : [...prev, annNum].sort((a, b) => a - b)
    );
  };

  const handleSelectAll = () => {
    setSelectedIssueNumbers(analysis.missingNums);
  };

  const handleDeselectAll = () => {
    setSelectedIssueNumbers([]);
  };

  const handleSelectAllAnnuals = () => {
    setSelectedAnnualNumbers(analysis.missingAnnualNums);
  };

  const handleDeselectAllAnnuals = () => {
    setSelectedAnnualNumbers([]);
  };

  const handleGenerate = async () => {
    if (totalSelectedCount === 0) return;
    setIsSubmitting(true);
    setSuccessMessage(null);

    try {
      const newRegularComics: ComicBook[] = selectedIssueNumbers.map((issueNum) => {
        let pubYear = new Date().getFullYear();
        let pubMonth: string | undefined = undefined;

        if (projectDates && seriesComics.length > 0) {
          const proj = projectSeriesIssueDate(issueNum, seriesComics);
          pubYear = proj.publicationYear;
          pubMonth = proj.publicationMonth;
        } else if (seriesComics.length > 0) {
          const firstWithYear = seriesComics.find((c) => c.publicationYear);
          if (firstWithYear?.publicationYear) pubYear = firstWithYear.publicationYear;
        }

        return buildMissingWishlistComic({
          seriesName: selectedSeries,
          issueNumber: issueNum,
          publisher: seriesMetadata.publisher,
          volume: seriesMetadata.volume,
          title: seriesMetadata.cleanTitle,
          genre: seriesMetadata.genre,
          publicationYear: pubYear,
          publicationMonth: pubMonth,
        });
      });

      const newAnnualComics: ComicBook[] = selectedAnnualNumbers.map((annNum) => {
        let pubYear = new Date().getFullYear();
        let pubMonth: string | undefined = undefined;

        if (projectDates && seriesComics.length > 0) {
          const proj = projectSeriesAnnualDate(annNum, seriesComics);
          pubYear = proj.publicationYear;
          pubMonth = proj.publicationMonth;
        } else if (seriesComics.length > 0) {
          const firstWithYear = seriesComics.find((c) => c.publicationYear);
          if (firstWithYear?.publicationYear) pubYear = firstWithYear.publicationYear;
        }

        return buildMissingWishlistComic({
          seriesName: selectedSeries,
          issueNumber: annNum,
          publisher: seriesMetadata.publisher,
          volume: seriesMetadata.volume,
          title: seriesMetadata.cleanTitle,
          genre: seriesMetadata.genre,
          publicationYear: pubYear,
          publicationMonth: pubMonth,
          isAnnual: true,
        });
      });

      const newWishlistComics = [...newRegularComics, ...newAnnualComics];

      await onBatchAddComics(newWishlistComics);
      setSuccessMessage(`Successfully generated ${newWishlistComics.length} wishlist issues for ${selectedSeries}!`);
      setTimeout(() => {
        onClose();
      }, 1200);
    } catch (err: any) {
      console.error('Failed to generate series wishlist comics:', err);
    } finally {
      setIsSubmitting(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 w-full max-w-2xl rounded-2xl shadow-2xl overflow-hidden my-8 text-slate-900 dark:text-slate-100 flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="px-6 py-4 bg-slate-50 dark:bg-slate-800/60 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-rose-100 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-900/60">
              <Bookmark className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-bold text-slate-900 dark:text-slate-100 text-base flex items-center gap-2">
                <span>Generate Series Wishlist</span>
                <span className="text-[10px] bg-indigo-100 dark:bg-indigo-950/70 text-indigo-700 dark:text-indigo-300 font-bold px-2 py-0.5 rounded-full border border-indigo-200 dark:border-indigo-800">
                  Missing Run Issues
                </span>
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Automatically create unallocated Wishlist items (0 Copies) for missing series comics
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Generate Series Wishlist Modal"
            title="Close"
            className="text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-5 h-5" />
            <span className="sr-only">Close</span>
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-6 overflow-y-auto space-y-5 flex-1">
          {successMessage && (
            <div className="p-3 bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-300 dark:border-emerald-800 rounded-xl text-emerald-800 dark:text-emerald-200 text-xs font-bold flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <span>{successMessage}</span>
            </div>
          )}

          {/* Series Selection, Regular Issues, and Annuals */}
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <div className="sm:col-span-2">
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                Select Comic Series Run
              </label>
              <select
                value={selectedSeries}
                onChange={(e) => setSelectedSeries(e.target.value)}
                className="w-full bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-2 text-xs text-slate-800 dark:text-slate-100 font-medium focus:outline-none focus:border-indigo-500"
              >
                {allSeriesNames.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1 flex items-center justify-between">
                <span>Regular Issues</span>
                {verifiedTotal > 0 && (
                  <span className="text-[10px] text-emerald-600 dark:text-emerald-400 font-normal">Verified ✓</span>
                )}
              </label>
              <input
                type="number"
                min={1}
                max={500}
                value={customRegularIssues}
                onChange={(e) => {
                  const cleaned = readSanitizedNumericInput(e);
                  setCustomRegularIssues(cleaned === '' ? '' : Number(cleaned));
                }}
                className="w-full bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-2 text-xs text-slate-800 dark:text-slate-100 font-bold focus:outline-none focus:border-indigo-500"
                placeholder="e.g. 149"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                Annuals
              </label>
              <input
                type="number"
                min={0}
                max={100}
                value={customAnnualIssues}
                onChange={(e) => {
                  const cleaned = readSanitizedNumericInput(e);
                  setCustomAnnualIssues(cleaned === '' ? '' : Number(cleaned));
                }}
                className="w-full bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-2 text-xs text-slate-800 dark:text-slate-100 font-bold focus:outline-none focus:border-indigo-500"
                placeholder="e.g. 9"
              />
            </div>
          </div>

          {/* Series Summary Pill Bar */}
          <div className="bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700/70 rounded-xl p-3.5 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2">
                <span className="font-bold text-slate-800 dark:text-slate-200">{seriesMetadata.publisher}</span>
                {seriesMetadata.volume && (
                  <span className="text-slate-500 dark:text-slate-400">({seriesMetadata.volume})</span>
                )}
              </div>
              <div className="flex items-center gap-3 font-semibold text-[11px]">
                <span className="text-indigo-600 dark:text-indigo-400">
                  Owned: <strong>{analysis.ownedNums.length}</strong>
                </span>
                <span className="text-rose-600 dark:text-rose-400">
                  Wishlist: <strong>{analysis.wishlistNums.length}</strong>
                </span>
                {(effectiveAnnual > 0 || analysis.annualCount > 0) && (
                  <span className="text-violet-600 dark:text-violet-400" title={`Combined total (${effectiveTotal}) = ${analysis.regularTotal} regular + ${effectiveAnnual} annual${effectiveAnnual === 1 ? '' : 's'}`}>
                    Annuals: <strong>{analysis.annualCount}/{effectiveAnnual || analysis.annualCount}</strong>
                  </span>
                )}
                {analysis.specialCount > 0 && (
                  <span className="text-sky-600 dark:text-sky-400" title={`Total published (${effectiveTotal}) includes ${analysis.specialCount} special issue${analysis.specialCount === 1 ? '' : 's'} (e.g. #-1, #0) — checking regular issues #1–#${analysis.regularTotal}`}>
                    Specials: <strong>{analysis.specialCount}</strong>
                  </span>
                )}
                <span className="text-amber-600 dark:text-amber-400">
                  Missing: <strong>{analysis.missingNums.length}</strong>
                </span>
              </div>
            </div>

            {/* Run Progress Bar */}
            <div className="w-full bg-slate-200 dark:bg-slate-700 h-2 rounded-full overflow-hidden flex">
              <div
                style={{ width: `${analysis.regularTotal > 0 ? (analysis.ownedNums.length / analysis.regularTotal) * 100 : 0}%` }}
                className="bg-indigo-600 h-full transition-all"
                title={`Owned regular issues: ${analysis.ownedNums.length}`}
              />
              <div
                style={{ width: `${analysis.regularTotal > 0 ? (analysis.wishlistNums.length / analysis.regularTotal) * 100 : 0}%` }}
                className="bg-rose-500 h-full transition-all"
                title={`Wishlist regular issues: ${analysis.wishlistNums.length}`}
              />
            </div>
          </div>

          {/* Missing Issues Selection Area */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-xs font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                <Target className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                <span>
                  Missing Issues to Generate as Wishlist ({selectedIssueNumbers.length} of {analysis.missingNums.length} selected)
                </span>
              </label>
              {analysis.missingNums.length > 0 && (
                <div className="flex items-center gap-2 text-[11px]">
                  <button
                    type="button"
                    onClick={handleSelectAll}
                    className="text-indigo-600 dark:text-indigo-400 hover:underline font-semibold cursor-pointer"
                  >
                    Select All
                  </button>
                  <span className="text-slate-300 dark:text-slate-600">•</span>
                  <button
                    type="button"
                    onClick={handleDeselectAll}
                    className="text-slate-500 dark:text-slate-400 hover:underline font-semibold cursor-pointer"
                  >
                    Deselect All
                  </button>
                </div>
              )}
            </div>

            {analysis.missingNums.length === 0 && analysis.missingAnnualNums.length === 0 ? (
              <div className="p-4 bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 rounded-xl text-center space-y-1">
                <p className="text-xs font-bold text-emerald-800 dark:text-emerald-300">
                  {analysis.ownedNums.length + analysis.ownedAnnualNums.length >= effectiveTotal && effectiveTotal > 0
                    ? 'All published issues in this run are already owned! 🏆'
                    : 'All remaining missing issues in this run are already on your wishlist! 📑'}
                </p>
                <p className="text-[11px] text-emerald-700 dark:text-emerald-400">
                  There are no unrepresented issues to generate between #1 and #{analysis.regularTotal}
                  {effectiveAnnual > 0 ? ` or across ${effectiveAnnual} Annual${effectiveAnnual === 1 ? '' : 's'}` : ''}.
                </p>
              </div>
            ) : (
              <>
                {analysis.missingNums.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 p-3 bg-slate-50 dark:bg-slate-800/50 rounded-xl border border-slate-200 dark:border-slate-700 max-h-40 overflow-y-auto">
                    {analysis.missingNums.map((num) => {
                      const isSelected = selectedIssueNumbers.includes(num);
                      return (
                        <button
                          key={num}
                          type="button"
                          onClick={() => toggleIssueSelection(num)}
                          className={`text-xs font-bold px-2 py-1 rounded-md border flex items-center gap-1 transition-all cursor-pointer ${
                            isSelected
                              ? 'bg-rose-900 text-white border-rose-950 shadow-xs'
                              : 'bg-white dark:bg-slate-900 text-slate-400 dark:text-slate-500 border-dashed border-slate-300 dark:border-slate-700 hover:border-slate-400'
                          }`}
                          title={isSelected ? `Click to exclude Issue #${num}` : `Click to include Issue #${num}`}
                        >
                          {isSelected ? <Check className="w-2.5 h-2.5" /> : <PlusCircle className="w-2.5 h-2.5" />}
                          <span>#{num}</span>
                        </button>
                      );
                    })}
                  </div>
                )}

                {analysis.missingAnnualNums.length > 0 && (
                  <div className="space-y-1.5 pt-1">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-violet-800 dark:text-violet-300">
                        Missing Annuals ({selectedAnnualNumbers.length} of {analysis.missingAnnualNums.length} selected)
                      </span>
                      <div className="flex items-center gap-2 text-[11px]">
                        <button
                          type="button"
                          onClick={handleSelectAllAnnuals}
                          className="text-violet-600 dark:text-violet-400 hover:underline font-semibold cursor-pointer"
                        >
                          Select All
                        </button>
                        <span className="text-slate-300 dark:text-slate-600">•</span>
                        <button
                          type="button"
                          onClick={handleDeselectAllAnnuals}
                          className="text-slate-500 dark:text-slate-400 hover:underline font-semibold cursor-pointer"
                        >
                          Deselect All
                        </button>
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-1.5 p-3 bg-violet-50/60 dark:bg-violet-950/20 rounded-xl border border-violet-200 dark:border-violet-900/60 max-h-32 overflow-y-auto">
                      {analysis.missingAnnualNums.map((annNum) => {
                        const isSelected = selectedAnnualNumbers.includes(annNum);
                        return (
                          <button
                            key={`ann-${annNum}`}
                            type="button"
                            onClick={() => toggleAnnualSelection(annNum)}
                            className={`text-xs font-bold px-2 py-1 rounded-md border flex items-center gap-1 transition-all cursor-pointer ${
                              isSelected
                                ? 'bg-violet-800 text-white border-violet-900 shadow-xs'
                                : 'bg-white dark:bg-slate-900 text-slate-400 dark:text-slate-500 border-dashed border-violet-300 dark:border-violet-800 hover:border-violet-400'
                            }`}
                            title={isSelected ? `Click to exclude Annual #${annNum}` : `Click to include Annual #${annNum}`}
                          >
                            {isSelected ? <Check className="w-2.5 h-2.5" /> : <PlusCircle className="w-2.5 h-2.5" />}
                            <span>Annual #{annNum}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </>
            )}
          </div>

          {/* Release Date Projection Option */}
          <div className="bg-indigo-50/60 dark:bg-indigo-950/30 border border-indigo-200/80 dark:border-indigo-900/60 rounded-xl p-3.5 space-y-2">
            <label className="flex items-start gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={projectDates}
                onChange={(e) => setProjectDates(e.target.checked)}
                className="mt-0.5 rounded text-indigo-600 focus:ring-indigo-500"
              />
              <div className="text-xs space-y-0.5">
                <span className="font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                  <Calendar className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                  Prepopulate projected release year and month (1 issue / month cadence)
                </span>
                <p className="text-[11px] text-slate-600 dark:text-slate-400">
                  Estimates release month and year anchored to closest owned issues with known publication dates.
                </p>
              </div>
            </label>

            {projectDates && projectionPreview && projectionPreview.length > 0 && (
              <div className="pt-2 border-t border-indigo-100 dark:border-indigo-900/60 text-[11px] text-slate-600 dark:text-slate-300 space-y-1">
                <span className="font-semibold text-indigo-900 dark:text-indigo-300">Projected Dates Preview:</span>
                <div className="flex flex-wrap gap-2 pt-0.5">
                  {projectionPreview.map((p) => (
                    <span
                      key={p.key}
                      className="bg-white dark:bg-slate-900 border border-indigo-200 dark:border-indigo-800 text-indigo-950 dark:text-indigo-200 px-2 py-0.5 rounded text-[10px] font-medium"
                    >
                      {p.label} → <strong>{p.dateStr}</strong>
                    </span>
                  ))}
                  {analysis.missingNums.length + analysis.missingAnnualNums.length > projectionPreview.length && (
                    <span className="text-slate-400 dark:text-slate-500 self-center text-[10px]">
                      +{analysis.missingNums.length + analysis.missingAnnualNums.length - projectionPreview.length} more
                    </span>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Generated Wishlist Record Defaults */}
          <div className="p-3 bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-800 rounded-xl text-[11px] text-slate-600 dark:text-slate-400 flex items-center justify-between">
            <span className="flex items-center gap-1.5 font-medium">
              <Info className="w-3.5 h-3.5 text-slate-500 shrink-0" />
              Wishlist defaults: Wishlist, 0 Copies Owned, Single Issue, NoImage cover
            </span>
            <span className="font-bold text-slate-700 dark:text-slate-300 shrink-0">Editable anytime</span>
          </div>
        </div>

        {/* Footer */}
        <div className="px-6 py-4 bg-slate-50 dark:bg-slate-800/60 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-semibold text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 rounded-lg hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer"
          >
            Cancel
          </button>

          <button
            type="button"
            disabled={totalSelectedCount === 0 || isSubmitting}
            onClick={handleGenerate}
            className="px-5 py-2.5 bg-rose-900 hover:bg-rose-800 disabled:opacity-50 text-white text-xs font-bold rounded-xl shadow-xs transition-all flex items-center gap-2 cursor-pointer disabled:cursor-not-allowed"
          >
            {isSubmitting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Generating {totalSelectedCount} Comics...</span>
              </>
            ) : (
              <>
                <Bookmark className="w-4 h-4" />
                <span>Generate {totalSelectedCount} Wishlist Comics</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};
