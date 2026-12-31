import React, { useMemo, useState } from 'react';
import { ComicBook, EventProfile, StorageBox } from '../types';
import { getComicCoverUrl, handleImageError } from '../utils/imageUtils';
import {
  computeBoxInsertionHints,
  isStagedForBoxing,
  needsBoxingAction,
  sortBoxes,
} from '../utils/boxUtils';
import { sortComicsByBoxOrder } from '../utils/comicSortUtils';
import { buildEventOrderLookup } from '../utils/eventUtils';
import {
  ArrowDown,
  ArrowUp,
  Check,
  CheckSquare,
  ChevronDown,
  ChevronRight,
  MapPin,
  PackageCheck,
  Square,
  AlertCircle,
} from 'lucide-react';

interface BoxingAssistantProps {
  boxes: StorageBox[];
  comics: ComicBook[];
  eventProfiles?: EventProfile[];
  onCommitComics: (updatedComics: ComicBook[]) => void;
  onSelectComic: (comic: ComicBook) => void;
}

function formatNeighborLabel(comic: ComicBook | null, fallback: string): string {
  if (!comic) return fallback;
  const title = (comic.title || comic.seriesName || comic.fullTitle || 'Untitled').trim();
  const issue = comic.issueNumber ? ` #${String(comic.issueNumber).replace(/^#\s*/, '')}` : '';
  return `${title}${issue}`;
}

export const BoxingAssistant: React.FC<BoxingAssistantProps> = ({
  boxes,
  comics,
  eventProfiles = [],
  onCommitComics,
  onSelectComic,
}) => {
  const [checkedIds, setCheckedIds] = useState<Set<string>>(() => new Set());
  const [collapsedBoxes, setCollapsedBoxes] = useState<Set<number>>(() => new Set());
  const [showUnassigned, setShowUnassigned] = useState<boolean>(false);
  const [lastCommittedMessage, setLastCommittedMessage] = useState<string | null>(null);

  const eventOrderLookup = useMemo(() => buildEventOrderLookup(eventProfiles), [eventProfiles]);
  const sortWithEvents = useMemo(
    () => (list: ComicBook[]) => sortComicsByBoxOrder(list, eventOrderLookup),
    [eventOrderLookup]
  );

  const sortedBoxes = useMemo(() => sortBoxes(boxes), [boxes]);
  const boxMap = useMemo(() => {
    const m = new Map<number, StorageBox>();
    for (const b of sortedBoxes) m.set(b.id, b);
    return m;
  }, [sortedBoxes]);

  const { groups, unassignedStaging, totalStagedCount } = useMemo(() => {
    const stagedWithTarget = comics.filter(needsBoxingAction);
    const unassigned = comics.filter(
      (c) => c.readingStatus !== 'Wishlist' && (c.currentBoxId ?? 0) === 0 && !isStagedForBoxing(c)
    );

    const byTarget = new Map<number, ComicBook[]>();
    for (const c of stagedWithTarget) {
      const targetId = Number(c.proposedBoxId);
      const bucket = byTarget.get(targetId) || [];
      bucket.push(c);
      byTarget.set(targetId, bucket);
    }

    const sortedTargetIds = Array.from(byTarget.keys()).sort((a, b) => a - b);

    const builtGroups = sortedTargetIds.map((targetBoxId) => {
      const box = boxMap.get(targetBoxId) || {
        id: targetBoxId,
        name: `Box #${targetBoxId}`,
        location: 'Storage Rack',
        maxCapacity: 150,
        colorTag: '#64748B',
      };
      const stagedForBox = sortWithEvents(byTarget.get(targetBoxId) || []);
      const existingInBox = comics.filter(
        (c) => c.readingStatus !== 'Wishlist' && (c.currentBoxId ?? 0) === targetBoxId
      );
      const hints = computeBoxInsertionHints(stagedForBox, existingInBox, sortWithEvents);

      // Order rows by insertion position ascending so collector walks front-to-back in the box
      const orderedItems = [...stagedForBox].sort((a, b) => {
        const posA = hints.get(a.id)?.position ?? 0;
        const posB = hints.get(b.id)?.position ?? 0;
        return posA - posB;
      });

      return {
        box,
        items: orderedItems,
        hints,
      };
    });

    return {
      groups: builtGroups,
      unassignedStaging: sortWithEvents(unassigned),
      totalStagedCount: stagedWithTarget.length,
    };
  }, [comics, boxMap, sortWithEvents]);

  // Keep checkedIds scoped only to currently staged comic IDs
  const validStagedIdSet = useMemo(() => {
    const s = new Set<string>();
    for (const g of groups) {
      for (const item of g.items) s.add(item.id);
    }
    return s;
  }, [groups]);

  const effectiveCheckedIds = useMemo(() => {
    const next = new Set<string>();
    checkedIds.forEach((id) => {
      if (validStagedIdSet.has(id)) next.add(id);
    });
    return next;
  }, [checkedIds, validStagedIdSet]);

  const toggleItem = (comicId: string) => {
    setCheckedIds((prev) => {
      const next = new Set(prev);
      if (next.has(comicId)) next.delete(comicId);
      else next.add(comicId);
      return next;
    });
  };

  const toggleBoxItems = (items: ComicBook[], checkAll: boolean) => {
    setCheckedIds((prev) => {
      const next = new Set(prev);
      for (const item of items) {
        if (checkAll) next.add(item.id);
        else next.delete(item.id);
      }
      return next;
    });
  };

  const toggleCollapseBox = (boxId: number) => {
    setCollapsedBoxes((prev) => {
      const next = new Set(prev);
      if (next.has(boxId)) next.delete(boxId);
      else next.add(boxId);
      return next;
    });
  };

  const handleCommitChecked = (subsetIds?: Set<string>) => {
    const targetIds = subsetIds ?? effectiveCheckedIds;
    if (targetIds.size === 0) return;

    const nowIso = new Date().toISOString();
    let committedCount = 0;
    const updated = comics.map((c) => {
      if (targetIds.has(c.id) && needsBoxingAction(c)) {
        committedCount += 1;
        const targetBoxId = Number(c.proposedBoxId);
        return {
          ...c,
          currentBoxId: targetBoxId,
          proposedBoxId: targetBoxId,
          updatedAt: nowIso,
        };
      }
      return c;
    });

    if (committedCount > 0) {
      onCommitComics(updated);
      setCheckedIds((prev) => {
        const next = new Set(prev);
        targetIds.forEach((id) => next.delete(id));
        return next;
      });
      setLastCommittedMessage(
        `Committed ${committedCount} ${committedCount === 1 ? 'comic' : 'comics'} into storage.`
      );
      setTimeout(() => setLastCommittedMessage(null), 4000);
    }
  };

  if (totalStagedCount === 0 && unassignedStaging.length === 0) {
    return (
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-10 text-center space-y-3 shadow-xs">
        <div className="w-14 h-14 mx-auto rounded-2xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 flex items-center justify-center">
          <PackageCheck className="w-7 h-7 text-emerald-600 dark:text-emerald-400" />
        </div>
        <h3 className="text-base font-extrabold text-slate-900 dark:text-slate-100">
          All Comics Are Boxed!
        </h3>
        <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
          Your Box #0 staging area is empty. Pull comics from any box or add new comics with a Proposed Box Location, and they will appear here organized by box number.
        </p>
      </div>
    );
  }

  const checkedCount = effectiveCheckedIds.size;
  const progressPct = totalStagedCount > 0 ? Math.round((checkedCount / totalStagedCount) * 100) : 0;

  return (
    <div className="space-y-4 pb-20">
      {/* Sticky Top Action Bar (great on phones while walking box to box) */}
      <div className="sticky top-16 z-20 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border border-slate-200 dark:border-slate-800 rounded-2xl p-4 shadow-sm space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="font-extrabold text-slate-900 dark:text-slate-100 text-base flex items-center gap-2">
              <PackageCheck className="w-5 h-5 text-amber-500" />
              <span>Boxing Assistant</span>
              <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-700">
                {totalStagedCount} awaiting boxing
              </span>
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Walk box by box from lowest number upward. Check off comics as you place them, then tap <strong>Commit Checked</strong>.
            </p>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {checkedCount > 0 && (
              <button
                type="button"
                onClick={() => setCheckedIds(new Set())}
                className="px-3 py-2 rounded-xl text-xs font-bold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors cursor-pointer"
              >
                Clear ({checkedCount})
              </button>
            )}
            <button
              type="button"
              data-testid="boxing-commit-checked"
              disabled={checkedCount === 0}
              onClick={() => handleCommitChecked()}
              className={`px-4 py-2 rounded-xl text-xs font-extrabold flex items-center gap-1.5 shadow-sm transition-all cursor-pointer ${
                checkedCount > 0
                  ? 'bg-emerald-600 hover:bg-emerald-500 text-white active:scale-95'
                  : 'bg-slate-200 dark:bg-slate-800 text-slate-400 dark:text-slate-500 cursor-not-allowed'
              }`}
            >
              <Check className="w-4 h-4" />
              <span>Commit Checked ({checkedCount})</span>
            </button>
          </div>
        </div>

        {/* Progress Bar */}
        {totalStagedCount > 0 && (
          <div className="space-y-1">
            <div className="flex justify-between text-[11px] font-bold text-slate-600 dark:text-slate-400">
              <span>Staged checkmarks ready to commit</span>
              <span>
                {checkedCount} / {totalStagedCount} ({progressPct}%)
              </span>
            </div>
            <div className="w-full h-2 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden border border-slate-200 dark:border-slate-700">
              <div
                className="h-full bg-gradient-to-r from-amber-400 to-emerald-500 transition-all duration-300"
                style={{ width: `${progressPct}%` }}
              />
            </div>
          </div>
        )}

        {lastCommittedMessage && (
          <div className="p-2.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200 text-xs font-bold flex items-center gap-2">
            <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <span>{lastCommittedMessage}</span>
          </div>
        )}
      </div>

      {/* Box-by-box sections (ascending by box number) */}
      <div className="space-y-3">
        {groups.map(({ box, items, hints }) => {
          const isCollapsed = collapsedBoxes.has(box.id);
          const boxCheckedIds = items.filter((i) => effectiveCheckedIds.has(i.id));
          const allChecked = items.length > 0 && boxCheckedIds.length === items.length;
          const accentColor = box.colorTag || '#3B82F6';

          return (
            <div
              key={box.id}
              data-testid={`boxing-group-${box.id}`}
              className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden shadow-xs"
              style={{ borderTop: `4px solid ${accentColor}` }}
            >
              {/* Box Header */}
              <div className="p-3.5 sm:p-4 bg-slate-50/70 dark:bg-slate-800/40 border-b border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <button
                  type="button"
                  onClick={() => toggleCollapseBox(box.id)}
                  className="flex items-center gap-2.5 text-left min-w-0 cursor-pointer"
                >
                  {isCollapsed ? (
                    <ChevronRight className="w-4 h-4 text-slate-500 shrink-0" />
                  ) : (
                    <ChevronDown className="w-4 h-4 text-slate-500 shrink-0" />
                  )}
                  <span
                    className="w-3 h-3 rounded-full shrink-0"
                    style={{ backgroundColor: accentColor }}
                  />
                  <div className="min-w-0">
                    <div className="font-extrabold text-sm text-slate-900 dark:text-slate-100 flex items-center gap-2 flex-wrap">
                      <span>Box #{box.id}: {box.name}</span>
                      <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800">
                        {boxCheckedIds.length}/{items.length} checked
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1 mt-0.5">
                      <MapPin className="w-3 h-3 shrink-0" />
                      <span className="truncate">{box.location}</span>
                    </div>
                  </div>
                </button>

                <div className="flex items-center gap-2 self-end sm:self-auto shrink-0">
                  <button
                    type="button"
                    onClick={() => toggleBoxItems(items, !allChecked)}
                    className="px-2.5 py-1.5 rounded-lg text-[11px] font-bold bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 cursor-pointer"
                  >
                    {allChecked ? 'Uncheck Box' : 'Check All'}
                  </button>
                  {boxCheckedIds.length > 0 && (
                    <button
                      type="button"
                      onClick={() => handleCommitChecked(new Set(boxCheckedIds.map((i) => i.id)))}
                      className="px-2.5 py-1.5 rounded-lg text-[11px] font-bold bg-emerald-600 hover:bg-emerald-500 text-white cursor-pointer flex items-center gap-1"
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>Commit Box ({boxCheckedIds.length})</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Box Items List */}
              {!isCollapsed && (
                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  {items.map((comic) => {
                    const isChecked = effectiveCheckedIds.has(comic.id);
                    const hint = hints.get(comic.id);
                    return (
                      <div
                        key={comic.id}
                        className={`p-3 sm:p-4 flex items-start gap-3 transition-colors ${
                          isChecked
                            ? 'bg-emerald-50/70 dark:bg-emerald-950/25'
                            : 'hover:bg-slate-50/80 dark:hover:bg-slate-800/30'
                        }`}
                      >
                        {/* Large touch-friendly checkbox */}
                        <button
                          type="button"
                          onClick={() => toggleItem(comic.id)}
                          aria-label={isChecked ? `Uncheck ${comic.title} #${comic.issueNumber}` : `Check off ${comic.title} #${comic.issueNumber}`}
                          className={`mt-1 p-1 rounded-lg transition-colors cursor-pointer shrink-0 ${
                            isChecked
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-slate-400 dark:text-slate-500 hover:text-slate-700 dark:hover:text-slate-300'
                          }`}
                        >
                          {isChecked ? (
                            <CheckSquare className="w-6 h-6" />
                          ) : (
                            <Square className="w-6 h-6" />
                          )}
                        </button>

                        {/* Cover thumbnail */}
                        <img
                          src={getComicCoverUrl(comic.coverImage)}
                          alt=""
                          onError={handleImageError}
                          referrerPolicy="no-referrer"
                          loading="lazy"
                          onClick={() => onSelectComic(comic)}
                          className="w-11 h-16 object-cover rounded-lg border border-slate-200 dark:border-slate-700 shadow-xs shrink-0 cursor-pointer"
                        />

                        {/* Comic Info & Insertion Guide */}
                        <div className="min-w-0 flex-1 space-y-1.5">
                          <div className="flex items-start justify-between gap-2">
                            <button
                              type="button"
                              onClick={() => onSelectComic(comic)}
                              className={`text-left font-extrabold text-sm leading-snug hover:text-indigo-600 dark:hover:text-indigo-400 cursor-pointer ${
                                isChecked
                                  ? 'line-through text-slate-500 dark:text-slate-400'
                                  : 'text-slate-900 dark:text-slate-100'
                              }`}
                            >
                              {comic.title || comic.fullTitle || comic.seriesName || 'Untitled Comic'} #{comic.issueNumber}
                            </button>

                            {hint && (
                              <span className="shrink-0 inline-flex items-center px-2 py-0.5 rounded-md bg-amber-100 dark:bg-amber-950/60 text-amber-900 dark:text-amber-300 border border-amber-300 dark:border-amber-700 text-[11px] font-black">
                                #{hint.position} of {hint.totalInBox}
                              </span>
                            )}
                          </div>

                          <div className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-2 flex-wrap">
                            {(comic.currentBoxId ?? 0) > 0 ? (
                              <span className="px-1.5 py-0.2 rounded bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300 border border-sky-200 dark:border-sky-800 font-bold">
                                Pull from Box #{comic.currentBoxId}
                              </span>
                            ) : (
                              <span className="px-1.5 py-0.2 rounded bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800 font-bold">
                                From Staging (Box #0)
                              </span>
                            )}
                            <span>{comic.publisher}</span>
                            {comic.event && (
                              <span className="px-1.5 py-0.2 rounded bg-purple-50 dark:bg-purple-950/50 text-purple-700 dark:text-purple-300 border border-purple-200 dark:border-purple-800 font-semibold">
                                {comic.event}
                              </span>
                            )}
                            <span className="font-mono font-semibold text-slate-600 dark:text-slate-300">
                              {(comic.sizeThickness ?? 1.0).toFixed(1)}u
                            </span>
                            {hint && (
                              <span className="font-semibold text-slate-700 dark:text-slate-300">
                                (~{hint.depthUnits.toFixed(1)}u deep)
                              </span>
                            )}
                          </div>

                          {/* Before / After Placement Neighbors */}
                          {hint && (
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 pt-0.5">
                              <div className="px-2 py-1 rounded-lg bg-slate-100 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-[11px] text-slate-700 dark:text-slate-300 flex items-center gap-1.5 min-w-0">
                                <ArrowUp className="w-3 h-3 text-sky-500 shrink-0" />
                                <span className="font-semibold text-slate-500 dark:text-slate-400 shrink-0">After:</span>
                                <span className="truncate font-bold">
                                  {formatNeighborLabel(hint.prevComic, 'Start of Box')}
                                </span>
                              </div>
                              <div className="px-2 py-1 rounded-lg bg-slate-100 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-[11px] text-slate-700 dark:text-slate-300 flex items-center gap-1.5 min-w-0">
                                <ArrowDown className="w-3 h-3 text-emerald-500 shrink-0" />
                                <span className="font-semibold text-slate-500 dark:text-slate-400 shrink-0">Before:</span>
                                <span className="truncate font-bold">
                                  {formatNeighborLabel(hint.nextComic, 'End of Box')}
                                </span>
                              </div>
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Collapsible section for Box 0 comics without a proposed destination box */}
      {unassignedStaging.length > 0 && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden shadow-xs">
          <button
            type="button"
            onClick={() => setShowUnassigned((v) => !v)}
            className="w-full p-3.5 sm:p-4 bg-slate-50/70 dark:bg-slate-800/40 flex items-center justify-between gap-2 text-left cursor-pointer"
          >
            <div className="flex items-center gap-2 text-xs font-bold text-slate-700 dark:text-slate-200">
              <AlertCircle className="w-4 h-4 text-slate-400 shrink-0" />
              <span>Unassigned Box #0 Comics (No Proposed Box Yet)</span>
              <span className="px-2 py-0.5 rounded-full bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200 text-[10px] font-black">
                {unassignedStaging.length}
              </span>
            </div>
            {showUnassigned ? (
              <ChevronDown className="w-4 h-4 text-slate-500" />
            ) : (
              <ChevronRight className="w-4 h-4 text-slate-500" />
            )}
          </button>

          {showUnassigned && (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {unassignedStaging.map((comic) => (
                <div
                  key={comic.id}
                  onClick={() => onSelectComic(comic)}
                  className="p-3 flex items-center gap-3 hover:bg-slate-50 dark:hover:bg-slate-800/40 cursor-pointer"
                >
                  <img
                    src={getComicCoverUrl(comic.coverImage)}
                    alt=""
                    onError={handleImageError}
                    referrerPolicy="no-referrer"
                    loading="lazy"
                    className="w-9 h-12 object-cover rounded border border-slate-200 dark:border-slate-700 shrink-0"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-bold text-slate-800 dark:text-slate-100 truncate">
                      {comic.title || comic.fullTitle || comic.seriesName || 'Untitled Comic'} #{comic.issueNumber}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                      {comic.publisher} • Assign a Proposed Box in Shelf View or Comic Details
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default BoxingAssistant;
