import React, { useState, useMemo, useEffect, useRef } from 'react';
import {
  ComicBook,
  EventProfile,
  StorageBox,
  StorageBoxType,
  STORAGE_BOX_PRESETS,
  MIN_BOX_CAPACITY,
  MAX_BOX_CAPACITY,
} from '../types';
import { getComicCoverUrl, handleImageError } from '../utils/imageUtils';
import {
  sortBoxes,
  getBoxDisplayName,
  isTrueProposedMove,
  needsBoxingAction,
  pullComicToStaging,
  clampBoxCapacity,
  normalizeBoxType,
  getStorageBoxPreset,
} from '../utils/boxUtils';
import { sortComicsByBoxOrder, computeCrossoverEventSlugs } from '../utils/comicSortUtils';
import { readSanitizedNumericInput } from '../utils/numericInput';
import { buildEventOrderLookup } from '../utils/eventUtils';
import { fetchBoxComics } from '../services/postgresService';
import { 
  Boxes, 
  Layers, 
  ArrowRight, 
  ArrowUpFromLine,
  RotateCcw, 
  Check, 
  AlertTriangle, 
  GripVertical, 
  MapPin, 
  Sliders, 
  Plus,
  Trash2,
  Edit2,
  Heart,
  X,
  PackageCheck,
  Bookmark,
  Box,
  Eye
} from 'lucide-react';
const Box3DVisualizerModal = React.lazy(() => import('./Box3DVisualizerModal'));
import ProposedMovesModal from './ProposedMovesModal';
import BoxingAssistant from './BoxingAssistant';

interface BoxManagerProps {
  boxes: StorageBox[];
  comics: ComicBook[];
  eventProfiles?: EventProfile[];
  onUpdateComics: (updatedComics: ComicBook[]) => void;
  onUpdateBoxCapacity: (boxId: number, newCapacity: number) => void;
  onAddBox?: (boxData?: Partial<StorageBox>) => void;
  onUpdateBox?: (box: StorageBox) => void;
  onDeleteBox?: (boxId: number) => void;
  onSelectComic: (comic: ComicBook) => void;
}

const PRESET_COLORS = [
  '#EF4444', '#F59E0B', '#10B981', '#3B82F6', 
  '#8B5CF6', '#EC4899', '#6366F1', '#14B8A6', 
  '#F97316', '#06B6D4', '#84CC16', '#64748B'
];

const BOX_ZERO: StorageBox = {
  id: 0,
  name: 'Box 0 - Unallocated Staging Queue',
  location: 'Unboxed (In Collection Staging)',
  maxCapacity: 150,
  colorTag: '#F59E0B',
  notes: 'Owned comics in your collection that are not allocated to a physical storage box.',
};

export const BoxManager: React.FC<BoxManagerProps> = ({
  boxes,
  comics,
  eventProfiles = [],
  onUpdateComics,
  onUpdateBoxCapacity,
  onAddBox,
  onUpdateBox,
  onDeleteBox,
  onSelectComic,
}) => {
  const [activeBoxId, setActiveBoxId] = useState<number>(0);
  const [boxViewMode, setBoxViewMode] = useState<'shelf' | 'boxing'>('shelf');
  const [draggedComicId, setDraggedComicId] = useState<string | null>(null);
  const [targetBulkBoxId, setTargetBulkBoxId] = useState<number>(boxes[0]?.id || 1);

  const eventOrderLookup = useMemo(() => buildEventOrderLookup(eventProfiles), [eventProfiles]);
  const crossoverEventSlugs = useMemo(
    () => computeCrossoverEventSlugs(comics, eventProfiles),
    [comics, eventProfiles]
  );
  const [keepSingleTitleEventsInline, setKeepSingleTitleEventsInline] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('comic_vault_box_inline_single_title_events');
      if (saved !== null) return saved === 'true';
    } catch {
      // ignore storage errors
    }
    return true;
  });

  const handleToggleSingleTitleEventsInline = () => {
    setKeepSingleTitleEventsInline((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('comic_vault_box_inline_single_title_events', String(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  };
  const stagedForBoxingCount = useMemo(() => comics.filter(needsBoxingAction).length, [comics]);
  
  // Wishlist Projection Mode Toggle & Expansion Box Type Preset
  const [includeWishlistInStats, setIncludeWishlistInStats] = useState<boolean>(false);
  const [expansionBoxType, setExpansionBoxType] = useState<StorageBoxType>('short_box');

  // 3D Visualizer Modal State
  const [is3DViewerOpen, setIs3DViewerOpen] = useState<boolean>(false);
  const [selected3DBox, setSelected3DBox] = useState<StorageBox | null>(null);
  const [box3DComics, setBox3DComics] = useState<ComicBook[]>([]);
  const [is3DLoading, setIs3DLoading] = useState<boolean>(false);

  // Proposed Moves Review Modal State
  const [isProposedMovesModalOpen, setIsProposedMovesModalOpen] = useState<boolean>(false);

  // Edit / Add Box Modal state
  const [isBoxModalOpen, setIsBoxModalOpen] = useState<boolean>(false);
  const [editingBox, setEditingBox] = useState<StorageBox | null>(null);
  const [modalBoxName, setModalBoxName] = useState<string>('');
  const [modalBoxNameTouched, setModalBoxNameTouched] = useState<boolean>(false);
  const [modalBoxLocation, setModalBoxLocation] = useState<string>('');
  const [modalBoxType, setModalBoxType] = useState<StorageBoxType>('short_box');
  const [modalBoxCapacity, setModalBoxCapacity] = useState<number>(150);
  const [modalBoxColor, setModalBoxColor] = useState<string>('#3B82F6');
  const [modalBoxNotes, setModalBoxNotes] = useState<string>('');

  // Collection vs Wishlist Partitioning
  const inCollectionComics = useMemo(() => {
    return comics.filter((c) => c.readingStatus !== 'Wishlist');
  }, [comics]);

  const wishlistComics = useMemo(() => {
    return comics.filter((c) => c.readingStatus === 'Wishlist');
  }, [comics]);

  // Wishlist Projection Metrics based on comfortable fill density
  const projectionMetrics = useMemo(() => {
    const inColCount = inCollectionComics.length;
    const wishCount = wishlistComics.length;

    const inColThickness = inCollectionComics.reduce((sum, c) => sum + (c.sizeThickness || 1.0), 0);
    const wishThickness = wishlistComics.reduce((sum, c) => sum + (c.sizeThickness || 1.0), 0);

    const totalProjectedCount = inColCount + wishCount;
    const totalProjectedThickness = inColThickness + wishThickness;

    // Derive comfortable working capacity per box (~82% of max capacity, e.g. ~115 units for a 140 max box)
    // to allow easy browsing and prevent overstuffing
    const avgMaxCapacity = boxes.length > 0
      ? boxes.reduce((sum, b) => sum + (b.maxCapacity || 140), 0) / boxes.length
      : 140;
    const currentTotalCapacity = boxes.reduce((sum, b) => sum + (b.maxCapacity || 140), 0);

    const COMFORTABLE_RATIO = 0.82;
    const comfortableBoxCapacity = Math.max(1, Math.round(avgMaxCapacity * COMFORTABLE_RATIO));

    // Calculate current comfortable headroom across existing boxes
    const currentComfortableTotal = boxes.reduce(
      (sum, b) => sum + Math.round((b.maxCapacity || 140) * COMFORTABLE_RATIO),
      0
    );
    const availableComfortableHeadroom = Math.max(0, currentComfortableTotal - inColThickness);

    // Any wishlisted comics that cannot fit into comfortable headroom require new expansion boxes
    const unaccommodatedWishThickness = Math.max(0, wishThickness - availableComfortableHeadroom);
    const expansionPreset = getStorageBoxPreset(expansionBoxType);
    const expansionComfortableCapacity = Math.max(
      1,
      Math.round(expansionPreset.defaultCapacity * COMFORTABLE_RATIO)
    );
    const additionalBoxesNeeded = Math.ceil(unaccommodatedWishThickness / expansionComfortableCapacity);
    const totalBoxesRequired = boxes.length + additionalBoxesNeeded;

    return {
      inColCount,
      wishCount,
      inColThickness,
      wishThickness,
      totalProjectedCount,
      totalProjectedThickness,
      currentTotalCapacity,
      avgMaxCapacity: Math.round(avgMaxCapacity),
      comfortableBoxCapacity,
      expansionPreset,
      expansionComfortableCapacity,
      totalBoxesRequired,
      additionalBoxesNeeded,
    };
  }, [inCollectionComics, wishlistComics, boxes, expansionBoxType]);

  // Active Comic List based on Wishlist Toggle
  const activeStatsComics = useMemo(() => {
    return includeWishlistInStats ? comics : inCollectionComics;
  }, [includeWishlistInStats, comics, inCollectionComics]);

  const sortedBoxes = useMemo(() => sortBoxes(boxes), [boxes]);

  // Calculate box usage statistics for both Current & Proposed (including Box 0 Staging)
  const boxStats = useMemo(() => {
    const allBoxes = [BOX_ZERO, ...sortedBoxes];
    return allBoxes.map((box) => {
      // Current Comics in Box (respecting Wishlist toggle setting)
      const currentComics = sortComicsByBoxOrder(
        activeStatsComics.filter((c) => (c.currentBoxId ?? 0) === box.id),
        eventOrderLookup,
        { keepSingleTitleEventsInline, crossoverEventSlugs }
      );
      const currentUsedThickness = currentComics.reduce((sum, c) => sum + (c.sizeThickness || 1.0), 0);
      const currentCount = currentComics.length;
      const safeMaxCapacity = Math.max(1, box.maxCapacity || 150);
      const currentPercent = box.id === 0 ? Math.min(100, (currentUsedThickness / 150) * 100) : (currentUsedThickness / safeMaxCapacity) * 100;

      // Proposed Comics (uses proposedBoxId if set, otherwise currentBoxId)
      const proposedComics = sortComicsByBoxOrder(
        activeStatsComics.filter((c) => {
          const hasValidProposed = c.proposedBoxId !== undefined && c.proposedBoxId !== null;
          const targetBox = hasValidProposed ? Number(c.proposedBoxId) : Number(c.currentBoxId ?? 0);
          return targetBox === box.id;
        }),
        eventOrderLookup,
        { keepSingleTitleEventsInline, crossoverEventSlugs }
      );
      const proposedUsedThickness = proposedComics.reduce((sum, c) => sum + (c.sizeThickness || 1.0), 0);
      const proposedCount = proposedComics.length;
      const proposedPercent = box.id === 0 ? Math.min(100, (proposedUsedThickness / 150) * 100) : (proposedUsedThickness / safeMaxCapacity) * 100;

      return {
        box,
        currentComics,
        currentUsedThickness,
        currentCount,
        currentPercent,
        proposedComics,
        proposedUsedThickness,
        proposedCount,
        proposedPercent,
        isCurrentOverCapacity: box.id !== 0 && currentUsedThickness > box.maxCapacity,
        isProposedOverCapacity: box.id !== 0 && proposedUsedThickness > box.maxCapacity,
      };
    });
  }, [boxes, activeStatsComics, eventOrderLookup, keepSingleTitleEventsInline, crossoverEventSlugs]);

  // Count total proposed relocations
  const proposedRelocationsCount = useMemo(() => {
    return comics.filter(isTrueProposedMove).length;
  }, [comics]);

  // Modal Handlers
  const handleOpenAddBoxModal = () => {
    const nextId = boxes.length > 0 ? Math.max(...boxes.map((b) => b.id)) + 1 : 1;
    const defaultPreset = getStorageBoxPreset('short_box');
    setEditingBox(null);
    setModalBoxType(defaultPreset.type);
    setModalBoxName(`Box ${nextId.toString().padStart(2, '0')} - New ${defaultPreset.label}`);
    setModalBoxNameTouched(false);
    setModalBoxLocation('Storage Rack');
    setModalBoxCapacity(defaultPreset.defaultCapacity);
    setModalBoxColor(PRESET_COLORS[(nextId - 1) % PRESET_COLORS.length]);
    setModalBoxNotes('');
    setIsBoxModalOpen(true);
  };

  const handleOpenEditBoxModal = (box: StorageBox) => {
    if (box.id === 0) {
      alert('Box 0 is the system staging area for unallocated comics.');
      return;
    }
    const resolvedCap = clampBoxCapacity(box.maxCapacity, 150);
    const resolvedType = normalizeBoxType(box.boxType, resolvedCap);
    setEditingBox(box);
    setModalBoxType(resolvedType);
    setModalBoxName(box.name);
    setModalBoxNameTouched(true);
    setModalBoxLocation(box.location);
    setModalBoxCapacity(resolvedCap);
    setModalBoxColor(box.colorTag || '#3B82F6');
    setModalBoxNotes(box.notes || '');
    setIsBoxModalOpen(true);
  };

  const handleSelectModalBoxType = (nextType: StorageBoxType) => {
    const preset = getStorageBoxPreset(nextType);
    setModalBoxType(nextType);
    if (nextType !== 'custom') {
      setModalBoxCapacity(preset.defaultCapacity);
    }
    if (!editingBox && !modalBoxNameTouched) {
      const nextId = boxes.length > 0 ? Math.max(...boxes.map((b) => b.id)) + 1 : 1;
      setModalBoxName(`Box ${nextId.toString().padStart(2, '0')} - New ${preset.label}`);
    }
  };

  const handleBulkMoveBoxZeroToTarget = () => {
    const unallocated = comics.filter((c) => c.readingStatus !== 'Wishlist' && (c.currentBoxId ?? 0) === 0);
    if (unallocated.length === 0) {
      alert('There are currently no unallocated comics in Box 0.');
      return;
    }
    const updated = comics.map((c) => {
      if (c.readingStatus !== 'Wishlist' && (c.currentBoxId ?? 0) === 0) {
        return {
          ...c,
          proposedBoxId: targetBulkBoxId,
        };
      }
      return c;
    });
    onUpdateComics(updated);
  };

  const handleSaveBoxModal = (e: React.FormEvent) => {
    e.preventDefault();
    const fallbackCap = getStorageBoxPreset(modalBoxType).defaultCapacity;
    const clampedCap = clampBoxCapacity(modalBoxCapacity, fallbackCap);

    if (editingBox) {
      if (onUpdateBox) {
        onUpdateBox({
          ...editingBox,
          name: modalBoxName.trim(),
          location: modalBoxLocation.trim(),
          maxCapacity: clampedCap,
          boxType: modalBoxType,
          colorTag: modalBoxColor,
          notes: modalBoxNotes.trim(),
        });
      } else {
        onUpdateBoxCapacity(editingBox.id, clampedCap);
      }
    } else {
      if (onAddBox) {
        onAddBox({
          name: modalBoxName.trim(),
          location: modalBoxLocation.trim(),
          maxCapacity: clampedCap,
          boxType: modalBoxType,
          colorTag: modalBoxColor,
          notes: modalBoxNotes.trim(),
        });
      }
    }
    setIsBoxModalOpen(false);
  };

  const handleDeleteCurrentBox = (boxId: number) => {
    if (boxes.length <= 1) {
      alert('You must keep at least one storage box in your collection.');
      return;
    }
    const comicsInBox = comics.filter((c) => c.currentBoxId === boxId);
    if (comicsInBox.length > 0) {
      if (!confirm(`Box #${boxId} contains ${comicsInBox.length} comic items. Delete box and move items to remaining boxes?`)) {
        return;
      }
    }
    if (onDeleteBox) {
      onDeleteBox(boxId);
      const remaining = boxes.filter((b) => b.id !== boxId);
      if (remaining.length > 0) {
        setActiveBoxId(remaining[0].id);
      }
    }
  };

  // Quick auto-add required wishlist boxes
  const handleAutoAddRequiredWishlistBoxes = () => {
    if (!onAddBox) return;
    const needed = projectionMetrics.additionalBoxesNeeded;
    const preset = projectionMetrics.expansionPreset;
    const maxCurrentId = boxes.length > 0 ? Math.max(...boxes.map((b) => b.id)) : 0;
    for (let i = 0; i < needed; i++) {
      const nextId = maxCurrentId + 1 + i;
      onAddBox({
        name: `Box ${nextId.toString().padStart(2, '0')} - Wishlist ${preset.shortLabel}`,
        location: 'Storage Rack',
        maxCapacity: preset.defaultCapacity,
        boxType: preset.type,
        colorTag: PRESET_COLORS[(nextId - 1) % PRESET_COLORS.length],
        notes: `Auto-added ${preset.label} for wishlist capacity projection`,
      });
    }
  };

  // Drag & Drop
  const handleDragStart = (e: React.DragEvent, comicId: string) => {
    setDraggedComicId(comicId);
    e.dataTransfer.setData('text/plain', comicId);
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
  };

  const handleDropOnBox = (e: React.DragEvent, targetBoxId: number) => {
    e.preventDefault();
    const comicId = e.dataTransfer.getData('text/plain') || draggedComicId;
    if (!comicId) return;

    const updated = comics.map((c) => {
      if (c.id === comicId) {
        return {
          ...c,
          proposedBoxId: targetBoxId,
        };
      }
      return c;
    });

    onUpdateComics(updated);
    setDraggedComicId(null);
  };

  // 3D Visualizer
  const handleOpen3DViewer = async (box: StorageBox) => {
    const sortOpts = { keepSingleTitleEventsInline, crossoverEventSlugs };
    const localOrdered = sortComicsByBoxOrder(
      comics.filter((c) => c.currentBoxId === box.id),
      eventOrderLookup,
      sortOpts
    );
    setSelected3DBox(box);
    setBox3DComics(localOrdered);
    setIs3DViewerOpen(true);
    setIs3DLoading(true);

    try {
      // Fetch ordered comics from backend and only update state if contents differ
      const result = await fetchBoxComics(box.id);
      const fetchedOrdered = sortComicsByBoxOrder(result.comics, eventOrderLookup, sortOpts);
      const isSame =
        fetchedOrdered.length === localOrdered.length &&
        fetchedOrdered.every(
          (c, idx) =>
            c.id === localOrdered[idx].id &&
            c.updatedAt === localOrdered[idx].updatedAt
        );
      if (!isSame) {
        setBox3DComics(fetchedOrdered);
      }
    } catch (error) {
      console.error('Failed to fetch comics for 3D viewer:', error);
    } finally {
      setIs3DLoading(false);
    }
  };

  // Apply proposed moves
  const handleApplyAllProposedMoves = () => {
    const updated = comics.map((c) => {
      if (isTrueProposedMove(c)) {
        return {
          ...c,
          currentBoxId: Number(c.proposedBoxId),
          proposedBoxId: Number(c.proposedBoxId),
        };
      }
      return c;
    });
    onUpdateComics(updated);
  };

  // Discard proposed moves: reset any active proposed moves back to current box
  const handleResetProposedMoves = () => {
    const updated = comics.map((c) => {
      if (isTrueProposedMove(c)) {
        return {
          ...c,
          proposedBoxId: c.currentBoxId ?? 0,
        };
      }
      return c;
    });
    onUpdateComics(updated);
  };

  const selectedBoxStat = boxStats.find((s) => s.box.id === activeBoxId) || boxStats[0] || {
    box: boxes[0] || { id: 1, name: 'Box 01', location: 'Rack', maxCapacity: 150, colorTag: '#3B82F6' },
    currentComics: [],
    currentUsedThickness: 0,
    currentCount: 0,
    currentPercent: 0,
    proposedComics: [],
    proposedUsedThickness: 0,
    proposedCount: 0,
    proposedPercent: 0,
    isCurrentOverCapacity: false,
    isProposedOverCapacity: false,
  };

  // Dynamic Inspector Sizing to stretch and match Left Shelf Grid
  const leftShelfRef = useRef<HTMLDivElement | null>(null);
  const cardTopControlsRef = useRef<HTMLDivElement | null>(null);
  const comicsListRef = useRef<HTMLDivElement | null>(null);
  const [dynamicMaxHeight, setDynamicMaxHeight] = useState<number | undefined>(undefined);

  useEffect(() => {
    const updateHeight = () => {
      if (typeof window === 'undefined') return;
      // On mobile / tablet screens (< 1024px), keep default 380px max-height
      if (window.innerWidth < 1024) {
        setDynamicMaxHeight(undefined);
        return;
      }

      const shelfEl = leftShelfRef.current;
      const controlsEl = cardTopControlsRef.current;

      if (!shelfEl) return;

      const shelfHeight = shelfEl.offsetHeight;
      // Card padding p-5 (40px) + border (2px) + gap before list (8px) = 50px
      const overhead = (controlsEl ? controlsEl.offsetHeight : 210) + 50;

      const availableForList = shelfHeight - overhead;
      const targetMax = Math.max(380, Math.round(availableForList));
      setDynamicMaxHeight(targetMax);
    };

    updateHeight();

    const shelfEl = leftShelfRef.current;
    if (!shelfEl || typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', updateHeight);
      return () => window.removeEventListener('resize', updateHeight);
    }

    const observer = new ResizeObserver(() => {
      updateHeight();
    });

    observer.observe(shelfEl);
    window.addEventListener('resize', updateHeight);

    return () => {
      observer.disconnect();
      window.removeEventListener('resize', updateHeight);
    };
  }, [boxes.length, activeBoxId, selectedBoxStat.currentComics.length, includeWishlistInStats]);

  return (
    <div className="space-y-6">
      
      {/* Storage Rebalancing Header & Control Bar */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-sm">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-slate-100 dark:border-slate-800">
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <Boxes className="w-5 h-5 text-slate-800 dark:text-slate-200" />
              <h2 className="font-bold text-slate-900 dark:text-slate-100 text-base">
                Storage Box Manager ({boxes.length} Boxes)
              </h2>
              <span className="text-xs font-extrabold px-2.5 py-1 bg-slate-900 dark:bg-slate-800 text-white rounded-lg shadow-xs border dark:border-slate-700">
                {activeStatsComics.length} Comics ({activeStatsComics.reduce((sum, c) => sum + (c.sizeThickness || 1.0), 0).toFixed(1)} units)
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-2xl">
              Configure storage containers of any size (Short Boxes, Long Boxes, Graded Cases, Shelves, or Custom 1–{MAX_BOX_CAPACITY} units). Drag and drop comics to relocate, or analyze collection space vs. wishlist capacity.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Wishlist Inclusion Segment Toggle */}
            <div className="bg-slate-100 dark:bg-slate-800 p-1 rounded-xl border border-slate-200 dark:border-slate-700 flex items-center text-xs font-semibold">
              <button
                onClick={() => setIncludeWishlistInStats(false)}
                className={`px-3 py-1.5 rounded-lg transition-all cursor-pointer ${
                  !includeWishlistInStats
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs font-bold'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                In Collection Only
              </button>
              <button
                onClick={() => setIncludeWishlistInStats(true)}
                className={`px-3 py-1.5 rounded-lg transition-all flex items-center gap-1.5 cursor-pointer ${
                  includeWishlistInStats
                    ? 'bg-slate-900 dark:bg-indigo-600 text-white shadow-xs font-bold'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                <Heart className="w-3.5 h-3.5 text-rose-400 fill-rose-400" />
                <span>+ Wishlist Included</span>
              </button>
            </div>

            {/* Shelf View vs Boxing Assistant Toggle */}
            <div className="flex items-center bg-slate-100 dark:bg-slate-800 p-1 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold">
              <button
                type="button"
                onClick={() => setBoxViewMode('shelf')}
                className={`px-3 py-1.5 rounded-lg transition-all cursor-pointer flex items-center gap-1.5 ${
                  boxViewMode === 'shelf'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs font-bold'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                <Boxes className="w-3.5 h-3.5" />
                <span>Shelf View</span>
              </button>
              <button
                type="button"
                data-testid="boxing-assistant-tab"
                onClick={() => setBoxViewMode('boxing')}
                className={`px-3 py-1.5 rounded-lg transition-all cursor-pointer flex items-center gap-1.5 ${
                  boxViewMode === 'boxing'
                    ? 'bg-amber-500 text-amber-950 shadow-xs font-bold'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                <PackageCheck className="w-3.5 h-3.5" />
                <span>Boxing Assistant</span>
                {stagedForBoxingCount > 0 && (
                  <span className={`px-1.5 py-0.2 rounded-full text-[10px] font-black ${
                    boxViewMode === 'boxing'
                      ? 'bg-amber-950/20 text-amber-950'
                      : 'bg-amber-500 text-amber-950'
                  }`}>
                    {stagedForBoxingCount}
                  </span>
                )}
              </button>
            </div>

            {/* Single-Title Events Toggle */}
            <button
              type="button"
              onClick={handleToggleSingleTitleEventsInline}
              className={`px-3 py-2 rounded-xl text-xs font-bold border transition-colors cursor-pointer flex items-center gap-1.5 ${
                keepSingleTitleEventsInline
                  ? 'bg-purple-50 dark:bg-purple-950/50 text-purple-800 dark:text-purple-300 border-purple-300 dark:border-purple-700/80'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-700'
              }`}
              title="Keep single-series story arcs inline in their title run instead of pulling them to the front Events section (applies to Box list & 3D View)"
            >
              <span>
                Single-Title Events: {keepSingleTitleEventsInline ? 'Inline ✓' : 'With Events'}
              </span>
            </button>

            {/* Add Storage Box Button */}
            {onAddBox && (
              <button
                onClick={handleOpenAddBoxModal}
                className="flex items-center gap-1.5 px-3 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold shadow-xs transition-all active:scale-95 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Add Storage Box</span>
              </button>
            )}
          </div>
        </div>

        {/* Wishlist Storage Projection Summary Card */}
        <div className="mt-4 p-4 bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-800 rounded-xl space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <PackageCheck className="w-4 h-4 text-slate-700 dark:text-slate-300 shrink-0" />
              <div>
                <h3 className="font-bold text-xs uppercase tracking-wider text-slate-800 dark:text-slate-200">
                  Storage & Wishlist Projection Summary
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Existing boxes averaged at ~{projectionMetrics.comfortableBoxCapacity} comfortable units (~82% fill); new expansion estimated per{' '}
                  <strong>{projectionMetrics.expansionPreset.label}</strong> (~{projectionMetrics.expansionComfortableCapacity} units).
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
              <label htmlFor="expansion-box-preset" className="text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                Expand with:
              </label>
              <select
                id="expansion-box-preset"
                aria-label="Expansion container preset"
                value={expansionBoxType}
                onChange={(e) => setExpansionBoxType(e.target.value as StorageBoxType)}
                className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 text-xs font-semibold rounded-lg px-2.5 py-1.5 focus:outline-none focus:ring-2 focus:ring-indigo-500 cursor-pointer"
              >
                {STORAGE_BOX_PRESETS.filter((p) => p.type !== 'custom').map((preset) => (
                  <option key={preset.type} value={preset.type}>
                    {preset.label} ({preset.defaultCapacity}u)
                  </option>
                ))}
              </select>

              {projectionMetrics.additionalBoxesNeeded > 0 && onAddBox && (
                <button
                  onClick={handleAutoAddRequiredWishlistBoxes}
                  className="px-3 py-1.5 bg-slate-900 hover:bg-slate-800 dark:bg-indigo-600 dark:hover:bg-indigo-500 text-white text-xs font-bold rounded-lg shadow-xs flex items-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>
                    Add {projectionMetrics.additionalBoxesNeeded} Required {projectionMetrics.expansionPreset.shortLabel}
                    {projectionMetrics.additionalBoxesNeeded > 1 ? 'es' : ''}
                  </span>
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
            <div className={`p-2.5 rounded-lg border transition-all ${!includeWishlistInStats ? 'bg-white dark:bg-slate-900 border-slate-900 dark:border-indigo-500 ring-2 ring-slate-900/10 dark:ring-indigo-500/20 shadow-xs' : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 opacity-80'}`}>
              <div className="flex items-center justify-between">
                <span className="text-[10px] text-slate-500 dark:text-slate-400 font-medium block">In Collection</span>
                {!includeWishlistInStats && (
                  <span className="text-[9px] font-extrabold bg-slate-900 dark:bg-indigo-600 text-white px-1.5 py-0.2 rounded">Active</span>
                )}
              </div>
              <span className="font-extrabold text-slate-900 dark:text-slate-100 text-sm">
                {projectionMetrics.inColCount} <span className="text-[10px] font-normal text-slate-500 dark:text-slate-400">comics</span>
              </span>
              <div className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5">
                {projectionMetrics.inColThickness.toFixed(1)} size units
              </div>
            </div>

            <div className="bg-white dark:bg-slate-900 p-2.5 rounded-lg border border-slate-200 dark:border-slate-800">
              <span className="text-[10px] text-slate-500 dark:text-slate-400 font-medium block flex items-center gap-1">
                <Heart className="w-3 h-3 text-rose-500 fill-rose-500" />
                In Wish List
              </span>
              <span className="font-extrabold text-rose-600 dark:text-rose-400 text-sm">
                {projectionMetrics.wishCount} <span className="text-[10px] font-normal text-slate-500 dark:text-slate-400">comics</span>
              </span>
              <div className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5">
                {projectionMetrics.wishThickness.toFixed(1)} size units
              </div>
            </div>

            <div className={`p-2.5 rounded-lg border transition-all ${includeWishlistInStats ? 'bg-white dark:bg-slate-900 border-slate-900 dark:border-indigo-500 ring-2 ring-slate-900/10 dark:ring-indigo-500/20 shadow-xs' : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 opacity-80'}`}>
              <div className="flex items-center justify-between">
                <span className="text-[10px] text-slate-500 dark:text-slate-400 font-medium block">Projected Total</span>
                {includeWishlistInStats && (
                  <span className="text-[9px] font-extrabold bg-slate-900 dark:bg-indigo-600 text-white px-1.5 py-0.2 rounded">Active</span>
                )}
              </div>
              <span className="font-extrabold text-slate-900 dark:text-slate-100 text-sm">
                {projectionMetrics.totalProjectedCount} <span className="text-[10px] font-normal text-slate-500 dark:text-slate-400">comics</span>
              </span>
              <div className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5">
                {projectionMetrics.totalProjectedThickness.toFixed(1)} size units
              </div>
            </div>

            <div className="bg-white dark:bg-slate-900 p-2.5 rounded-lg border border-slate-200 dark:border-slate-800">
              <span className="text-[10px] text-slate-500 dark:text-slate-400 font-medium block">Required Boxes</span>
              <span className="font-extrabold text-slate-900 dark:text-slate-100 text-sm">
                {projectionMetrics.totalBoxesRequired} <span className="text-[10px] font-normal text-slate-500 dark:text-slate-400">boxes</span>
              </span>
              <div className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5">
                ({boxes.length} configured{projectionMetrics.additionalBoxesNeeded > 0 ? `, +${projectionMetrics.additionalBoxesNeeded} needed` : ''})
              </div>
            </div>
          </div>

          {/* Alert Callout for Box Requirement */}
          {projectionMetrics.additionalBoxesNeeded > 0 ? (
            <div className="p-2.5 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 rounded-lg text-amber-900 dark:text-amber-200 text-xs flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                <span>
                  <strong>Storage Capacity Alert:</strong> Acquiring all {projectionMetrics.wishCount} wishlisted comics will require{' '}
                  <strong>
                    +{projectionMetrics.additionalBoxesNeeded} additional {projectionMetrics.expansionPreset.label.toLowerCase()}
                    {projectionMetrics.additionalBoxesNeeded > 1 ? 'es' : ''}
                  </strong>{' '}
                  (at comfortable ~{projectionMetrics.expansionComfortableCapacity} units each).
                </span>
              </div>
            </div>
          ) : (
            <div className="p-2.5 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60 rounded-lg text-emerald-900 dark:text-emerald-200 text-xs flex items-center gap-2">
              <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <span>
                <strong>Sufficient Capacity:</strong> Your {boxes.length} configured storage box{boxes.length > 1 ? 'es' : ''} ({projectionMetrics.currentTotalCapacity} max capacity units) can fit all current and wishlisted comic acquisitions!
              </span>
            </div>
          )}
        </div>

        {/* Rebalancing Active Banner */}
        {proposedRelocationsCount > 0 && (
          <div className="mt-4 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 rounded-xl p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-amber-900 dark:text-amber-200 text-xs shadow-2xs">
            <div className="flex items-center gap-2.5">
              <AlertTriangle className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0" />
              <div>
                <strong>Rebalancing Proposal Active:</strong> You have proposed moving{' '}
                <span className="font-bold text-amber-950 dark:text-amber-100">{proposedRelocationsCount} comic items</span> to optimal boxes. Review the specific items and destinations before committing.
              </div>
            </div>
            <div className="flex items-center gap-2 self-end sm:self-auto shrink-0">
              <button
                onClick={() => setIsProposedMovesModalOpen(true)}
                className="px-3 py-1.5 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 font-bold rounded-lg text-xs border border-amber-300 dark:border-amber-700 flex items-center gap-1.5 shadow-2xs cursor-pointer transition-all active:scale-95"
              >
                <Eye className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                <span>View Proposed Moves</span>
              </button>
              <button
                onClick={handleApplyAllProposedMoves}
                className="px-3.5 py-1.5 bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold rounded-lg text-xs shadow-2xs cursor-pointer transition-all active:scale-95 flex items-center gap-1"
              >
                <Check className="w-3.5 h-3.5" />
                <span>Commit Moves</span>
              </button>
              <button
                onClick={handleResetProposedMoves}
                className="flex items-center gap-1 py-1.5 px-2.5 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 transition-colors cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Discard</span>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Conditional View: Boxing Assistant vs Shelf Grid */}
      {boxViewMode === 'boxing' ? (
        <BoxingAssistant
          boxes={boxes}
          comics={comics}
          eventProfiles={eventProfiles}
          onCommitComics={onUpdateComics}
          onSelectComic={onSelectComic}
        />
      ) : (
      /* Main 2-Column Desktop Storage View */
      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_420px] 2xl:grid-cols-[minmax(0,1fr)_480px] 4xl:grid-cols-[minmax(0,1fr)_540px] gap-6 items-start">
        
        {/* Left Column: Configured Boxes Shelf Grid */}
        <div ref={leftShelfRef} className="min-w-0 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="font-bold text-slate-800 dark:text-slate-200 text-sm flex items-center gap-2">
              <MapPin className="w-4 h-4 text-slate-700 dark:text-slate-300" />
              <span>Configured Storage Shelf Grid ({boxes.length} Boxes)</span>
            </h3>
            <span className="text-[11px] text-slate-500 dark:text-slate-400">
              {includeWishlistInStats ? 'Showing Collection + Wishlist' : 'Showing In Collection Only'}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 2xl:grid-cols-[repeat(auto-fill,minmax(310px,1fr))] gap-4">
            {boxStats.map((stat) => {
              const { box, currentComics, currentUsedThickness, currentPercent, proposedUsedThickness, proposedPercent, isCurrentOverCapacity, isProposedOverCapacity } = stat;
              const isSelected = box.id === activeBoxId;
              const hasProposal = Math.abs(currentUsedThickness - proposedUsedThickness) > 0.1;
              const accentColor = box.colorTag || (box.id === 0 ? '#F59E0B' : '#3B82F6');
              const previewComics = currentComics.slice(0, 4);
              const boxPreset = getStorageBoxPreset(box.boxType, box.maxCapacity);

              return (
                <div
                  key={box.id}
                  data-testid={`box-card-${box.id}`}
                  onClick={() => setActiveBoxId(box.id)}
                  onDragOver={handleDragOver}
                  onDrop={(e) => handleDropOnBox(e, box.id)}
                  className={`rounded-2xl border overflow-hidden transition-all cursor-pointer relative flex flex-col justify-between group ${
                    isSelected
                      ? 'bg-white dark:bg-slate-900 border-indigo-500 ring-2 ring-indigo-500/25 shadow-lg'
                      : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 hover:shadow-md'
                  }`}
                >
                  {/* Color-Coded Archival Shortbox Spine Plate */}
                  <div
                    className="px-3.5 py-2.5 border-b border-slate-200/80 dark:border-slate-800 flex items-start justify-between gap-2 relative"
                    style={{
                      background: `linear-gradient(135deg, ${accentColor}22 0%, ${accentColor}08 100%)`,
                      borderTop: `4px solid ${accentColor}`,
                    }}
                  >
                    <div className="min-w-0">
                      <div className="font-black text-slate-900 dark:text-white text-xs flex items-center gap-1.5 tracking-tight">
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0 shadow-xs"
                          style={{ backgroundColor: accentColor }}
                        />
                        <span>Box #{box.id}</span>
                        {isCurrentOverCapacity && (
                          <span title="Over Capacity!">
                            <AlertTriangle className="w-3.5 h-3.5 text-rose-500" />
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 truncate mt-0.5">
                        {getBoxDisplayName(box)}
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      {box.id !== 0 && (
                        <>
                          <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded-md bg-slate-900/5 dark:bg-slate-800/80 text-slate-600 dark:text-slate-300 border border-slate-200/70 dark:border-slate-700/80">
                            {boxPreset.shortLabel}
                          </span>
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              handleOpenEditBoxModal(box);
                            }}
                            className="p-1 hover:bg-white/70 dark:hover:bg-slate-800 rounded text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer transition-colors"
                            title="Edit Box Settings"
                          >
                            <Edit2 className="w-3 h-3" />
                          </button>
                        </>
                      )}
                      <span className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded-md bg-white/80 dark:bg-slate-800/90 text-slate-700 dark:text-slate-200 border border-slate-200/80 dark:border-slate-700">
                        {box.id === 0 ? 'Staging' : `${box.maxCapacity}u`}
                      </span>
                    </div>
                  </div>

                  {/* Tactile Shortbox Peeking Cover Fan Tray */}
                  <div className="px-4 pt-3.5 pb-2.5 bg-slate-50/80 dark:bg-slate-950/60 border-b border-slate-100 dark:border-slate-800/80">
                    {previewComics.length > 0 ? (
                      <div className="h-28 flex items-end justify-center gap-0 overflow-hidden pt-2">
                        {previewComics.map((c, idx) => {
                          const rotations = ['-rotate-6', '-rotate-2', 'rotate-2', 'rotate-6'];
                          const rot = rotations[idx] || '';
                          return (
                            <div
                              key={c.id}
                              className={`relative w-16 h-24 sm:w-[70px] sm:h-[104px] -ml-3 first:ml-0 rounded-lg overflow-hidden shadow-lg border border-white/90 dark:border-slate-700 bg-slate-200 dark:bg-slate-800 transition-transform duration-300 group-hover:-translate-y-1.5 group-hover:scale-105 ${rot}`}
                              style={{ zIndex: idx + 1 }}
                            >
                              <img
                                src={getComicCoverUrl(c.coverImage)}
                                alt=""
                                onError={handleImageError}
                                referrerPolicy="no-referrer"
                                loading="lazy"
                                className="w-full h-full object-cover"
                              />
                            </div>
                          );
                        })}
                        {stat.currentCount > 4 && (
                          <span className="ml-2.5 mb-1.5 px-1.5 py-0.5 rounded-md bg-slate-200/80 dark:bg-slate-800 text-[10px] font-extrabold text-slate-600 dark:text-slate-300 border border-slate-300/60 dark:border-slate-700">
                            +{stat.currentCount - 4}
                          </span>
                        )}
                      </div>
                    ) : (
                      <div className="h-28 flex items-center justify-center text-xs font-medium text-slate-400 dark:text-slate-500 border border-dashed border-slate-200 dark:border-slate-800 rounded-xl">
                        Empty {box.id === 0 ? 'Staging Queue' : boxPreset.shortLabel} — Drop comics here
                      </div>
                    )}
                  </div>

                  {/* Fill Level Meter & 82% Comfort Zone Marker */}
                  <div className="p-3.5 space-y-2.5 flex-1 flex flex-col justify-between">
                    <div className="space-y-1.5">
                      <div className="flex justify-between text-[10px] font-semibold">
                        <span className="text-slate-500 dark:text-slate-400">Capacity:</span>
                        <span className={isCurrentOverCapacity ? 'text-rose-600 dark:text-rose-400 font-bold' : 'text-slate-800 dark:text-slate-200'}>
                          {currentUsedThickness.toFixed(1)} / {box.maxCapacity} ({currentPercent.toFixed(0)}%)
                        </span>
                      </div>

                      {/* Segmented Progress Bar with 82% Comfort Threshold Tick */}
                      <div
                        className="relative w-full h-2.5 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden border border-slate-200 dark:border-slate-700"
                        title="Vertical marker indicates comfortable 82% fill capacity"
                      >
                        <div
                          className={`h-full transition-all duration-300 ${
                            isCurrentOverCapacity
                              ? 'bg-gradient-to-r from-rose-500 to-rose-600'
                              : currentPercent > 82
                              ? 'bg-gradient-to-r from-amber-400 to-orange-500'
                              : 'bg-gradient-to-r from-emerald-500 to-teal-500'
                          }`}
                          style={{ width: `${Math.min(currentPercent, 100)}%` }}
                        />
                        {box.id !== 0 && (
                          <div
                            aria-hidden="true"
                            className="absolute top-0 bottom-0 w-0.5 bg-slate-900/45 dark:bg-white/60"
                            style={{ left: '82%' }}
                          />
                        )}
                      </div>

                      {/* Proposed Fill Level if altered */}
                      {hasProposal && (
                        <div className="pt-1 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-[10px]">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setIsProposedMovesModalOpen(true);
                            }}
                            className="text-slate-700 dark:text-slate-300 font-semibold flex items-center gap-1 hover:text-amber-600 dark:hover:text-amber-400 transition-colors cursor-pointer"
                            title="Click to view proposed relocations"
                          >
                            <ArrowRight className="w-3 h-3 text-amber-500" />
                            <span>Proposed:</span>
                            <Eye className="w-3 h-3 text-amber-500 opacity-80" />
                          </button>
                          <span className={isProposedOverCapacity ? 'text-rose-600 font-bold' : 'text-slate-900 dark:text-slate-100 font-bold'}>
                            {proposedUsedThickness.toFixed(1)} u ({proposedPercent.toFixed(0)}%)
                          </span>
                        </div>
                      )}
                    </div>

                    {/* Footer Stats & Prominent 3D View Launcher */}
                    <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2 text-[10px]">
                      <div className="min-w-0">
                        <span className="font-bold text-slate-700 dark:text-slate-200 block">
                          {stat.currentCount} {stat.currentCount === 1 ? 'comic' : 'comics'}
                        </span>
                        <span className="text-slate-400 dark:text-slate-500 italic truncate block max-w-[120px] 2xl:max-w-[180px]">
                          {box.location}
                        </span>
                      </div>

                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleOpen3DViewer(box);
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-[10px] shadow-xs transition-all active:scale-95 cursor-pointer shrink-0"
                        title="View in 3D"
                      >
                        <Box className="w-3 h-3" />
                        <span>3D View</span>
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Right Column: Active Box Inspector & Items List */}
        <div className="min-w-0 space-y-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-sm sticky top-20">
            
            <div ref={cardTopControlsRef}>
              {/* Inspector Box Header */}
              <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-100 dark:border-slate-800">
                <div className="flex items-center gap-3 min-w-0">
                  <div
                    className="w-4 h-12 rounded-md shrink-0 border border-slate-200 dark:border-slate-700 shadow-xs"
                    style={{ backgroundColor: selectedBoxStat.box.colorTag || '#F59E0B' }}
                  />
                  <div className="min-w-0">
                    <h3 className="font-extrabold text-slate-900 dark:text-slate-100 text-base truncate">
                      {selectedBoxStat.box.id === 0 ? 'Box #0: Unallocated Staging Queue' : `Box #${selectedBoxStat.box.id}: ${getBoxDisplayName(selectedBoxStat.box)}`}
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5 mt-0.5 flex-wrap">
                      <MapPin className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500 shrink-0" />
                      <span className="truncate">{selectedBoxStat.box.location}</span>
                      {selectedBoxStat.box.id !== 0 && (
                        <span className="px-1.5 py-0.2 rounded bg-slate-100 dark:bg-slate-800 text-[10px] font-bold text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
                          {getStorageBoxPreset(selectedBoxStat.box.boxType, selectedBoxStat.box.maxCapacity).label} • {selectedBoxStat.box.maxCapacity}u
                        </span>
                      )}
                    </p>
                  </div>
                </div>

                {selectedBoxStat.box.id !== 0 && (
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      onClick={() => handleOpenEditBoxModal(selectedBoxStat.box)}
                      className="p-1.5 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 rounded-lg text-xs border border-slate-200 dark:border-slate-700 flex items-center gap-1 cursor-pointer"
                      title="Edit Box Settings"
                    >
                      <Edit2 className="w-3.5 h-3.5" />
                      <span className="hidden sm:inline">Edit</span>
                    </button>
                    {onDeleteBox && boxes.length > 1 && (
                      <button
                        onClick={() => handleDeleteCurrentBox(selectedBoxStat.box.id)}
                        className="p-1.5 bg-rose-50 dark:bg-rose-950/50 hover:bg-rose-100 dark:hover:bg-rose-900/50 text-rose-700 dark:text-rose-300 rounded-lg text-xs border border-rose-200 dark:border-rose-800 cursor-pointer"
                        title="Delete Storage Box"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                )}
              </div>

              {/* Capacity Meter Card */}
              <div className="my-4 p-3.5 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-800 rounded-xl space-y-2">
                <div className="flex items-center justify-between text-xs font-bold">
                  <span className="text-slate-700 dark:text-slate-300">
                    {selectedBoxStat.box.id === 0 ? 'Staging Volume' : 'Box Fill Capacity'}
                  </span>
                  <span className={selectedBoxStat.isCurrentOverCapacity ? 'text-rose-600' : 'text-slate-900 dark:text-slate-100'}>
                    {selectedBoxStat.currentUsedThickness.toFixed(1)} {selectedBoxStat.box.id === 0 ? 'units unallocated' : `/ ${selectedBoxStat.box.maxCapacity} units (${selectedBoxStat.currentPercent.toFixed(1)}%)`}
                  </span>
                </div>
                <div className="w-full h-3 bg-white dark:bg-slate-900 rounded-full overflow-hidden border border-slate-200 dark:border-slate-700">
                  <div
                    className={`h-full ${
                      selectedBoxStat.box.id === 0
                        ? 'bg-amber-500'
                        : selectedBoxStat.isCurrentOverCapacity
                        ? 'bg-rose-500'
                        : selectedBoxStat.currentPercent > 85
                        ? 'bg-orange-500'
                        : 'bg-emerald-500'
                    }`}
                    style={{ width: `${Math.min(selectedBoxStat.currentPercent, 100)}%` }}
                  />
                </div>

                {selectedBoxStat.isCurrentOverCapacity && (
                  <div className="text-[11px] text-rose-600 font-semibold flex items-center gap-1 pt-1">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                    Warning: Box exceeds recommended capacity! Rebalance to avoid spine crush.
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => handleOpen3DViewer(selectedBoxStat.box)}
                  className="w-full mt-2 py-2 px-3 rounded-xl bg-gradient-to-r from-indigo-600 to-blue-600 hover:from-indigo-500 hover:to-blue-500 text-white text-xs font-extrabold flex items-center justify-center gap-2 shadow-sm transition-all active:scale-[0.99] cursor-pointer"
                >
                  <Box className="w-4 h-4" />
                  <span>Open Interactive 3D Box View</span>
                </button>
              </div>

              {/* Bulk Allocate Controls for Box 0 */}
              {selectedBoxStat.box.id === 0 && selectedBoxStat.currentComics.length > 0 && (
                <div className="my-3 p-3 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 rounded-xl space-y-2 overflow-hidden">
                  <div className="text-xs font-bold text-amber-950 dark:text-amber-200 flex items-center justify-between">
                    <span>Bulk Allocate Box 0 Items</span>
                    <span className="text-[10px] text-amber-800 dark:text-amber-300 font-normal">{selectedBoxStat.currentComics.length} items waiting</span>
                  </div>
                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 min-w-0">
                    <select
                      value={targetBulkBoxId}
                      onChange={(e) => setTargetBulkBoxId(Number(e.target.value))}
                      className="flex-1 min-w-0 w-full truncate bg-white dark:bg-slate-800 border border-amber-300 dark:border-amber-700 text-xs text-slate-800 dark:text-slate-200 rounded-lg px-2.5 py-1.5 focus:outline-none"
                    >
                      {sortedBoxes.map((b) => {
                        const cleanName = b.name.replace(/^\d+\s*[-–]\s*/, '').replace(/^Box\s*\d+\s*[-–]\s*/i, '').trim();
                        const displayName = cleanName.length > 32 ? `${cleanName.slice(0, 30)}...` : (cleanName || b.name);
                        return (
                          <option key={b.id} value={b.id} title={`Box #${b.id}: ${b.name}`}>
                            Box #{b.id}: {displayName}
                          </option>
                        );
                      })}
                    </select>
                    <button
                      onClick={handleBulkMoveBoxZeroToTarget}
                      className="px-3 py-1.5 bg-amber-600 hover:bg-amber-700 text-white font-bold text-xs rounded-lg shadow-xs shrink-0 cursor-pointer text-center"
                    >
                      Allocate All
                    </button>
                  </div>
                </div>
              )}

              {/* List of Comics Header */}
              <div className="flex items-center justify-between pb-2">
                <h4 className="font-bold text-slate-800 dark:text-slate-200 text-xs">
                  Comics inside Box #{selectedBoxStat.box.id} ({selectedBoxStat.currentComics.length})
                </h4>
                <span className="text-[10px] text-slate-400 dark:text-slate-500">Drag item to switch box</span>
              </div>
            </div>

            {/* List of Comics Inside Active Box */}
            <div className="space-y-2">

              <div 
                ref={comicsListRef}
                style={{ maxHeight: dynamicMaxHeight ? `${dynamicMaxHeight}px` : undefined }}
                className="max-h-[380px] overflow-y-auto space-y-2 pr-1 scrollbar-thin"
              >
                {selectedBoxStat.currentComics.length === 0 ? (
                  <div className="text-center py-8 text-slate-400 dark:text-slate-500 text-xs border border-dashed border-slate-200 dark:border-slate-800 rounded-xl">
                    Box #{selectedBoxStat.box.id} is currently empty. Drag comics here to store them.
                  </div>
                ) : (
                  selectedBoxStat.currentComics.map((comic) => (
                    <div
                      key={comic.id}
                      draggable
                      onDragStart={(e) => handleDragStart(e, comic.id)}
                      className="p-2.5 bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700/80 rounded-xl flex items-center justify-between gap-3 hover:border-slate-400 dark:hover:border-slate-600 cursor-grab active:cursor-grabbing transition-all group"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <GripVertical className="w-4 h-4 text-slate-400 dark:text-slate-500 group-hover:text-slate-800 dark:group-hover:text-slate-200 shrink-0" />
                        <img
                          src={getComicCoverUrl(comic.coverImage)}
                          alt=""
                          onError={handleImageError}
                          referrerPolicy="no-referrer"
                          className="w-9 h-12 object-cover rounded shadow-xs border border-slate-200 dark:border-slate-700 shrink-0"
                        />
                        <div className="min-w-0">
                          <h5
                            onClick={() => onSelectComic(comic)}
                            className="font-bold text-slate-800 dark:text-slate-100 text-xs truncate hover:text-slate-900 dark:hover:text-white cursor-pointer flex items-center gap-1.5"
                          >
                            <span>{comic.title || comic.fullTitle || comic.seriesName || 'Untitled Comic'} #{comic.issueNumber}</span>
                            {comic.readingStatus === 'Wishlist' && (
                              <span className="px-1.5 py-0.2 text-[9px] font-bold bg-rose-100 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 rounded border border-rose-200 dark:border-rose-800">
                                Wishlist
                              </span>
                            )}
                          </h5>
                          <p className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                            {comic.format} • {comic.publisher}
                          </p>
                          <div className="flex items-center gap-2 mt-1 text-[10px]">
                            <span className="text-slate-800 dark:text-slate-200 font-bold bg-white dark:bg-slate-900 px-1.5 py-0.5 rounded border border-slate-200 dark:border-slate-700">
                              {(comic.sizeThickness ?? 1.0).toFixed(1)}x Size
                            </span>
                            {isTrueProposedMove(comic) && (
                              <span className="text-slate-900 dark:text-slate-100 font-bold bg-slate-200 dark:bg-slate-700 px-1.5 py-0.5 rounded border border-slate-300 dark:border-slate-600">
                                Proposed → Box {comic.proposedBoxId}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      {/* Actions: Pull (for physical boxes > 0) + Relocate Dropdown */}
                      <div className="flex items-center gap-1.5 shrink-0">
                        {selectedBoxStat.box.id > 0 && comic.readingStatus !== 'Wishlist' && (
                          <button
                            type="button"
                            onClick={() => {
                              const pulled = pullComicToStaging(comic);
                              const updated = comics.map((c) => (c.id === comic.id ? pulled : c));
                              onUpdateComics(updated);
                            }}
                            title={
                              comic.proposedBoxId && Number(comic.proposedBoxId) > 0 && Number(comic.proposedBoxId) !== selectedBoxStat.box.id
                                ? `Pull out of Box #${selectedBoxStat.box.id} to Box #0 Staging (keeps Proposed Box #${comic.proposedBoxId})`
                                : `Pull out of Box #${selectedBoxStat.box.id} to Box #0 Staging (keeps Box #${selectedBoxStat.box.id} as Proposed Box)`
                            }
                            aria-label={`Pull ${comic.title || comic.seriesName || 'comic'} #${comic.issueNumber} to staging`}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-amber-50 dark:bg-amber-950/60 hover:bg-amber-100 dark:hover:bg-amber-900/60 text-amber-800 dark:text-amber-300 border border-amber-300/80 dark:border-amber-700/70 text-[10px] font-bold transition-colors cursor-pointer"
                          >
                            <ArrowUpFromLine className="w-3 h-3" />
                            <span>Pull</span>
                          </button>
                        )}
                        <select
                          value={(comic.proposedBoxId !== undefined && comic.proposedBoxId !== null ? comic.proposedBoxId : comic.currentBoxId) ?? 0}
                          onChange={(e) => {
                            const targetId = Number(e.target.value);
                            const updated = comics.map((c) =>
                              c.id === comic.id ? { ...c, proposedBoxId: targetId } : c
                            );
                            onUpdateComics(updated);
                          }}
                          className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 text-[10px] font-semibold rounded px-1.5 py-1 focus:outline-none shrink-0"
                        >
                          <option value={0}>Box #0 (Unallocated)</option>
                          {sortedBoxes.map((b) => (
                            <option key={b.id} value={b.id}>
                              Box #{b.id}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>

          </div>
        </div>

      </div>
      )}

      {/* Storage Box Configuration / Edit Modal */}
      {isBoxModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl max-w-md w-full p-6 shadow-2xl relative">
            <button
              onClick={() => setIsBoxModalOpen(false)}
              className="absolute right-4 top-4 text-slate-400 hover:text-slate-600 dark:hover:text-slate-300 p-1 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>

            <h3 className="font-extrabold text-slate-900 dark:text-slate-100 text-base flex items-center gap-2 mb-1">
              <Boxes className="w-5 h-5 text-slate-800 dark:text-slate-200" />
              <span>{editingBox ? `Edit Box #${editingBox.id}` : 'Add New Storage Box'}</span>
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">
              Choose a container preset or customize capacity ({MIN_BOX_CAPACITY}–{MAX_BOX_CAPACITY} equivalent issue units).
            </p>

            <form onSubmit={handleSaveBoxModal} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                  Container Type Preset:
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                  {STORAGE_BOX_PRESETS.map((preset) => {
                    const isActive = modalBoxType === preset.type;
                    return (
                      <button
                        key={preset.type}
                        type="button"
                        onClick={() => handleSelectModalBoxType(preset.type)}
                        title={preset.description}
                        className={`px-2.5 py-2 rounded-lg border text-left transition-all cursor-pointer ${
                          isActive
                            ? 'bg-slate-900 dark:bg-indigo-600 text-white border-slate-900 dark:border-indigo-500 shadow-xs'
                            : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-slate-400 dark:hover:border-slate-500'
                        }`}
                      >
                        <div className="text-[11px] font-bold leading-tight truncate">{preset.label}</div>
                        <div className={`text-[10px] mt-0.5 ${isActive ? 'text-slate-200 dark:text-indigo-100' : 'text-slate-500 dark:text-slate-400'}`}>
                          {preset.type === 'custom' ? 'Any size' : `${preset.defaultCapacity} units`}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label htmlFor="box-name-input" className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Box Name / Title:
                </label>
                <input
                  id="box-name-input"
                  type="text"
                  required
                  value={modalBoxName}
                  onChange={(e) => {
                    setModalBoxNameTouched(true);
                    setModalBoxName(e.target.value);
                  }}
                  placeholder="e.g. Box 16 - Modern Marvel & Star Wars"
                  className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-xs text-slate-800 dark:text-slate-100 focus:outline-hidden focus:ring-2 focus:ring-slate-800 dark:focus:ring-indigo-500"
                />
              </div>

              <div>
                <label htmlFor="box-location-input" className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Storage Location:
                </label>
                <input
                  id="box-location-input"
                  type="text"
                  required
                  value={modalBoxLocation}
                  onChange={(e) => setModalBoxLocation(e.target.value)}
                  placeholder="e.g. Closet - Shelf 4"
                  className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-xs text-slate-800 dark:text-slate-100 focus:outline-hidden focus:ring-2 focus:ring-slate-800 dark:focus:ring-indigo-500"
                />
              </div>

              <div>
                <div className="flex justify-between items-center mb-1">
                  <label htmlFor="box-capacity-input" className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                    Max Capacity ({MIN_BOX_CAPACITY}–{MAX_BOX_CAPACITY} Units):
                  </label>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400 font-semibold">
                    1.0 = 1 Single Issue
                  </span>
                </div>
                <input
                  id="box-capacity-input"
                  type="number"
                  min={MIN_BOX_CAPACITY}
                  max={MAX_BOX_CAPACITY}
                  required
                  value={modalBoxCapacity || ''}
                  onChange={(e) => {
                    const raw = readSanitizedNumericInput(e);
                    if (raw === '') {
                      setModalBoxCapacity(0);
                      return;
                    }
                    const parsed = Number(raw);
                    if (Number.isFinite(parsed)) {
                      setModalBoxCapacity(Math.min(MAX_BOX_CAPACITY, Math.max(0, Math.round(parsed))));
                    }
                  }}
                  onBlur={() =>
                    setModalBoxCapacity((prev) =>
                      clampBoxCapacity(prev, getStorageBoxPreset(modalBoxType).defaultCapacity)
                    )
                  }
                  className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-xs text-slate-800 dark:text-slate-100 focus:outline-hidden focus:ring-2 focus:ring-slate-800 dark:focus:ring-indigo-500 font-bold"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Box Color Tag:
                </label>
                <div className="flex items-center gap-2 flex-wrap">
                  {PRESET_COLORS.map((color) => (
                    <button
                      key={color}
                      type="button"
                      onClick={() => setModalBoxColor(color)}
                      className={`w-6 h-6 rounded-full border transition-all cursor-pointer ${
                        modalBoxColor === color ? 'ring-2 ring-slate-900 dark:ring-white ring-offset-2 scale-110' : 'hover:scale-105'
                      }`}
                      style={{ backgroundColor: color }}
                    />
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Notes (Optional):
                </label>
                <textarea
                  rows={2}
                  value={modalBoxNotes}
                  onChange={(e) => setModalBoxNotes(e.target.value)}
                  placeholder="e.g. Stored key issues and oversize hardcovers"
                  className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-xs text-slate-800 dark:text-slate-100 focus:outline-hidden focus:ring-2 focus:ring-slate-800 dark:focus:ring-indigo-500"
                />
              </div>

              <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsBoxModalOpen(false)}
                  className="px-4 py-2 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 font-bold rounded-lg text-xs cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-slate-900 hover:bg-slate-800 dark:bg-indigo-600 dark:hover:bg-indigo-500 text-white font-bold rounded-lg text-xs shadow-xs cursor-pointer"
                >
                  {editingBox ? 'Save Changes' : 'Create Box'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 3D Box Visualizer Modal */}
      {selected3DBox && (
        <React.Suspense fallback={null}>
          <Box3DVisualizerModal
            isOpen={is3DViewerOpen}
            box={selected3DBox}
            allBoxes={sortedBoxes}
            comics={box3DComics}
            eventOrderLookup={eventOrderLookup}
            keepSingleTitleEventsInline={keepSingleTitleEventsInline}
            crossoverEventSlugs={crossoverEventSlugs}
            grailComics={inCollectionComics
              .filter((c) => c.coverImage && !c.coverImage.toLowerCase().includes('noimage'))
              .sort((a, b) => (Number(b.estimatedValue) || 0) - (Number(a.estimatedValue) || 0))
              .slice(0, 3)}
            onSwitchBox={(nextBox) => {
              setActiveBoxId(nextBox.id);
              void handleOpen3DViewer(nextBox);
            }}
            onClose={() => {
              setIs3DViewerOpen(false);
              setSelected3DBox(null);
              setBox3DComics([]);
            }}
            onUpdateComic={onSelectComic}
            onDeleteComic={() => {
              // Can implement delete from 3D view if needed
            }}
          />
        </React.Suspense>
      )}

      {/* Proposed Moves Review Modal */}
      <ProposedMovesModal
        isOpen={isProposedMovesModalOpen}
        onClose={() => setIsProposedMovesModalOpen(false)}
        comics={comics}
        boxes={boxes}
        onUpdateComics={onUpdateComics}
        onSelectComic={onSelectComic}
      />

    </div>
  );
};
