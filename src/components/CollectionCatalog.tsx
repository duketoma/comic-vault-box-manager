import React, { useState, useMemo, useRef, useEffect, useDeferredValue, useCallback } from 'react';
import { ComicBook, EventProfile, PublisherProfile, StorageBox, SeriesIssueTotal, COMIC_FORMATS } from '../types';
import { findPublisherProfile } from '../utils/publisherUtils';
import { buildEventOrderLookup, findEventProfile } from '../utils/eventUtils';
import { CoverImageStatusFilter, getComicCoverUrl, handleImageError, hasRealCoverUrl, matchesCoverImageStatus } from '../utils/imageUtils';
import { sortBoxes, getBoxDisplayName } from '../utils/boxUtils';
import { formatPublicationDate, getMonthIndex, getNormalizedComicDate, MONTH_NAMES } from '../utils/dateUtils';
import { 
  compareComicsByTitleAndIssue, 
  parseIntegerIssueNumber,
  isAnnualComic,
  MultiSortOptions,
  SortCriterion,
  ComicSortField,
  SORT_PRESETS,
  DEFAULT_MULTI_SORT_OPTIONS,
  compareComicsMultiSort,
  computeCrossoverEventSlugs,
  detectActivePresetId,
  getSortFieldLabel,
  getSortDirectionLabel,
} from '../utils/comicSortUtils';
import { computeSeriesCompletionMap, buildSeriesTotalsMap } from '../utils/seriesUtils';
import { 
  CatalogFilters, 
  DEFAULT_CATALOG_FILTERS, 
  MAX_CATALOG_PUBLISH_YEAR, 
  MIN_CATALOG_PUBLISH_YEAR 
} from '../utils/catalogFilterUtils';
import { CatalogSortModal } from './CatalogSortModal';
import { EventOrderModal } from './EventOrderModal';
import { FullArtShowcaseModal } from './FullArtShowcaseModal';
import { AddMissingIssueModal } from './AddMissingIssueModal';
import { VaultSpotlightBanner } from './VaultSpotlightBanner';
import { LongboxFlipView } from './LongboxFlipView';
import { 
  Grid3X3, 
  List, 
  GalleryHorizontalEnd,
  Filter, 
  BookOpen, 
  Star, 
  Tag, 
  Boxes, 
  ArrowUpDown, 
  Layers, 
  X,
  CheckCircle,
  Clock,
  Bookmark,
  Trophy,
  Target,
  Sparkles,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  Check,
  SlidersHorizontal,
  ArrowUp,
  ArrowDown,
  ArrowUpFromLine,
  RotateCcw,
  ImageOff,
  Edit3
} from 'lucide-react';
import {
  DEFAULT_UI_STYLE_PREFS,
  getSlabNumericGradeLabel,
  isComicHolofoilEligible,
  UiStylePreferences,
} from '../utils/uiThemeConfig';

export const CHUNK_SIZE_GRID = 48;
export const CHUNK_SIZE_TABLE = 50;

export const CatalogSkeletonGrid: React.FC<{ count?: number; viewMode?: 'grid' | 'table' }> = ({
  count = 24,
  viewMode = 'grid',
}) => {
  if (viewMode === 'table') {
    const rowCount = Math.min(Math.max(count, 8), 50);
    return (
      <div
        data-testid="catalog-skeleton-grid"
        data-skeleton-mode="table"
        className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden shadow-sm animate-pulse"
      >
        <div className="p-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 flex gap-4">
          <div className="h-4 bg-slate-200 dark:bg-slate-700 rounded w-1/4" />
          <div className="h-4 bg-slate-200 dark:bg-slate-700 rounded w-1/6" />
          <div className="h-4 bg-slate-200 dark:bg-slate-700 rounded w-1/6" />
          <div className="h-4 bg-slate-200 dark:bg-slate-700 rounded w-1/6" />
        </div>
        <div className="divide-y divide-slate-100 dark:divide-slate-800 p-2 space-y-3">
          {Array.from({ length: rowCount }).map((_, i) => (
            <div key={i} className="flex items-center gap-4 py-2 px-2">
              <div className="w-8 h-12 bg-slate-200 dark:bg-slate-700 rounded shrink-0" />
              <div className="flex-1 space-y-2">
                <div className="h-3.5 bg-slate-200 dark:bg-slate-700 rounded w-1/3" />
                <div className="h-2.5 bg-slate-200 dark:bg-slate-700/60 rounded w-1/4" />
              </div>
              <div className="h-3 bg-slate-200 dark:bg-slate-700 rounded w-20" />
              <div className="h-3 bg-slate-200 dark:bg-slate-700 rounded w-16" />
            </div>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div
      data-testid="catalog-skeleton-grid"
      data-skeleton-mode="grid"
      className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 2xl:grid-cols-[repeat(auto-fill,minmax(195px,1fr))] gap-4 4xl:gap-5"
    >
      {Array.from({ length: count }).map((_, idx) => (
        <div
          key={idx}
          className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden shadow-xs flex flex-col justify-between animate-pulse"
        >
          {/* Cover Placeholder */}
          <div className="relative aspect-[2/3] bg-slate-200 dark:bg-slate-800 flex items-center justify-center">
            <div className="w-10 h-10 rounded-lg bg-slate-300 dark:bg-slate-700/60" />
            <div className="absolute top-2 left-2 w-16 h-4 bg-slate-300/80 dark:bg-slate-700/80 rounded" />
            <div className="absolute top-2 right-2 w-12 h-4 bg-slate-300/80 dark:bg-slate-700/80 rounded" />
          </div>
          {/* Card Content Placeholder */}
          <div className="p-3 space-y-2.5">
            <div className="flex justify-between items-center gap-2">
              <div className="h-3.5 bg-slate-200 dark:bg-slate-700 rounded w-3/4" />
              <div className="h-3 bg-slate-200 dark:bg-slate-700 rounded w-6" />
            </div>
            <div className="h-2.5 bg-slate-200 dark:bg-slate-700/60 rounded w-1/2" />
            <div className="flex gap-1.5 pt-1">
              <div className="h-4 bg-slate-100 dark:bg-slate-800 rounded w-14" />
              <div className="h-4 bg-slate-100 dark:bg-slate-800 rounded w-14" />
            </div>
            <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex justify-between">
              <div className="h-3 bg-slate-200 dark:bg-slate-700/60 rounded w-12" />
              <div className="h-3 bg-slate-200 dark:bg-slate-700/60 rounded w-10" />
            </div>
          </div>
        </div>
      ))}
    </div>
  );
};

export interface CollectionCatalogProps {
  comics: ComicBook[];
  boxes: StorageBox[];
  searchQuery: string;
  onSelectComic: (comic: ComicBook) => void;
  onQuickStatusChange: (comicId: string, status: ComicBook['readingStatus']) => void;
  seriesTotals?: SeriesIssueTotal[];
  selectedSeries?: string;
  onSelectSeries?: (series: string) => void;
  onOpenGenerateWishlist?: (seriesName?: string) => void;
  onAddComic?: (comic: ComicBook) => void;
  isLoading?: boolean;
  filters?: CatalogFilters;
  onUpdateFilters?: React.Dispatch<React.SetStateAction<CatalogFilters>>;
  uiStylePrefs?: UiStylePreferences;
  publisherProfiles?: PublisherProfile[];
  onViewPublisherShowcase?: (publisherName: string) => void;
  eventProfiles?: EventProfile[];
  isAdmin?: boolean;
  onEventsChanged?: (next: EventProfile[]) => void;
  onPullComics?: (comicIds: string[]) => void;
}

interface CatalogMetadataCache {
  comicsRef: ComicBook[] | null;
  seriesTotalsRef: SeriesIssueTotal[] | null;
  seriesList: string[];
  seriesTotalsMap: Map<string, SeriesIssueTotal>;
  seriesStatsMap: Map<string, any>;
  seriesRunCounts: { complete: number; near: number; inProgress: number };
  genres: string[];
  publishers: string[];
  authors: string[];
  characters: string[];
  events: string[];
}

let catalogMetadataCache: CatalogMetadataCache = {
  comicsRef: null,
  seriesTotalsRef: null,
  seriesList: [],
  seriesTotalsMap: new Map(),
  seriesStatsMap: new Map(),
  seriesRunCounts: { complete: 0, near: 0, inProgress: 0 },
  genres: [],
  publishers: [],
  authors: [],
  characters: [],
  events: [],
};

interface CatalogFilteredCache {
  comicsRef: ComicBook[] | null;
  seriesTotalsRef: SeriesIssueTotal[] | null;
  cacheKey: string;
  filtered: ComicBook[];
}

let catalogFilteredCache: CatalogFilteredCache = {
  comicsRef: null,
  seriesTotalsRef: null,
  cacheKey: '',
  filtered: [],
};

const EMPTY_SERIES_TOTALS: SeriesIssueTotal[] = [];

function areSeriesTotalsEqual(a: SeriesIssueTotal[] | null | undefined, b: SeriesIssueTotal[] | null | undefined): boolean {
  if (a === b) return true;
  if (!a && !b) return true;
  if (a && b && a.length === 0 && b.length === 0) return true;
  return false;
}

export const CollectionCatalog: React.FC<CollectionCatalogProps> = ({
  comics,
  boxes,
  searchQuery,
  onSelectComic,
  onQuickStatusChange,
  seriesTotals = EMPTY_SERIES_TOTALS,
  selectedSeries: controlledSelectedSeries,
  onSelectSeries: onSelectSeriesProp,
  onOpenGenerateWishlist,
  onAddComic,
  isLoading = false,
  filters,
  onUpdateFilters,
  uiStylePrefs = DEFAULT_UI_STYLE_PREFS,
  publisherProfiles = [],
  onViewPublisherShowcase,
  eventProfiles = [],
  isAdmin = false,
  onEventsChanged,
  onPullComics,
}) => {
  const MAX_PUBLISH_YEAR = MAX_CATALOG_PUBLISH_YEAR;
  const [internalFilters, setInternalFilters] = useState<CatalogFilters>(DEFAULT_CATALOG_FILTERS);
  const activeFilters = filters ?? internalFilters;

  const updateFilter = useCallback(
    <K extends keyof CatalogFilters>(key: K, value: CatalogFilters[K]) => {
      if (onUpdateFilters) {
        onUpdateFilters((prev) => ({ ...prev, [key]: value }));
      } else {
        setInternalFilters((prev) => ({ ...prev, [key]: value }));
      }
    },
    [onUpdateFilters]
  );

  const viewMode = activeFilters.viewMode;
  const setViewMode = (mode: 'grid' | 'table' | 'flip') => updateFilter('viewMode', mode);
  const [isFilterDrawerOpen, setIsFilterDrawerOpen] = useState<boolean>(false);

  const deferredSearchQuery = useDeferredValue(searchQuery);
  const [visibleCount, setVisibleCount] = useState<number>(() => (viewMode === 'grid' ? CHUNK_SIZE_GRID : CHUNK_SIZE_TABLE));
  const isInitialMount = useRef<boolean>(true);
  const [isSettled, setIsSettled] = useState<boolean>(false);

  // Transition settling: allows lightweight skeleton placeholder grid to paint before heavy card tree
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      setIsSettled(true);
    });
    return () => cancelAnimationFrame(frame);
  }, []);

  const { totalOwnedCount, totalWishlistCount } = useMemo(() => {
    let owned = 0;
    let wishlist = 0;
    for (const c of comics) {
      if (c.readingStatus === 'Wishlist') wishlist++;
      else owned++;
    }
    return { totalOwnedCount: owned, totalWishlistCount: wishlist };
  }, [comics]);

  const selectedSeries = controlledSelectedSeries !== undefined ? controlledSelectedSeries : activeFilters.selectedSeries;
  const setSelectedSeries = (val: string) => {
    updateFilter('selectedSeries', val);
    if (onSelectSeriesProp) onSelectSeriesProp(val);
  };
  const selectedRunProgress = activeFilters.selectedRunProgress;
  const setSelectedRunProgress = (val: 'all' | 'complete' | 'near' | 'in_progress') =>
    updateFilter('selectedRunProgress', val);
  const [showRunMatrix, setShowRunMatrix] = useState<boolean>(true);
  const [copiedMissing, setCopiedMissing] = useState<boolean>(false);
  const [missingIssueToAdd, setMissingIssueToAdd] = useState<{ issueNumber: number; isAnnual: boolean } | null>(null);
  const selectedGenre = activeFilters.selectedGenre;
  const setSelectedGenre = (val: string) => updateFilter('selectedGenre', val);
  const selectedPublisher = activeFilters.selectedPublisher;
  const setSelectedPublisher = (val: string) => updateFilter('selectedPublisher', val);
  const selectedAuthor = activeFilters.selectedAuthor;
  const setSelectedAuthor = (val: string) => updateFilter('selectedAuthor', val);
  const selectedCharacter = activeFilters.selectedCharacter;
  const setSelectedCharacter = (val: string) => updateFilter('selectedCharacter', val);
  const selectedBoxId = activeFilters.selectedBoxId;
  const setSelectedBoxId = (val: string) => updateFilter('selectedBoxId', val);
  const selectedStatus = activeFilters.selectedStatus;
  const setSelectedStatus = (val: string) => updateFilter('selectedStatus', val);
  const selectedWishlistScope = activeFilters.selectedWishlistScope || 'exclude';
  const setSelectedWishlistScope = (val: 'exclude' | 'include' | 'only') =>
    updateFilter('selectedWishlistScope', val);
  const selectedFormat = activeFilters.selectedFormat;
  const setSelectedFormat = (val: string) => updateFilter('selectedFormat', val);
  const selectedEvent = activeFilters.selectedEvent;
  const setSelectedEvent = (val: string) => updateFilter('selectedEvent', val);
  const startDate = activeFilters.startDate;
  const setStartDate = (val: string) => updateFilter('startDate', val);
  const endDate = activeFilters.endDate;
  const setEndDate = (val: string) => updateFilter('endDate', val);
  const yearRange = activeFilters.yearRange;
  const setYearRange = (val: [number, number]) => updateFilter('yearRange', val);
  const coverImageStatus: CoverImageStatusFilter = activeFilters.coverImageStatus || (activeFilters.onlyFullArt ? 'full' : 'all');
  const setCoverImageStatus = (val: CoverImageStatusFilter) => {
    if (onUpdateFilters) {
      onUpdateFilters((prev) => ({
        ...prev,
        coverImageStatus: val,
        onlyFullArt: val === 'full',
      }));
    } else {
      setInternalFilters((prev) => ({
        ...prev,
        coverImageStatus: val,
        onlyFullArt: val === 'full',
      }));
    }
  };
  const [fullArtComic, setFullArtComic] = useState<ComicBook | null>(null);
  const [isEventEditorOpen, setIsEventEditorOpen] = useState<boolean>(false);
  const eventOrderLookup = useMemo(() => buildEventOrderLookup(eventProfiles), [eventProfiles]);
  const crossoverEventSlugs = useMemo(
    () => computeCrossoverEventSlugs(comics, eventProfiles),
    [comics, eventProfiles]
  );
  const eventOrderVersion = useMemo(
    () =>
      eventProfiles
        .map((e) => `${e.slug}:${(e.issueOrder || []).length}:${e.updatedAt || ''}`)
        .join(','),
    [eventProfiles]
  );
  const [multiSortOptions, setMultiSortOptions] = useState<MultiSortOptions>(() => {
    try {
      const saved = localStorage.getItem('comic_vault_catalog_sort_v1');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed && Array.isArray(parsed.criteria) && parsed.criteria.length > 0) {
          return {
            ...parsed,
            keepSingleTitleEventsInline: parsed.keepSingleTitleEventsInline ?? true,
          };
        }
      }
    } catch (e) {
      console.error('Failed to load saved catalog sort config:', e);
    }
    return DEFAULT_MULTI_SORT_OPTIONS;
  });

  const [isSortModalOpen, setIsSortModalOpen] = useState<boolean>(false);

  const updateMultiSortOptions = (newOptions: MultiSortOptions) => {
    setMultiSortOptions(newOptions);
    try {
      localStorage.setItem('comic_vault_catalog_sort_v1', JSON.stringify(newOptions));
    } catch (e) {
      console.error('Failed to save catalog sort config:', e);
    }
  };

  const activePresetId = detectActivePresetId(multiSortOptions);
  const activePreset = SORT_PRESETS.find((p) => p.id === activePresetId);

  const handleColumnHeaderClick = (field: ComicSortField, shiftKey: boolean = false) => {
    if (shiftKey) {
      const existingIdx = multiSortOptions.criteria.findIndex((c) => c.field === field);
      if (existingIdx >= 0) {
        const newCrit = [...multiSortOptions.criteria];
        newCrit[existingIdx] = {
          ...newCrit[existingIdx],
          direction: newCrit[existingIdx].direction === 'asc' ? 'desc' : 'asc',
        };
        updateMultiSortOptions({ ...multiSortOptions, criteria: newCrit });
      } else {
        const newCriterion: SortCriterion = {
          id: `crit-${Date.now()}`,
          field,
          direction: 'asc',
        };
        updateMultiSortOptions({
          ...multiSortOptions,
          criteria: [...multiSortOptions.criteria, newCriterion],
        });
      }
    } else {
      const primary = multiSortOptions.criteria[0];
      if (primary && primary.field === field) {
        const newCrit = [...multiSortOptions.criteria];
        newCrit[0] = { ...primary, direction: primary.direction === 'asc' ? 'desc' : 'asc' };
        updateMultiSortOptions({ ...multiSortOptions, criteria: newCrit });
      } else {
        const remaining = multiSortOptions.criteria.filter((c) => c.field !== field);
        const newCrit: SortCriterion[] = [
          { id: `crit-${Date.now()}`, field, direction: 'asc' },
          ...remaining,
        ];
        updateMultiSortOptions({ ...multiSortOptions, criteria: newCrit });
      }
    }
  };

  const getColumnSortIndicator = (field: ComicSortField) => {
    const idx = multiSortOptions.criteria.findIndex((c) => c.field === field);
    if (idx < 0) return null;
    const criterion = multiSortOptions.criteria[idx];
    return (
      <span className="inline-flex items-center gap-0.5 ml-1 text-[10px] font-bold text-indigo-600 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-950/80 px-1 py-0.2 rounded border border-indigo-200 dark:border-indigo-800">
        <span>{idx + 1}</span>
        {criterion.direction === 'asc' ? '▲' : '▼'}
      </span>
    );
  };

  // Extract unique filter options with module-level cache
  const {
    seriesList,
    seriesTotalsMap,
    seriesStatsMap,
    seriesRunCounts,
    genres,
    publishers,
    authors,
    characters,
    events,
  } = useMemo(() => {
    if (
      catalogMetadataCache.comicsRef === comics &&
      areSeriesTotalsEqual(catalogMetadataCache.seriesTotalsRef, seriesTotals)
    ) {
      return catalogMetadataCache;
    }

    const sListSet = new Set<string>();
    const genresSet = new Set<string>();
    const publishersSet = new Set<string>();
    const authorsSet = new Set<string>();
    const charactersSet = new Set<string>();
    const eventsSet = new Set<string>();

    comics.forEach(c => {
      const s = (c.seriesName || c.title || '').trim();
      if (s) sListSet.add(s);
      if (c.genre) genresSet.add(c.genre);
      if (c.publisher) publishersSet.add(c.publisher);
      if (c.writer) authorsSet.add(c.writer);
      if (c.artist) authorsSet.add(c.artist);
      if (Array.isArray(c.creatorContributions)) {
        c.creatorContributions.forEach(cc => {
          if (cc.creatorName) authorsSet.add(cc.creatorName);
        });
      }
      if (Array.isArray(c.characterAppearances)) {
        c.characterAppearances.forEach(ca => {
          if (ca.characterName) charactersSet.add(ca.characterName);
        });
      }
      if (c.event) eventsSet.add(c.event);
    });

    const sTotalsMap = buildSeriesTotalsMap(seriesTotals);
    const sStatsMap = computeSeriesCompletionMap(comics, seriesTotals);

    let complete = 0;
    let near = 0;
    let inProgress = 0;
    sStatsMap.forEach(s => {
      if (s.totalIssues > 0) {
        if (s.isComplete) complete++;
        else if (s.pct >= 75) near++;
        else inProgress++;
      }
    });

    const newCache: CatalogMetadataCache = {
      comicsRef: comics,
      seriesTotalsRef: seriesTotals,
      seriesList: Array.from(sListSet).sort((a, b) => a.localeCompare(b)),
      seriesTotalsMap: sTotalsMap,
      seriesStatsMap: sStatsMap,
      seriesRunCounts: { complete, near, inProgress },
      genres: Array.from(genresSet).sort(),
      publishers: Array.from(publishersSet).sort(),
      authors: Array.from(authorsSet).sort(),
      characters: Array.from(charactersSet).sort(),
      events: Array.from(eventsSet).sort(),
    };

    catalogMetadataCache = newCache;
    return newCache;
  }, [comics, seriesTotals]);

  // Derive a stable cache key for all active filter and sort parameters
  const catalogFilterKey = useMemo(() => JSON.stringify({
    q: deferredSearchQuery,
    series: selectedSeries,
    run: selectedRunProgress,
    genre: selectedGenre,
    pub: selectedPublisher,
    author: selectedAuthor,
    char: selectedCharacter,
    box: selectedBoxId,
    status: selectedStatus,
    wishlistScope: selectedWishlistScope,
    format: selectedFormat,
    event: selectedEvent,
    art: coverImageStatus,
    evOrder: eventOrderVersion,
    start: startDate,
    end: endDate,
    yMin: yearRange[0],
    yMax: yearRange[1],
    sort: multiSortOptions,
  }), [
    deferredSearchQuery,
    selectedSeries,
    selectedRunProgress,
    selectedGenre,
    selectedPublisher,
    selectedAuthor,
    selectedCharacter,
    selectedBoxId,
    selectedStatus,
    selectedWishlistScope,
    selectedFormat,
    selectedEvent,
    coverImageStatus,
    eventOrderVersion,
    startDate,
    endDate,
    yearRange,
    multiSortOptions,
  ]);

  // Filtered & Sorted Comics with module-level cache
  const filteredComics = useMemo(() => {
    const cacheKey = catalogFilterKey;

    if (
      catalogFilteredCache.comicsRef === comics &&
      areSeriesTotalsEqual(catalogFilteredCache.seriesTotalsRef, seriesTotals) &&
      catalogFilteredCache.cacheKey === cacheKey
    ) {
      return catalogFilteredCache.filtered;
    }

    const computed = comics.filter(c => {
      // Search query filter
      if (deferredSearchQuery) {
        const q = deferredSearchQuery.toLowerCase();
        const matchTitle = (c.title || c.fullTitle || c.seriesName || '').toLowerCase().includes(q);
        const matchFullTitle = c.fullTitle ? c.fullTitle.toLowerCase().includes(q) : false;
        const matchSeries = c.seriesName ? c.seriesName.toLowerCase().includes(q) : false;
        const matchIssue = c.issueNumber ? String(c.issueNumber).toLowerCase().includes(q) : false;
        const matchPub = c.publisher ? c.publisher.toLowerCase().includes(q) : false;
        const matchWriter = c.writer ? c.writer.toLowerCase().includes(q) : false;
        const matchArtist = c.artist ? c.artist.toLowerCase().includes(q) : false;
        const matchTag = Array.isArray(c.tags) ? c.tags.some(t => typeof t === 'string' && t.toLowerCase().includes(q)) : false;
        const matchEvent = c.event ? c.event.toLowerCase().includes(q) : false;
        const matchVol = c.volume ? c.volume.toLowerCase().includes(q) : false;
        const matchCreator = Array.isArray(c.creatorContributions) ? c.creatorContributions.some(cc => (cc.creatorName && cc.creatorName.toLowerCase().includes(q)) || (cc.roleName && cc.roleName.toLowerCase().includes(q))) : false;
        const matchChar = Array.isArray(c.characterAppearances) ? c.characterAppearances.some(ca => (ca.characterName && ca.characterName.toLowerCase().includes(q)) || (ca.appearanceType && ca.appearanceType.toLowerCase().includes(q))) : false;
        if (!matchTitle && !matchFullTitle && !matchSeries && !matchIssue && !matchPub && !matchWriter && !matchArtist && !matchTag && !matchEvent && !matchVol && !matchCreator && !matchChar) {
          return false;
        }
      }

      if (selectedSeries !== 'all') {
        const cSeries = (c.seriesName || c.title || '').trim().toLowerCase();
        if (cSeries !== selectedSeries.toLowerCase()) return false;
      }

      if (selectedRunProgress !== 'all') {
        const sKey = (c.seriesName || c.title || '').trim().toLowerCase();
        const stat = seriesStatsMap.get(sKey);
        if (!stat || stat.totalIssues === 0) return false;
        if (selectedRunProgress === 'complete' && !stat.isComplete) return false;
        if (selectedRunProgress === 'near' && (stat.isComplete || stat.pct < 75)) return false;
        if (selectedRunProgress === 'in_progress' && (stat.isComplete || stat.pct >= 75)) return false;
      }

      if (selectedWishlistScope === 'exclude' && c.readingStatus === 'Wishlist') return false;
      if (selectedWishlistScope === 'only' && c.readingStatus !== 'Wishlist') return false;
      if (selectedGenre !== 'all' && c.genre !== selectedGenre) return false;
      if (selectedPublisher !== 'all' && c.publisher !== selectedPublisher) return false;
      if (selectedAuthor !== 'all' && c.writer !== selectedAuthor && c.artist !== selectedAuthor && !c.creatorContributions?.some(cc => cc.creatorName === selectedAuthor)) return false;
      if (selectedCharacter !== 'all' && !c.characterAppearances?.some(ca => ca.characterName === selectedCharacter)) return false;
      if (selectedBoxId !== 'all' && String(c.currentBoxId ?? '') !== selectedBoxId) return false;
      if (selectedStatus !== 'all' && c.readingStatus !== selectedStatus) return false;
      if (selectedFormat !== 'all' && c.format !== selectedFormat) return false;
      if (selectedEvent !== 'all' && c.event !== selectedEvent) return false;
      if (!matchesCoverImageStatus(c, coverImageStatus)) return false;
      // Publication date range filter (if set)
      if (startDate || endDate) {
        const pubIso = getNormalizedComicDate(c).isoDate;
        if (pubIso) {
          if (startDate && pubIso < startDate) return false;
          if (endDate && pubIso > endDate) return false;
        } else {
          // If we can't determine a pub date, exclude when a range is set
          return false;
        }
      }
      if (c.publicationYear < yearRange[0] || c.publicationYear > yearRange[1]) return false;

      return true;
    }).sort((a, b) =>
      compareComicsMultiSort(a, b, {
        ...multiSortOptions,
        keepSingleTitleEventsInline: multiSortOptions.keepSingleTitleEventsInline ?? true,
        crossoverEventSlugs,
        eventOrderLookup,
      })
    );

    catalogFilteredCache = {
      comicsRef: comics,
      seriesTotalsRef: seriesTotals,
      cacheKey,
      filtered: computed,
    };

    return computed;
  }, [
    comics,
    seriesTotals,
    catalogFilterKey,
    deferredSearchQuery,
    selectedSeries,
    selectedRunProgress,
    selectedGenre,
    selectedPublisher,
    selectedAuthor,
    selectedCharacter,
    selectedBoxId,
    selectedStatus,
    selectedFormat,
    selectedEvent,
    coverImageStatus,
    eventOrderLookup,
    crossoverEventSlugs,
    startDate,
    endDate,
    yearRange,
    multiSortOptions,
    seriesStatsMap,
  ]);

  // Combined layout key including viewMode (grid vs table)
  const layoutResetKey = `${catalogFilterKey}|${viewMode}`;

  // Reset visible batches immediately during render to eliminate layout thrashing and prevent mounting elevated nodes
  const [prevLayoutResetKey, setPrevLayoutResetKey] = useState<string>(layoutResetKey);
  if (prevLayoutResetKey !== layoutResetKey) {
    setPrevLayoutResetKey(layoutResetKey);
    setVisibleCount(viewMode === 'grid' ? CHUNK_SIZE_GRID : CHUNK_SIZE_TABLE);
  }

  // Scroll to top when search query, sort criteria, filters, or viewMode change
  useEffect(() => {
    if (isInitialMount.current) {
      isInitialMount.current = false;
      return;
    }
    if (typeof window !== 'undefined') {
      window.scrollTo(0, 0);
    }
  }, [layoutResetKey]);

  const visibleComics = useMemo(() => {
    return filteredComics.slice(0, visibleCount);
  }, [filteredComics, visibleCount]);

  const sentinelRef = useRef<HTMLDivElement | null>(null);
  const hasMore = visibleCount < filteredComics.length;

  useEffect(() => {
    if (!hasMore) return;
    const el = sentinelRef.current;
    if (!el) return;

    if (typeof IntersectionObserver === 'undefined') {
      setVisibleCount(filteredComics.length);
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          setVisibleCount((prev) => {
            const batchSize = viewMode === 'grid' ? CHUNK_SIZE_GRID : CHUNK_SIZE_TABLE;
            return Math.min(prev + batchSize, filteredComics.length);
          });
        }
      },
      {
        root: null,
        rootMargin: '300px',
        threshold: 0.1,
      }
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, [hasMore, viewMode, filteredComics.length, visibleCount, isSettled, isLoading]);

  const resetFilters = () => {
    const nextFilters: CatalogFilters = {
      ...DEFAULT_CATALOG_FILTERS,
      viewMode: activeFilters.viewMode,
    };
    if (onUpdateFilters) {
      onUpdateFilters(nextFilters);
    } else {
      setInternalFilters(nextFilters);
    }
    if (onSelectSeriesProp) {
      onSelectSeriesProp('all');
    }
    setVisibleCount(activeFilters.viewMode === 'grid' ? CHUNK_SIZE_GRID : CHUNK_SIZE_TABLE);
  };

  const hasActiveFilters =
    selectedSeries !== 'all' ||
    selectedRunProgress !== 'all' ||
    selectedGenre !== 'all' ||
    selectedPublisher !== 'all' ||
    selectedAuthor !== 'all' ||
    selectedCharacter !== 'all' ||
    selectedBoxId !== 'all' ||
    selectedStatus !== 'all' ||
    selectedWishlistScope !== 'exclude' ||
    selectedFormat !== 'all' ||
    selectedEvent !== 'all' ||
    coverImageStatus !== 'all' ||
    startDate !== '' ||
    endDate !== '' ||
    yearRange[0] !== MIN_CATALOG_PUBLISH_YEAR ||
    yearRange[1] !== MAX_CATALOG_PUBLISH_YEAR;

  const activeFilterChips: { key: string; label: string; onClear: () => void }[] = [];
  if (selectedSeries !== 'all') activeFilterChips.push({ key: 'series', label: `Series: ${selectedSeries}`, onClear: () => setSelectedSeries('all') });
  if (selectedGenre !== 'all') activeFilterChips.push({ key: 'genre', label: `Genre: ${selectedGenre}`, onClear: () => setSelectedGenre('all') });
  if (selectedPublisher !== 'all') activeFilterChips.push({ key: 'publisher', label: `Publisher: ${selectedPublisher}`, onClear: () => setSelectedPublisher('all') });
  if (selectedAuthor !== 'all') activeFilterChips.push({ key: 'author', label: `Creator: ${selectedAuthor}`, onClear: () => setSelectedAuthor('all') });
  if (selectedCharacter !== 'all') activeFilterChips.push({ key: 'character', label: `Character: ${selectedCharacter}`, onClear: () => setSelectedCharacter('all') });
  if (selectedBoxId !== 'all') activeFilterChips.push({ key: 'box', label: selectedBoxId === '0' ? 'Box #0 (Staging)' : `Box #${selectedBoxId}`, onClear: () => setSelectedBoxId('all') });
  if (selectedStatus !== 'all') activeFilterChips.push({ key: 'status', label: `Status: ${selectedStatus}`, onClear: () => setSelectedStatus('all') });
  if (selectedWishlistScope !== 'exclude') activeFilterChips.push({ key: 'wishlist', label: selectedWishlistScope === 'only' ? 'Wishlist Only' : 'Include Wishlist', onClear: () => setSelectedWishlistScope('exclude') });
  if (selectedFormat !== 'all') activeFilterChips.push({ key: 'format', label: `Format: ${selectedFormat}`, onClear: () => setSelectedFormat('all') });
  if (selectedEvent !== 'all') activeFilterChips.push({ key: 'event', label: `Event: ${selectedEvent}`, onClear: () => setSelectedEvent('all') });
  if (coverImageStatus !== 'all') {
    const coverLabel =
      coverImageStatus === 'none'
        ? 'No Image'
        : coverImageStatus === 'front'
        ? 'Front Cover'
        : 'Full / Wraparound';
    activeFilterChips.push({
      key: 'coverStatus',
      label: `Cover: ${coverLabel}`,
      onClear: () => setCoverImageStatus('all'),
    });
  }
  if (startDate || endDate) activeFilterChips.push({ key: 'date', label: `Date: ${startDate || '...'} → ${endDate || '...'}`, onClear: () => { setStartDate(''); setEndDate(''); } });
  const activeDrawerFilterCount = activeFilterChips.length;

  const matchedPublisherProfile = useMemo(() => {
    if (selectedPublisher === 'all') return null;
    return findPublisherProfile(selectedPublisher, publisherProfiles);
  }, [selectedPublisher, publisherProfiles]);

  const localPublisherLogoFallback = matchedPublisherProfile?.slug
    ? `/publisher-logos/${matchedPublisherProfile.slug}.webp`
    : null;
  const [bannerLogoSrc, setBannerLogoSrc] = useState<string | null>(
    matchedPublisherProfile?.logoUrl || localPublisherLogoFallback
  );
  const [bannerLogoTriedFallback, setBannerLogoTriedFallback] = useState(false);

  useEffect(() => {
    setBannerLogoSrc(matchedPublisherProfile?.logoUrl || localPublisherLogoFallback);
    setBannerLogoTriedFallback(false);
  }, [matchedPublisherProfile?.logoUrl, localPublisherLogoFallback]);

  const selectedPublisherStats = useMemo(() => {
    if (selectedPublisher === 'all') return null;
    let owned = 0;
    let read = 0;
    const seriesSet = new Set<string>();
    for (let i = 0; i < comics.length; i++) {
      const c = comics[i];
      if (!c || c.publisher !== selectedPublisher || c.readingStatus === 'Wishlist') continue;
      owned++;
      if (c.readingStatus === 'Read') read++;
      const s = (c.seriesName || c.title || '').trim().toLowerCase();
      if (s) seriesSet.add(s);
    }
    return {
      owned,
      readPct: owned > 0 ? Math.round((read / owned) * 100) : 0,
      seriesCount: seriesSet.size,
    };
  }, [selectedPublisher, comics]);

  return (
    <div className="space-y-5">
      {/* Vault Spotlight Hero Banner (Collapsible, defaults to expanded) */}
      {!isLoading && !searchQuery.trim() && selectedSeries === 'all' && selectedPublisher === 'all' && (
        <VaultSpotlightBanner
          comics={comics}
          seriesRunCounts={seriesRunCounts}
          onSelectComic={onSelectComic}
          uiStylePrefs={uiStylePrefs}
          onQuickFilter={(filterType) => {
            if (filterType === 'complete') {
              setSelectedRunProgress(selectedRunProgress === 'complete' ? 'all' : 'complete');
            } else if (filterType === 'unread') {
              setSelectedStatus(selectedStatus === 'Unread' ? 'all' : 'Unread');
            } else if (filterType === 'fullArt') {
              setCoverImageStatus(coverImageStatus === 'full' ? 'all' : 'full');
            }
          }}
        />
      )}

      {/* Top Filter Toolbar */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 shadow-sm transition-colors">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-3 border-b border-slate-100 dark:border-slate-800">
          <div className="flex items-center gap-2 flex-wrap">
            <Filter className="w-4 h-4 text-slate-700 dark:text-slate-300" />
            <h2 className="font-bold text-slate-800 dark:text-slate-100 text-sm">Collection Catalog</h2>
            <span className="text-xs text-slate-500 dark:text-slate-400 sm:ml-2">
              Showing <strong className="text-slate-900 dark:text-slate-100">{viewMode === 'flip' ? filteredComics.length : visibleComics.length}</strong> of <strong className="text-slate-900 dark:text-slate-100">{filteredComics.length}</strong> comics ({totalOwnedCount} Owned, {totalWishlistCount} Wishlist)
            </span>
          </div>

          <div className="flex items-center gap-2 sm:gap-3 flex-wrap">
            {/* Collapsible Filter Drawer Toggle */}
            <button
              type="button"
              data-testid="catalog-filter-drawer-toggle"
              onClick={() => setIsFilterDrawerOpen((prev) => !prev)}
              aria-expanded={isFilterDrawerOpen}
              className={`flex items-center gap-1.5 text-xs font-bold px-3 py-1.5 rounded-lg border transition-all cursor-pointer ${
                isFilterDrawerOpen || activeDrawerFilterCount > 0
                  ? 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border-indigo-300 dark:border-indigo-700 shadow-2xs'
                  : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700'
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>Filters</span>
              {activeDrawerFilterCount > 0 && (
                <span className="px-1.5 py-0.2 rounded-full bg-indigo-600 text-white text-[10px] font-black">
                  {activeDrawerFilterCount}
                </span>
              )}
              {isFilterDrawerOpen ? (
                <ChevronUp className="w-3.5 h-3.5 opacity-75" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5 opacity-75" />
              )}
            </button>

            {onPullComics && (() => {
              const pullable = filteredComics.filter(
                (c) => c.readingStatus !== 'Wishlist' && (c.currentBoxId ?? 0) > 0
              );
              if (pullable.length === 0) return null;
              return (
                <button
                  type="button"
                  data-testid="catalog-pull-filtered-btn"
                  onClick={() => {
                    const skipped = filteredComics.length - pullable.length;
                    const msg =
                      skipped > 0
                        ? `Pull ${pullable.length} comic${pullable.length === 1 ? '' : 's'} from physical boxes into Box #0 staging? (${skipped} already in Box #0 or Wishlist will be skipped.)`
                        : `Pull ${pullable.length} comic${pullable.length === 1 ? '' : 's'} from physical boxes into Box #0 staging?`;
                    if (window.confirm(msg)) {
                      onPullComics(pullable.map((c) => c.id));
                    }
                  }}
                  title="Pull all currently filtered owned comics in Box #1+ into Box #0 staging (keeping their origin as Proposed Box)"
                  className="flex items-center gap-1.5 text-xs font-bold px-2.5 py-1.5 rounded-lg bg-amber-50 dark:bg-amber-950/50 hover:bg-amber-100 dark:hover:bg-amber-900/60 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-700 transition-colors cursor-pointer"
                >
                  <ArrowUpFromLine className="w-3.5 h-3.5" />
                  <span>Pull Filtered ({pullable.length})</span>
                </button>
              );
            })()}

            {hasActiveFilters && (
              <button
                onClick={resetFilters}
                className="flex items-center gap-1 text-xs text-rose-600 dark:text-rose-400 hover:text-rose-700 dark:hover:text-rose-300 font-medium px-2.5 py-1.5 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 transition-colors cursor-pointer"
              >
                <X className="w-3 h-3" /> Reset Filters
              </button>
            )}

            {/* View Switcher (Grid | Table | Longbox Flip) */}
            <div className="flex items-center bg-slate-100 dark:bg-slate-800 p-1 rounded-lg border border-slate-200 dark:border-slate-700">
              <button
                onClick={() => setViewMode('grid')}
                className={`p-1.5 rounded-md text-xs font-medium transition-all cursor-pointer ${
                  viewMode === 'grid' ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs' : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                }`}
                title="Grid View"
                aria-label="Grid View"
              >
                <Grid3X3 className="w-4 h-4" />
              </button>
              <button
                onClick={() => setViewMode('table')}
                className={`p-1.5 rounded-md text-xs font-medium transition-all cursor-pointer ${
                  viewMode === 'table' ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs' : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                }`}
                title="Table List View"
                aria-label="Table List View"
              >
                <List className="w-4 h-4" />
              </button>
              <button
                data-testid="view-mode-flip"
                onClick={() => setViewMode('flip')}
                className={`p-1.5 rounded-md text-xs font-medium transition-all cursor-pointer ${
                  viewMode === 'flip' ? 'bg-indigo-600 text-white shadow-xs' : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                }`}
                title="Longbox Cover-Flow Flip View"
                aria-label="Longbox Flip View"
              >
                <GalleryHorizontalEnd className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>

        {/* Series Run Completion Filter Bar (Tracking towards 100%) */}
        <div className="pt-3 pb-2 flex items-center justify-between flex-wrap gap-2 border-b border-slate-100 dark:border-slate-800">
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="text-xs font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1 mr-1">
              <Target className="w-3.5 h-3.5 text-indigo-500" />
              <span>Series Completion:</span>
            </span>
            <button
              type="button"
              onClick={() => setSelectedRunProgress('all')}
              className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                selectedRunProgress === 'all'
                  ? 'bg-slate-900 dark:bg-indigo-600 text-white shadow-xs'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
              }`}
            >
              All Runs
            </button>
            <button
              type="button"
              onClick={() => setSelectedRunProgress('complete')}
              className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                selectedRunProgress === 'complete'
                  ? 'bg-amber-500 text-amber-950 shadow-xs ring-2 ring-amber-300'
                  : 'bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border border-amber-300/80 dark:border-amber-700/60 hover:bg-amber-100'
              }`}
            >
              <Trophy className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
              <span>100% Full Runs ({seriesRunCounts.complete})</span>
            </button>
            <button
              type="button"
              onClick={() => setSelectedRunProgress('near')}
              className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                selectedRunProgress === 'near'
                  ? 'bg-emerald-600 text-white shadow-xs ring-2 ring-emerald-300'
                  : 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 border border-emerald-300/80 dark:border-emerald-700/60 hover:bg-emerald-100'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              <span>Near 100% (≥75%) ({seriesRunCounts.near})</span>
            </button>
            <button
              type="button"
              onClick={() => setSelectedRunProgress('in_progress')}
              className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                selectedRunProgress === 'in_progress'
                  ? 'bg-indigo-600 text-white shadow-xs ring-2 ring-indigo-300'
                  : 'bg-indigo-50 dark:bg-indigo-950/40 text-indigo-800 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800 hover:bg-indigo-100'
              }`}
            >
              <span>In-Progress (&lt;75%) ({seriesRunCounts.inProgress})</span>
            </button>
            {comics.some((c) => matchesCoverImageStatus(c, 'none')) && (
              <button
                type="button"
                onClick={() => setCoverImageStatus(coverImageStatus === 'none' ? 'all' : 'none')}
                className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                  coverImageStatus === 'none'
                    ? 'bg-rose-600 text-white shadow-xs ring-2 ring-rose-300'
                    : 'bg-rose-50 dark:bg-rose-950/40 text-rose-800 dark:text-rose-300 border border-rose-300/80 dark:border-rose-700/60 hover:bg-rose-100'
                }`}
                title="Show comics missing cover images"
              >
                <ImageOff className="w-3.5 h-3.5" />
                <span>
                  No Image ({comics.filter((c) => matchesCoverImageStatus(c, 'none')).length})
                </span>
              </button>
            )}
            {comics.some((c) => hasRealCoverUrl(c.coverImageFull)) && (
              <button
                type="button"
                onClick={() => setCoverImageStatus(coverImageStatus === 'full' ? 'all' : 'full')}
                className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                  coverImageStatus === 'full'
                    ? 'bg-purple-600 text-white shadow-xs ring-2 ring-purple-300'
                    : 'bg-purple-50 dark:bg-purple-950/40 text-purple-800 dark:text-purple-300 border border-purple-300/80 dark:border-purple-700/60 hover:bg-purple-100'
                }`}
                title="Show comics with full wraparound / front+back cover art"
              >
                <Sparkles className="w-3.5 h-3.5 text-purple-600 dark:text-purple-400" />
                <span>Full Art ({comics.filter((c) => hasRealCoverUrl(c.coverImageFull)).length})</span>
              </button>
            )}
          </div>

          {selectedRunProgress !== 'all' && (
            <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              Showing comics in <strong className="text-slate-900 dark:text-slate-100">{selectedRunProgress === 'complete' ? '100% completed runs' : selectedRunProgress === 'near' ? 'runs ≥75%' : 'in-progress runs'}</strong>
            </span>
          )}
        </div>

        {/* Active Filter Chips Strip (visible even when filter drawer is collapsed) */}
        {activeFilterChips.length > 0 && (
          <div className="pt-2.5 flex items-center flex-wrap gap-1.5">
            <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 mr-0.5">Active:</span>
            {activeFilterChips.map((chip) => (
              <button
                key={chip.key}
                type="button"
                onClick={chip.onClear}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800 text-[11px] font-semibold text-indigo-800 dark:text-indigo-200 hover:bg-rose-50 hover:text-rose-700 hover:border-rose-300 dark:hover:bg-rose-950/50 dark:hover:text-rose-300 transition-colors cursor-pointer"
                title={`Remove ${chip.label} filter`}
              >
                <span>{chip.label}</span>
                <X className="w-3 h-3" />
              </button>
            ))}
          </div>
        )}

        {/* Collapsible Filter Controls Drawer */}
        {isFilterDrawerOpen && (
        <div
          data-testid="catalog-filter-drawer"
          className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 3xl:grid-cols-8 4xl:grid-cols-12 gap-3 pt-3 mt-2 border-t border-slate-100 dark:border-slate-800"
        >
          
          {/* Series Run */}
          <div>
            <label className="block text-[11px] font-semibold text-indigo-700 dark:text-indigo-400 mb-1">Series Run</label>
            <select
              value={selectedSeries}
              onChange={(e) => setSelectedSeries(e.target.value)}
              className="w-full bg-indigo-50/50 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-800 rounded-md px-2 py-1.5 text-xs text-indigo-950 dark:text-indigo-200 font-medium focus:outline-none focus:ring-1 focus:ring-indigo-400"
            >
              <option value="all">All Series ({seriesList.length})</option>
              {seriesList.map(s => {
                const stat = seriesStatsMap.get(s.toLowerCase());
                return (
                  <option key={s} value={s}>
                    {s} {stat?.totalIssues ? `[${stat.owned}/${stat.totalIssues} • ${stat.pct}%${stat.isComplete ? ' 🏆' : ''}]` : `(${stat?.owned || 0} owned)`}
                  </option>
                );
              })}
            </select>
          </div>

          {/* Genre */}
          <div>
            <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">Genre</label>
            <select
              value={selectedGenre}
              onChange={(e) => setSelectedGenre(e.target.value)}
              className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md px-2 py-1.5 text-xs text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-1 focus:ring-slate-300 dark:focus:ring-slate-600"
            >
              <option value="all">All Genres</option>
              {genres.map(g => (
                <option key={g} value={g}>{g}</option>
              ))}
            </select>
          </div>

          {/* Publisher */}
          <div>
            <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">Publisher</label>
            <select
              value={selectedPublisher}
              onChange={(e) => setSelectedPublisher(e.target.value)}
              className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md px-2 py-1.5 text-xs text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-1 focus:ring-slate-300 dark:focus:ring-slate-600"
            >
              <option value="all">All Publishers</option>
              {publishers.map(p => (
                <option key={p} value={p}>{p}</option>
              ))}
            </select>
          </div>

          {/* Release Date Range */}
          <div className="3xl:col-span-2">
            <label className="block text-[11px] font-semibold text-blue-700 dark:text-blue-400 mb-1">Release Date Range</label>
            <div className="flex items-center gap-2">
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="w-1/2 bg-blue-50/50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800 rounded-md px-2 py-1.5 text-xs text-blue-900 dark:text-blue-200 font-medium focus:outline-none focus:ring-1 focus:ring-blue-400"
                aria-label="Release start date"
              />
              <input
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="w-1/2 bg-blue-50/50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800 rounded-md px-2 py-1.5 text-xs text-blue-900 dark:text-blue-200 font-medium focus:outline-none focus:ring-1 focus:ring-blue-400"
                aria-label="Release end date"
              />
            </div>
          </div>

          {/* Crossover Event */}
          <div>
            <label className="block text-[11px] font-semibold text-purple-700 dark:text-purple-400 mb-1">Crossover Event</label>
            <select
              value={selectedEvent}
              onChange={(e) => setSelectedEvent(e.target.value)}
              className="w-full bg-purple-50/50 dark:bg-purple-950/40 border border-purple-200 dark:border-purple-800 rounded-md px-2.5 py-1.5 text-xs text-purple-900 dark:text-purple-200 font-medium focus:outline-none focus:ring-1 focus:ring-purple-400"
            >
              <option value="all">All Events ({events.length})</option>
              {events.map(ev => (
                <option key={ev} value={ev}>{ev}</option>
              ))}
            </select>
          </div>

          {/* Cover Image Status */}
          <div>
            <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">Cover Image Status</label>
            <select
              data-testid="catalog-cover-status-filter"
              value={coverImageStatus}
              onChange={(e) => setCoverImageStatus(e.target.value as CoverImageStatusFilter)}
              className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md px-2.5 py-1.5 text-xs text-slate-800 dark:text-slate-200 font-medium focus:outline-none focus:ring-1 focus:ring-indigo-400"
            >
              <option value="all">All Cover States</option>
              <option value="none">No Image ({comics.filter((c) => matchesCoverImageStatus(c, 'none')).length})</option>
              <option value="front">Front Cover ({comics.filter((c) => matchesCoverImageStatus(c, 'front')).length})</option>
              <option value="full">Full / Wraparound ({comics.filter((c) => matchesCoverImageStatus(c, 'full')).length})</option>
            </select>
          </div>

          {/* Writer/Artist */}
          <div>
            <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">Creator / Contributor</label>
            <select
              value={selectedAuthor}
              onChange={(e) => setSelectedAuthor(e.target.value)}
              className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md px-2.5 py-1.5 text-xs text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-1 focus:ring-slate-300 dark:focus:ring-slate-600"
            >
              <option value="all">All Creators ({authors.length})</option>
              {authors.map(a => (
                <option key={a} value={a}>{a}</option>
              ))}
            </select>
          </div>

          {/* Featured Character */}
          <div>
            <label className="block text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 mb-1">Featured Character</label>
            <select
              value={selectedCharacter}
              onChange={(e) => setSelectedCharacter(e.target.value)}
              className="w-full bg-emerald-50/50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 rounded-md px-2.5 py-1.5 text-xs text-emerald-950 dark:text-emerald-200 font-medium focus:outline-none focus:ring-1 focus:ring-emerald-400"
            >
              <option value="all">All Characters ({characters.length})</option>
              {characters.map(c => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
          </div>

          {/* Storage Box */}
          <div>
            <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">Storage Box</label>
            <select
              value={selectedBoxId}
              onChange={(e) => setSelectedBoxId(e.target.value)}
              className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md px-2.5 py-1.5 text-xs text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-1 focus:ring-slate-300 dark:focus:ring-slate-600"
            >
              <option value="all">All Boxes ({boxes.filter(b => b.id > 0).length + 1})</option>
              <option value="0">Box #0: Unallocated / Staging Queue</option>
              {sortBoxes(boxes).filter(b => b.id > 0).map(b => (
                <option key={b.id} value={b.id.toString()}>Box #{b.id}: {getBoxDisplayName(b)}</option>
              ))}
            </select>
          </div>

          {/* Reading Status */}
          <div>
            <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">Reading Status</label>
            <select
              value={selectedStatus}
              onChange={(e) => setSelectedStatus(e.target.value)}
              className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md px-2.5 py-1.5 text-xs text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-1 focus:ring-slate-300 dark:focus:ring-slate-600"
            >
              <option value="all">All Statuses</option>
              <option value="Read">Read</option>
              <option value="Reading">Currently Reading</option>
              <option value="Unread">Unread</option>
            </select>
          </div>

          {/* Media Format */}
          <div>
            <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">Format</label>
            <select
              value={selectedFormat}
              onChange={(e) => setSelectedFormat(e.target.value)}
              className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md px-2.5 py-1.5 text-xs text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-1 focus:ring-slate-300 dark:focus:ring-slate-600"
            >
              <option value="all">All Formats</option>
              {COMIC_FORMATS.map((fmt) => (
                <option key={fmt} value={fmt}>{fmt}</option>
              ))}
              <option value="Hardcover">Hardcover (Legacy)</option>
            </select>
          </div>

          {/* Wishlist Scope Filter */}
          <div>
            <label className="block text-[11px] font-semibold text-rose-700 dark:text-rose-400 mb-1">
              Wishlist Filter
            </label>
            <select
              value={selectedWishlistScope}
              onChange={(e) => setSelectedWishlistScope(e.target.value as 'exclude' | 'include' | 'only')}
              aria-label="Wishlist Filter"
              className="w-full bg-rose-50/50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 rounded-md px-2.5 py-1.5 text-xs text-rose-950 dark:text-rose-200 font-medium focus:outline-none focus:ring-1 focus:ring-rose-400"
            >
              <option value="exclude">Exclude Wishlist</option>
              <option value="include">Include Wishlist</option>
              <option value="only">Wishlist Only</option>
            </select>
          </div>

        </div>
        )}
      </div>

      {/* Interactive Multi-Sort Chain Toolbar */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl px-4 py-2.5 shadow-2xs flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex items-center gap-2 flex-wrap">
          {/* Sort Preset Selector & Direction Toggle */}
          <div className="flex items-center gap-1 shrink-0">
            <select
              value={activePresetId || 'custom'}
              onChange={(e) => {
                const val = e.target.value;
                if (val === 'custom') {
                  setIsSortModalOpen(true);
                } else {
                  const preset = SORT_PRESETS.find(p => p.id === val);
                  if (preset) {
                    updateMultiSortOptions({
                      criteria: preset.criteria.map(c => ({ ...c })),
                      separateAnnuals: preset.separateAnnuals,
                      emptyEventPlacement: preset.emptyEventPlacement || 'last',
                    });
                  }
                }
              }}
              aria-label="Sort Order Preset"
              className="bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-1 text-xs font-semibold text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-1 focus:ring-indigo-500 cursor-pointer"
            >
              {SORT_PRESETS.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label}
                </option>
              ))}
              {!activePresetId && (
                <option value="custom">
                  Custom ({multiSortOptions.criteria.length} Levels)...
                </option>
              )}
            </select>
            <button
              type="button"
              onClick={() => {
                const newCrit = [...multiSortOptions.criteria];
                if (newCrit.length > 0) {
                  newCrit[0] = {
                    ...newCrit[0],
                    direction: newCrit[0].direction === 'asc' ? 'desc' : 'asc',
                  };
                  updateMultiSortOptions({ ...multiSortOptions, criteria: newCrit });
                }
              }}
              className="p-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 cursor-pointer shrink-0"
              title={`Toggle direction of Level 1: ${getSortFieldLabel(multiSortOptions.criteria[0]?.field || 'publisher')}`}
              aria-label="Toggle primary sort direction"
            >
              <ArrowUpDown className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="h-4 w-px bg-slate-200 dark:bg-slate-700 mx-0.5 hidden sm:block shrink-0" />

          <span className="font-bold text-slate-600 dark:text-slate-400 flex items-center gap-1.5 shrink-0">
            <span>Sort Hierarchy:</span>
          </span>

          {/* Sort Chain Pills */}
          <div className="flex items-center gap-1.5 flex-wrap">
            {multiSortOptions.criteria.map((criterion, idx) => {
              const fieldLabel = getSortFieldLabel(criterion.field);
              const dirLabel = getSortDirectionLabel(criterion.field, criterion.direction);
              return (
                <div
                  key={criterion.id}
                  className="flex items-center gap-1 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg pl-2 pr-1.5 py-1 text-slate-800 dark:text-slate-200 group hover:border-indigo-400 dark:hover:border-indigo-600 transition-colors"
                >
                  <span className="text-[10px] font-semibold text-indigo-600 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-950/80 px-1 rounded">
                    L{idx + 1}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      const newCrit = [...multiSortOptions.criteria];
                      newCrit[idx] = {
                        ...newCrit[idx],
                        direction: newCrit[idx].direction === 'asc' ? 'desc' : 'asc',
                      };
                      updateMultiSortOptions({ ...multiSortOptions, criteria: newCrit });
                    }}
                    className="font-semibold hover:text-indigo-600 dark:hover:text-indigo-400 transition-colors cursor-pointer flex items-center gap-1"
                    title={`Click to flip direction (${dirLabel})`}
                  >
                    <span>{fieldLabel}</span>
                    <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400">
                      ({criterion.direction === 'asc' ? '↑' : '↓'} {dirLabel})
                    </span>
                  </button>
                  {multiSortOptions.criteria.length > 1 && (
                    <button
                      type="button"
                      onClick={() => {
                        const newCrit = multiSortOptions.criteria.filter((_, i) => i !== idx);
                        updateMultiSortOptions({ ...multiSortOptions, criteria: newCrit });
                      }}
                      className="text-slate-400 hover:text-rose-500 ml-0.5 p-0.5 rounded transition-colors cursor-pointer"
                      title="Remove this sort level"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>

          {/* Annuals Separation Badge Button */}
          <button
            type="button"
            onClick={() => updateMultiSortOptions({
              ...multiSortOptions,
              separateAnnuals: !multiSortOptions.separateAnnuals,
            })}
            className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-colors cursor-pointer flex items-center gap-1.5 ${
              multiSortOptions.separateAnnuals
                ? 'bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 border-amber-300 dark:border-amber-700/80'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 border-slate-200 dark:border-slate-700 line-through'
            }`}
            title="Toggle keeping Annuals grouped together separate from regular numbered titles"
          >
            <span>Annuals: {multiSortOptions.separateAnnuals ? 'Separate ✓' : 'Interleaved'}</span>
          </button>

          {/* Single-Title Events Inline Badge Button */}
          <button
            type="button"
            onClick={() => updateMultiSortOptions({
              ...multiSortOptions,
              keepSingleTitleEventsInline: !(multiSortOptions.keepSingleTitleEventsInline ?? true),
            })}
            className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-colors cursor-pointer flex items-center gap-1.5 ${
              (multiSortOptions.keepSingleTitleEventsInline ?? true)
                ? 'bg-purple-50 dark:bg-purple-950/50 text-purple-800 dark:text-purple-300 border-purple-300 dark:border-purple-700/80'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 border-slate-200 dark:border-slate-700'
            }`}
            title="Keep single-series story arcs inline in their title run instead of pulling them to the Events section"
          >
            <span>
              Single-Title Events: {(multiSortOptions.keepSingleTitleEventsInline ?? true) ? 'Inline ✓' : 'With Events'}
            </span>
          </button>
        </div>

        <div className="flex items-center gap-2">
          {activePreset ? (
            <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 hidden sm:inline">
              Preset: <strong className="text-slate-800 dark:text-slate-200">{activePreset.shortLabel}</strong>
            </span>
          ) : (
            <span className="text-[11px] font-medium text-indigo-600 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-950/60 px-2 py-0.5 rounded border border-indigo-200 dark:border-indigo-800 hidden sm:inline">
              Custom Multi-Sort
            </span>
          )}

          <button
            type="button"
            onClick={() => setIsSortModalOpen(true)}
            title="Configure Multi-Sort Rules"
            aria-label="Customize Multi-Sort / Configure Multi-Sort Rules"
            className="flex items-center gap-1.5 px-2.5 py-1 bg-indigo-50 dark:bg-indigo-950/60 hover:bg-indigo-100 dark:hover:bg-indigo-900/60 text-indigo-600 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800 rounded-lg text-xs font-bold transition-colors cursor-pointer"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span>Customize Multi-Sort...</span>
          </button>
        </div>
      </div>

      {/* Publisher Spotlight Banner when filtering by a specific publisher */}
      {!isLoading && selectedPublisher !== 'all' && selectedPublisherStats && (
        <div
          data-testid="catalog-publisher-banner"
          className="relative overflow-hidden rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm p-4 sm:p-5"
          style={{
            borderLeftWidth: '4px',
            borderLeftColor: matchedPublisherProfile?.accentColor || '#6366F1',
          }}
        >
          {bannerLogoSrc && (
            <img
              src={bannerLogoSrc}
              alt=""
              aria-hidden="true"
              onError={(e) => {
                if (!bannerLogoTriedFallback && localPublisherLogoFallback && bannerLogoSrc !== localPublisherLogoFallback) {
                  setBannerLogoTriedFallback(true);
                  setBannerLogoSrc(localPublisherLogoFallback);
                } else {
                  e.currentTarget.style.display = 'none';
                }
              }}
              className="pointer-events-none select-none absolute -right-4 top-1/2 -translate-y-1/2 w-56 sm:w-72 max-h-40 object-contain opacity-[0.06] dark:opacity-[0.08]"
            />
          )}
          <div className="relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-3.5 min-w-0">
              {bannerLogoSrc ? (
                <div className="w-24 h-14 sm:w-28 sm:h-16 bg-white/95 rounded-xl p-2 shadow-sm ring-1 ring-slate-200/80 dark:ring-white/15 flex items-center justify-center shrink-0">
                  <img
                    src={bannerLogoSrc}
                    alt={`${matchedPublisherProfile?.name || selectedPublisher} logo`}
                    loading="lazy"
                    decoding="async"
                    onError={() => {
                      if (!bannerLogoTriedFallback && localPublisherLogoFallback && bannerLogoSrc !== localPublisherLogoFallback) {
                        setBannerLogoTriedFallback(true);
                        setBannerLogoSrc(localPublisherLogoFallback);
                      } else {
                        setBannerLogoSrc(null);
                      }
                    }}
                    className="max-w-full max-h-full object-contain"
                  />
                </div>
              ) : (
                <div
                  className="w-16 h-14 rounded-xl text-white font-black text-lg flex items-center justify-center shrink-0 shadow-sm"
                  style={{ backgroundColor: matchedPublisherProfile?.accentColor || '#6366F1' }}
                >
                  {(selectedPublisher || '?').slice(0, 2).toUpperCase()}
                </div>
              )}
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-base sm:text-lg font-black text-slate-900 dark:text-white truncate">
                    {matchedPublisherProfile?.name || selectedPublisher}
                  </h3>
                  {matchedPublisherProfile?.foundedYear && (
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                      Est. {matchedPublisherProfile.foundedYear}
                    </span>
                  )}
                  <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                    {selectedPublisherStats.owned} Owned • {selectedPublisherStats.readPct}% Read • {selectedPublisherStats.seriesCount} Series
                  </span>
                </div>
                {matchedPublisherProfile?.blurb ? (
                  <p className="text-xs text-slate-600 dark:text-slate-300 line-clamp-2 max-w-3xl">
                    {matchedPublisherProfile.blurb}
                  </p>
                ) : (
                  <p className="text-xs italic text-slate-400 dark:text-slate-500">
                    No publisher blurb authored yet. Maintain logos &amp; blurbs in the Admin Portal.
                  </p>
                )}
              </div>
            </div>

            {onViewPublisherShowcase && (
              <button
                type="button"
                data-testid="catalog-publisher-showcase-btn"
                onClick={() => onViewPublisherShowcase(selectedPublisher)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold text-white shadow-xs transition-all hover:opacity-95 active:scale-95 cursor-pointer shrink-0 self-start sm:self-center"
                style={{ backgroundColor: matchedPublisherProfile?.accentColor || '#6366F1' }}
              >
                <span>Publisher Showcase</span>
                <span aria-hidden="true">→</span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* Crossover Event Banner when an event is selected */}
      {selectedEvent !== 'all' && (() => {
        const matchedEvent = findEventProfile(selectedEvent, eventProfiles);
        const accent = matchedEvent?.accentColor || '#9333EA';
        const hasCanonicalOrder = Boolean(matchedEvent && Array.isArray(matchedEvent.issueOrder) && matchedEvent.issueOrder.length > 0);
        const eventComics = comics.filter((c) => c.event === selectedEvent);
        const ownedEventCount = eventComics.filter((c) => c.readingStatus !== 'Wishlist').length;
        const wishlistEventCount = eventComics.length - ownedEventCount;
        const totalEventCount = Math.max(
          eventComics.length,
          hasCanonicalOrder ? matchedEvent!.issueOrder.length : 0
        );
        const eventPct = totalEventCount > 0 ? Math.min(100, Math.round((ownedEventCount / totalEventCount) * 100)) : 0;
        const remainingEventCount = Math.max(0, totalEventCount - ownedEventCount);
        const isEventComplete = totalEventCount > 0 && ownedEventCount >= totalEventCount;
        const yearSpan =
          matchedEvent?.startYear && matchedEvent?.endYear && matchedEvent.startYear !== matchedEvent.endYear
            ? `${matchedEvent.startYear}–${matchedEvent.endYear}`
            : matchedEvent?.startYear
            ? `${matchedEvent.startYear}`
            : null;

        return (
          <div
            data-testid="catalog-event-banner"
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4"
            style={{ borderLeft: `5px solid ${accent}` }}
          >
            <div className="space-y-1.5 min-w-0 flex-1">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-[11px] font-extrabold uppercase tracking-wider px-2 py-0.5 rounded bg-purple-50 dark:bg-purple-950/60 text-purple-700 dark:text-purple-300 border border-purple-200 dark:border-purple-800">
                  Crossover Event
                </span>
                {isEventComplete ? (
                  <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-amber-100 dark:bg-amber-950/80 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-700 shadow-xs">
                    <Trophy className="w-3 h-3 text-amber-500" />
                    Event Complete (100%)
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800">
                    Incomplete ({eventPct}%)
                  </span>
                )}
                {yearSpan && (
                  <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                    {yearSpan}
                  </span>
                )}
                {matchedEvent?.publisher && (
                  <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                    • {matchedEvent.publisher}
                  </span>
                )}
                <span className={`text-[11px] font-bold px-2 py-0.5 rounded-full border ${
                  hasCanonicalOrder
                    ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border-emerald-300 dark:border-emerald-700'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                }`}>
                  {hasCanonicalOrder
                    ? `Canonical Order (${matchedEvent!.issueOrder.length} issues)`
                    : 'Sorted by Release Date'}
                </span>
              </div>

              <h3 className="text-xl font-black text-slate-900 dark:text-white truncate">
                {matchedEvent?.name || selectedEvent}
              </h3>

              <p className="text-xs text-slate-600 dark:text-slate-300">
                You own <strong className="text-purple-700 dark:text-purple-400">{ownedEventCount}</strong> of{' '}
                <strong>{totalEventCount}</strong> {totalEventCount === 1 ? 'issue' : 'issues'} (<strong>{eventPct}%</strong>)
                {wishlistEventCount > 0 && <> • <strong>{wishlistEventCount}</strong> on wishlist</>}
                {remainingEventCount > 0 ? (
                  <> • <span className="font-semibold text-amber-600 dark:text-amber-400">{remainingEventCount} {remainingEventCount === 1 ? 'issue' : 'issues'} needed</span></>
                ) : (
                  <> • <span className="text-emerald-600 dark:text-emerald-400 font-semibold">Event complete!</span></>
                )}
              </p>

              {matchedEvent?.blurb ? (
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed max-w-3xl">
                  {matchedEvent.blurb}
                </p>
              ) : (
                <p className="text-xs text-slate-400 dark:text-slate-500 italic">
                  {isAdmin
                    ? 'No event blurb or canonical reading order set yet. Click "Edit Event & Reading Order" to curate it for all users.'
                    : 'Default reading order sorted chronologically by release date.'}
                </p>
              )}
            </div>

            <div className="flex flex-col items-stretch sm:items-end gap-2.5 shrink-0 md:w-64">
              <div className="w-full bg-slate-50 dark:bg-slate-800/60 p-3 rounded-xl border border-slate-200 dark:border-slate-700/60 space-y-1.5">
                <div className="flex justify-between text-[11px] font-bold text-slate-700 dark:text-slate-300">
                  <span>Event Progress</span>
                  <span className={isEventComplete ? 'text-amber-600 dark:text-amber-400 font-black' : 'text-purple-600 dark:text-purple-400 font-black'}>
                    {ownedEventCount} / {totalEventCount}
                  </span>
                </div>
                <div className="w-full bg-slate-200 dark:bg-slate-700 rounded-full h-2.5 overflow-hidden">
                  <div
                    className={`h-2.5 rounded-full transition-all duration-500 ${
                      isEventComplete
                        ? 'bg-gradient-to-r from-amber-400 to-amber-500'
                        : 'bg-gradient-to-r from-purple-500 to-indigo-500'
                    }`}
                    style={{ width: `${eventPct}%` }}
                  />
                </div>
              </div>

              {isAdmin && (
                <button
                  type="button"
                  data-testid="edit-event-order-btn"
                  onClick={() => setIsEventEditorOpen(true)}
                  className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-extrabold text-white shadow-sm hover:opacity-95 active:scale-95 transition-all cursor-pointer"
                  style={{ backgroundColor: accent }}
                >
                  <Edit3 className="w-3.5 h-3.5" />
                  <span>Edit Event & Reading Order</span>
                </button>
              )}
            </div>
          </div>
        );
      })()}

      {/* Series Run Tracker Banner when a series is selected */}
      {selectedSeries !== 'all' && (() => {
        const sKey = selectedSeries.toLowerCase().trim();
        const stat = seriesStatsMap.get(sKey);
        const totalInfo = seriesTotalsMap.get(sKey);
        const publishedCount = stat?.totalIssues || totalInfo?.issueCount;
        const ownedCount = stat?.owned ?? comics.filter(c => (c.seriesName || c.title || '').trim().toLowerCase() === sKey && c.readingStatus !== 'Wishlist').length;
        const wishlistCount = stat?.wishlist ?? comics.filter(c => (c.seriesName || c.title || '').trim().toLowerCase() === sKey && c.readingStatus === 'Wishlist').length;
        const pct = publishedCount ? Math.min(100, Math.round((ownedCount / publishedCount) * 100)) : null;
        const remaining = publishedCount ? Math.max(0, publishedCount - ownedCount) : null;
        const isComplete = publishedCount ? ownedCount >= publishedCount : false;

        const ownedNums: number[] = stat?.ownedIssueNumbers || [];
        const wishlistNums: number[] = stat?.wishlistIssueNumbers || [];
        const missingNums: number[] = stat?.missingIssueNumbers || [];
        const ownedAnnualNums: number[] = stat?.ownedAnnualNumbers || [];
        const wishlistAnnualNums: number[] = stat?.wishlistAnnualNumbers || [];
        const missingAnnualNums: number[] = stat?.missingAnnualNumbers || [];
        const annualCount: number = stat?.annualCount || 0;
        const publishedAnnualCount: number =
          stat?.knownAnnualIssues !== undefined ? stat.knownAnnualIssues : annualCount;
        const sequentialAnnualTotal: number = stat?.sequentialAnnualTotal || 0;
        const ownedAnnualCount: number = stat?.ownedAnnualCount || 0;
        const wishlistAnnualCount: number = stat?.wishlistAnnualCount || 0;
        const specialIssueCount: number = stat?.specialIssueCount || 0;
        const ownedSpecialIssueCount: number = stat?.ownedSpecialIssueCount || 0;
        const regularTotal: number =
          stat?.regularTotalIssues ||
          (publishedCount ? Math.max(0, publishedCount - publishedAnnualCount - specialIssueCount) : 0);
        const wishlistSet = new Set(wishlistNums);
        const unWishlistedMissingNums = missingNums.filter((n) => !wishlistSet.has(n));
        const wishlistAnnualSet = new Set(wishlistAnnualNums);
        const unWishlistedMissingAnnualNums = missingAnnualNums.filter((n) => !wishlistAnnualSet.has(n));

        return (
          <div className="bg-white dark:bg-slate-900 border-2 border-indigo-500/30 dark:border-indigo-500/40 rounded-2xl p-5 shadow-sm space-y-4">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div>
                <div className="flex items-center gap-2 mb-1">
                  <span className="text-[11px] font-extrabold uppercase tracking-wider text-indigo-600 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-950/60 px-2 py-0.5 rounded border border-indigo-200 dark:border-indigo-800">
                    Series Run Tracker
                  </span>
                  {isComplete ? (
                    <span className="bg-amber-100 dark:bg-amber-950/80 text-amber-800 dark:text-amber-300 text-xs font-bold px-2.5 py-0.5 rounded-full border border-amber-300 dark:border-amber-700 flex items-center gap-1 shadow-xs">
                      <Trophy className="w-3.5 h-3.5 text-amber-500" /> Full Run Complete (100%)!
                    </span>
                  ) : pct !== null && pct >= 75 ? (
                    <span className="bg-emerald-100 dark:bg-emerald-950/80 text-emerald-800 dark:text-emerald-300 text-xs font-bold px-2.5 py-0.5 rounded-full border border-emerald-300 dark:border-emerald-700 flex items-center gap-1 shadow-xs">
                      <Sparkles className="w-3.5 h-3.5 text-emerald-500" /> Near Complete ({pct}%)
                    </span>
                  ) : null}
                  {(totalInfo?.publisher || stat?.publisher) && (
                    <span className="text-xs text-slate-500 dark:text-slate-400">
                      • {totalInfo?.publisher || stat?.publisher}
                    </span>
                  )}
                </div>

                <h3 className="text-xl font-black text-slate-900 dark:text-white">
                  {selectedSeries}
                  {(totalInfo?.volume || stat?.volume) && (
                    <span className="text-sm font-normal text-slate-500 dark:text-slate-400 ml-2">
                      ({totalInfo?.volume || stat?.volume})
                    </span>
                  )}
                </h3>

                <p className="text-xs text-slate-600 dark:text-slate-300 mt-1">
                  {publishedCount ? (
                    <>
                      You own <strong className="text-indigo-600 dark:text-indigo-400">{ownedCount}</strong> of{' '}
                      <strong>{publishedCount}</strong> published issues (<strong>{pct}%</strong>)
                      {wishlistCount > 0 && <> • <strong>{wishlistCount}</strong> on wishlist</>}
                      {remaining !== null && remaining > 0 ? (
                        <> • <span className="font-semibold text-amber-600 dark:text-amber-400">{remaining} {remaining === 1 ? 'issue' : 'issues'} needed</span> to complete full run</>
                      ) : (
                        <> • <span className="text-emerald-600 dark:text-emerald-400 font-semibold">Congratulations, run is 100% complete!</span></>
                      )}
                    </>
                  ) : (
                    <>Showing all {comics.filter(c => (c.seriesName || c.title || '').trim().toLowerCase() === sKey).length} comics in this series</>
                  )}
                </p>

                {!publishedCount && onOpenGenerateWishlist && (
                  <div className="pt-2">
                    <button
                      type="button"
                      onClick={() => onOpenGenerateWishlist(selectedSeries)}
                      className="text-xs font-bold px-3 py-1.5 rounded-lg bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800 hover:bg-rose-100 dark:hover:bg-rose-900/50 flex items-center gap-1.5 transition-colors cursor-pointer w-fit"
                      title="Set total issues and generate wishlist items for this series"
                    >
                      <Bookmark className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400" />
                      <span>Add Missing to Wishlist</span>
                    </button>
                  </div>
                )}
              </div>

              {publishedCount ? (
                <div className="w-full md:w-80 shrink-0 bg-slate-50 dark:bg-slate-800/60 p-3.5 rounded-xl border border-slate-200 dark:border-slate-700/60 space-y-1.5">
                  <div className="flex justify-between text-xs font-bold text-slate-700 dark:text-slate-300">
                    <span className="flex items-center gap-1.5">
                      <Target className="w-3.5 h-3.5 text-indigo-500" />
                      Run Progress towards 100%
                    </span>
                    <span className={isComplete ? 'text-amber-600 dark:text-amber-400 font-black' : 'text-indigo-600 dark:text-indigo-400 font-black'}>
                      {pct}%
                    </span>
                  </div>
                  <div className="w-full bg-slate-200 dark:bg-slate-700 rounded-full h-3 overflow-hidden">
                    <div
                      className={`h-3 rounded-full transition-all duration-500 ${
                        isComplete 
                          ? 'bg-gradient-to-r from-amber-400 to-amber-500' 
                          : pct !== null && pct >= 75
                          ? 'bg-gradient-to-r from-emerald-500 to-teal-500'
                          : 'bg-gradient-to-r from-indigo-500 to-indigo-600'
                      }`}
                      style={{ width: `${Math.min(100, pct ?? 0)}%` }}
                    />
                  </div>
                  <div className="flex justify-between text-[11px] text-slate-500 dark:text-slate-400">
                    <span>{ownedCount} Owned</span>
                    <span>{remaining && remaining > 0 ? `${remaining} Missing` : 'All Collected!'}</span>
                    <span>{publishedCount} Total</span>
                  </div>
                </div>
              ) : null}
            </div>

            {/* Interactive Issue Checklist & Missing Issues Matrix */}
            {publishedCount && publishedCount > 0 && (
              <div className="pt-3 border-t border-slate-100 dark:border-slate-800">
                <div className="flex items-center justify-between mb-2">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                      <Layers className="w-3.5 h-3.5 text-indigo-500" />
                      Issue Run Matrix & Path to 100%
                    </span>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400">
                      ({ownedNums.length} owned, {missingNums.length} missing{wishlistNums.length > 0 ? `, ${wishlistNums.length} wishlist` : ''}{publishedAnnualCount > 0 ? `, +${publishedAnnualCount} annual${publishedAnnualCount === 1 ? '' : 's'}` : ''}{specialIssueCount > 0 ? `, +${specialIssueCount} special${specialIssueCount === 1 ? '' : 's'}` : ''})
                    </span>
                  </div>

                  <div className="flex items-center gap-2">
                    {(missingNums.length > 0 || missingAnnualNums.length > 0) && (
                      <button
                        type="button"
                        onClick={() => {
                          const parts: string[] = [];
                          if (missingNums.length > 0) parts.push(`#${missingNums.join(', #')}`);
                          if (missingAnnualNums.length > 0) parts.push(missingAnnualNums.map((n) => `Annual #${n}`).join(', '));
                          const totalMissing = missingNums.length + missingAnnualNums.length;
                          const text = `${selectedSeries} - Missing Issues to complete run (${totalMissing}): ${parts.join(', ')}`;
                          navigator.clipboard.writeText(text);
                          setCopiedMissing(true);
                          setTimeout(() => setCopiedMissing(false), 2000);
                        }}
                        className="text-[11px] font-bold px-2 py-1 rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700 flex items-center gap-1 transition-colors cursor-pointer"
                        title="Copy list of missing issues to clipboard"
                      >
                        {copiedMissing ? (
                          <>
                            <Check className="w-3 h-3 text-emerald-600" />
                            <span className="text-emerald-700 dark:text-emerald-400">Copied!</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3 h-3" />
                            <span>Copy Missing Issues</span>
                          </>
                        )}
                      </button>
                    )}

                    {onOpenGenerateWishlist && (unWishlistedMissingNums.length > 0 || unWishlistedMissingAnnualNums.length > 0) && (
                      <button
                        type="button"
                        onClick={() => onOpenGenerateWishlist(selectedSeries)}
                        className="text-[11px] font-bold px-2 py-1 rounded bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800 hover:bg-rose-100 dark:hover:bg-rose-900/50 flex items-center gap-1 transition-colors cursor-pointer"
                        title="Automatically generate wishlist entries for missing issues in this series"
                      >
                        <Bookmark className="w-3 h-3 text-rose-600 dark:text-rose-400" />
                        <span>Add Missing to Wishlist</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => setShowRunMatrix(!showRunMatrix)}
                      className="text-[11px] font-bold px-2 py-1 rounded text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 flex items-center gap-1 cursor-pointer"
                    >
                      {showRunMatrix ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                      <span>{showRunMatrix ? 'Hide Run Matrix' : 'Show Run Matrix'}</span>
                    </button>
                  </div>
                </div>

                {showRunMatrix && (
                  <div className="mt-2">
                    {regularTotal <= 60 ? (
                      <div className="flex flex-wrap gap-1.5 p-3 bg-slate-50 dark:bg-slate-800/50 rounded-xl border border-slate-200 dark:border-slate-700/60 max-h-48 overflow-y-auto">
                        {Array.from({ length: regularTotal }, (_, idx) => idx + 1).map((num) => {
                          const isOwned = ownedNums.includes(num);
                          const isWishlist = wishlistNums.includes(num);
                          if (!isOwned && !isWishlist && onAddComic) {
                            return (
                              <button
                                key={num}
                                type="button"
                                onClick={() => setMissingIssueToAdd({ issueNumber: num, isAnnual: false })}
                                className="text-[11px] font-bold px-2 py-1 rounded-md border flex items-center gap-1 transition-all bg-white dark:bg-slate-800 text-slate-500 dark:text-slate-400 border-dashed border-slate-300 dark:border-slate-700 hover:border-rose-400 hover:bg-rose-50 hover:text-rose-700 dark:hover:border-rose-600 dark:hover:bg-rose-950/50 dark:hover:text-rose-300 cursor-pointer"
                                title={`Issue #${num}: Missing — click to add to Wishlist`}
                                aria-label={`Add issue #${num} to Wishlist`}
                              >
                                <span>#{num}</span>
                                <span className="text-[9px] opacity-75 font-normal">Need</span>
                              </button>
                            );
                          }
                          return (
                            <div
                              key={num}
                              className={`text-[11px] font-bold px-2 py-1 rounded-md border flex items-center gap-1 transition-all ${
                                isOwned
                                  ? 'bg-indigo-600 dark:bg-indigo-500 text-white border-indigo-700 shadow-xs'
                                  : isWishlist
                                  ? 'bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border-rose-300 dark:border-rose-800'
                                  : 'bg-white dark:bg-slate-800 text-slate-400 dark:text-slate-500 border-dashed border-slate-300 dark:border-slate-700'
                              }`}
                              title={isOwned ? `Issue #${num}: Owned` : isWishlist ? `Issue #${num}: On Wishlist` : `Issue #${num}: Missing from collection`}
                            >
                              {isOwned && <CheckCircle2 className="w-2.5 h-2.5" />}
                              <span>#{num}</span>
                              {!isOwned && !isWishlist && <span className="text-[9px] opacity-75 font-normal">Need</span>}
                            </div>
                          );
                        })}
                      </div>
                    ) : (
                      <div className="p-3 bg-slate-50 dark:bg-slate-800/50 rounded-xl border border-slate-200 dark:border-slate-700/60 space-y-2 text-xs">
                        <div className="flex items-center justify-between text-slate-600 dark:text-slate-300">
                          <span>
                            <strong>{ownedNums.length}</strong> of <strong>{regularTotal}</strong> regular issues owned
                            {publishedAnnualCount > 0 && (
                              <>
                                {' '}+ <strong>{ownedAnnualCount}</strong>/{publishedAnnualCount} annual{publishedAnnualCount === 1 ? '' : 's'}
                                {wishlistAnnualCount > 0 ? ` (${wishlistAnnualCount} wishlisted)` : ''}
                              </>
                            )}
                            {specialIssueCount > 0 && (
                              <>
                                {' '}+ <strong>{ownedSpecialIssueCount}</strong>/{specialIssueCount} special{specialIssueCount === 1 ? '' : 's'}
                              </>
                            )}
                            .
                          </span>
                          {missingNums.length > 0 ? (
                            <span className="text-amber-800 dark:text-amber-400 font-bold">
                              {missingNums.length} {missingNums.length === 1 ? 'issue' : 'issues'} remaining for 100% completion
                            </span>
                          ) : (
                            <span className="text-emerald-700 dark:text-emerald-400 font-bold">
                              Full run collected! 🏆
                            </span>
                          )}
                        </div>

                        {missingNums.length > 0 && unWishlistedMissingNums.length > 0 ? (
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 space-y-1.5">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="font-semibold text-slate-700 dark:text-slate-300">Missing issues preview:</span>
                              {onAddComic && (
                                <span className="text-[10px] text-slate-400 dark:text-slate-500">
                                  (click any issue to add to Wishlist)
                                </span>
                              )}
                            </div>
                            {onAddComic ? (
                              <div className="flex flex-wrap items-center gap-1.5">
                                {unWishlistedMissingNums.slice(0, 30).map((n) => (
                                  <button
                                    key={n}
                                    type="button"
                                    onClick={() => setMissingIssueToAdd({ issueNumber: n, isAnnual: false })}
                                    className="text-[11px] font-bold px-2 py-0.5 rounded-md border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:border-rose-400 hover:bg-rose-50 hover:text-rose-700 dark:hover:border-rose-600 dark:hover:bg-rose-950/50 dark:hover:text-rose-300 transition-colors cursor-pointer"
                                    title={`Issue #${n}: Missing — click to add to Wishlist`}
                                    aria-label={`Add issue #${n} to Wishlist`}
                                  >
                                    #{n}
                                  </button>
                                ))}
                                {unWishlistedMissingNums.length > 30 && (
                                  <span className="text-[11px] text-slate-400 dark:text-slate-500 self-center">
                                    ...and {unWishlistedMissingNums.length - 30} more
                                  </span>
                                )}
                              </div>
                            ) : (
                              <span>
                                {unWishlistedMissingNums.slice(0, 30).map(n => `#${n}`).join(', ')}
                                {unWishlistedMissingNums.length > 30 && ` ...and ${unWishlistedMissingNums.length - 30} more`}
                              </span>
                            )}
                          </div>
                        ) : missingNums.length > 0 ? (
                          <div className="text-[11px] font-semibold text-rose-700 dark:text-rose-300">
                            All {missingNums.length} missing regular {missingNums.length === 1 ? 'issue is' : 'issues are'} already on your wishlist.
                          </div>
                        ) : null}

                        {sequentialAnnualTotal > 0 && unWishlistedMissingAnnualNums.length > 0 && (
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 space-y-1.5 pt-2 border-t border-slate-200/70 dark:border-slate-700/70">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="font-semibold text-violet-700 dark:text-violet-300">Missing annuals:</span>
                              {onAddComic && (
                                <span className="text-[10px] text-slate-400 dark:text-slate-500">
                                  (click any annual to add to Wishlist)
                                </span>
                              )}
                            </div>
                            <div className="flex flex-wrap items-center gap-1.5">
                              {unWishlistedMissingAnnualNums.map((annNum) =>
                                onAddComic ? (
                                  <button
                                    key={`missing-ann-${annNum}`}
                                    type="button"
                                    onClick={() => setMissingIssueToAdd({ issueNumber: annNum, isAnnual: true })}
                                    className="text-[11px] font-bold px-2 py-0.5 rounded-md border border-dashed border-violet-300 dark:border-violet-700 bg-white dark:bg-slate-800 text-violet-700 dark:text-violet-300 hover:border-rose-400 hover:bg-rose-50 hover:text-rose-700 dark:hover:border-rose-600 dark:hover:bg-rose-950/50 dark:hover:text-rose-300 transition-colors cursor-pointer"
                                    title={`Annual #${annNum}: Missing — click to add to Wishlist`}
                                    aria-label={`Add Annual #${annNum} to Wishlist`}
                                  >
                                    Annual #{annNum}
                                  </button>
                                ) : (
                                  <span key={`missing-ann-${annNum}`}>Annual #{annNum}</span>
                                )
                              )}
                            </div>
                          </div>
                        )}
                      </div>
                    )}

                    {/* Annuals Matrix Strip for compact runs (<= 60 regular issues) */}
                    {regularTotal <= 60 && sequentialAnnualTotal > 0 && (
                      <div className="mt-2 flex flex-wrap items-center gap-1.5 p-2.5 bg-violet-50/50 dark:bg-violet-950/20 rounded-xl border border-violet-200/70 dark:border-violet-900/50">
                        <span className="text-[11px] font-bold text-violet-700 dark:text-violet-300 mr-1">Annuals:</span>
                        {Array.from({ length: sequentialAnnualTotal }, (_, idx) => idx + 1).map((annNum) => {
                          const isOwnedAnn = ownedAnnualNums.includes(annNum);
                          const isWishlistAnn = wishlistAnnualNums.includes(annNum);
                          if (!isOwnedAnn && !isWishlistAnn && onAddComic) {
                            return (
                              <button
                                key={`ann-${annNum}`}
                                type="button"
                                onClick={() => setMissingIssueToAdd({ issueNumber: annNum, isAnnual: true })}
                                className="text-[11px] font-bold px-2 py-1 rounded-md border flex items-center gap-1 transition-all bg-white dark:bg-slate-800 text-violet-600 dark:text-violet-300 border-dashed border-violet-300 dark:border-violet-700 hover:border-rose-400 hover:bg-rose-50 hover:text-rose-700 dark:hover:border-rose-600 dark:hover:bg-rose-950/50 dark:hover:text-rose-300 cursor-pointer"
                                title={`Annual #${annNum}: Missing — click to add to Wishlist`}
                                aria-label={`Add Annual #${annNum} to Wishlist`}
                              >
                                <span>Annual #{annNum}</span>
                                <span className="text-[9px] opacity-75 font-normal">Need</span>
                              </button>
                            );
                          }
                          return (
                            <div
                              key={`ann-${annNum}`}
                              className={`text-[11px] font-bold px-2 py-1 rounded-md border flex items-center gap-1 transition-all ${
                                isOwnedAnn
                                  ? 'bg-violet-600 dark:bg-violet-500 text-white border-violet-700 shadow-xs'
                                  : isWishlistAnn
                                  ? 'bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border-rose-300 dark:border-rose-800'
                                  : 'bg-white dark:bg-slate-800 text-slate-400 dark:text-slate-500 border-dashed border-slate-300 dark:border-slate-700'
                              }`}
                              title={isOwnedAnn ? `Annual #${annNum}: Owned` : isWishlistAnn ? `Annual #${annNum}: On Wishlist` : `Annual #${annNum}: Missing`}
                            >
                              {isOwnedAnn && <CheckCircle2 className="w-2.5 h-2.5" />}
                              <span>Annual #{annNum}</span>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        );
      })()}

      {/* Catalog Display */}
      {isLoading || !isSettled ? (
        <CatalogSkeletonGrid viewMode={viewMode === 'table' ? 'table' : 'grid'} count={viewMode === 'table' ? 20 : CHUNK_SIZE_GRID} />
      ) : filteredComics.length === 0 ? (
        <div className="text-center py-16 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-8 shadow-sm">
          <BookOpen className="w-12 h-12 text-slate-300 dark:text-slate-600 mx-auto mb-3" />
          <h3 className="text-lg font-bold text-slate-800 dark:text-slate-100">No comics found</h3>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1 max-w-md mx-auto">
            Try resetting your search query or filter parameters above to view items in your catalog.
          </p>
          {hasActiveFilters && (
            <button
              onClick={resetFilters}
              className="mt-4 px-4 py-2 bg-slate-900 hover:bg-slate-800 dark:bg-indigo-600 dark:hover:bg-indigo-500 text-white rounded-lg text-xs font-semibold cursor-pointer"
            >
              Clear All Filters
            </button>
          )}
        </div>
      ) : viewMode === 'flip' ? (
        /* LONGBOX COVER-FLOW FLIP VIEW */
        <LongboxFlipView
          comics={filteredComics}
          boxes={boxes}
          onSelectComic={onSelectComic}
          onQuickStatusChange={onQuickStatusChange}
          onOpenFullArt={(comic) => setFullArtComic(comic)}
          uiStylePrefs={uiStylePrefs}
        />
      ) : viewMode === 'grid' ? (
        
        /* GRID VIEW */
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 2xl:grid-cols-[repeat(auto-fill,minmax(195px,1fr))] gap-4 4xl:gap-5">
          {visibleComics.map((comic) => {
            const box = boxes.find(b => b.id === comic.currentBoxId);
            const showHolofoil = isComicHolofoilEligible(comic, uiStylePrefs.holofoilMode);
            const slabGrade =
              uiStylePrefs.skin === 'slab'
                ? getSlabNumericGradeLabel(comic.condition, comic.tags, comic.notes)
                : null;

            return (
              <div
                key={comic.id}
                data-testid="comic-card"
                onClick={() => onSelectComic(comic)}
                onPointerMove={
                  uiStylePrefs.enable3DTilt
                    ? (e) => {
                        const el = e.currentTarget;
                        const rect = el.getBoundingClientRect();
                        const px = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
                        const py = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
                        el.setAttribute('data-tilting', 'true');
                        el.style.setProperty('--rx', `${((0.5 - py) * 14).toFixed(2)}deg`);
                        el.style.setProperty('--ry', `${((px - 0.5) * 14).toFixed(2)}deg`);
                        el.style.setProperty('--glare-x', `${Math.round(px * 100)}%`);
                        el.style.setProperty('--glare-y', `${Math.round(py * 100)}%`);
                      }
                    : undefined
                }
                onPointerLeave={
                  uiStylePrefs.enable3DTilt
                    ? (e) => {
                        const el = e.currentTarget;
                        el.removeAttribute('data-tilting');
                        el.style.removeProperty('--rx');
                        el.style.removeProperty('--ry');
                        el.style.removeProperty('--glare-x');
                        el.style.removeProperty('--glare-y');
                      }
                    : undefined
                }
                className="comic-tilt-wrapper comic-card-theme group bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden hover:border-slate-400 dark:hover:border-slate-700 hover:shadow-md transition-all duration-200 cursor-pointer flex flex-col justify-between"
              >
                {/* Graded Slab Museum Case Header */}
                {slabGrade && (
                  <div
                    data-testid="catalog-slab-header"
                    className="mb-1.5 px-2.5 py-1.5 rounded-lg bg-gradient-to-r from-slate-900 via-slate-800 to-slate-900 text-white border border-amber-400/60 shadow-xs flex items-center justify-between gap-1.5"
                  >
                    <div className="min-w-0">
                      <div className="text-[8px] uppercase tracking-widest text-amber-300 font-extrabold truncate">
                        {comic.publisher || 'Publisher'} • {comic.publicationYear || 'Year'}
                      </div>
                      <div className="text-[10px] font-black truncate">
                        #{comic.issueNumber || '1'} • {comic.condition || 'Near Mint'}
                      </div>
                    </div>
                    <div className="px-1.5 py-0.5 rounded bg-amber-400 text-slate-950 font-black text-[10px] shrink-0 shadow-xs">
                      {slabGrade.grade} {slabGrade.code}
                    </div>
                  </div>
                )}

                {/* Cover Image Container */}
                <div className="relative aspect-[2/3] bg-slate-100 dark:bg-slate-800 overflow-hidden border-b border-slate-100 dark:border-slate-800">
                  <img
                    src={getComicCoverUrl(comic.coverImage)}
                    alt={comic.title}
                    onError={handleImageError}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                    loading="lazy"
                  />

                  {/* Mylar Bag Glare & Chromium Holofoil Shimmer Overlays */}
                  {uiStylePrefs.enable3DTilt && <div className="comic-mylar-glare" />}
                  {showHolofoil && <div className="comic-holofoil-overlay" />}

                  {/* Equivalent Size Thickness Badge */}
                  <div className="comic-caption-badge absolute top-2 left-2 bg-white/90 dark:bg-slate-900/90 backdrop-blur-md border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 text-[10px] font-bold px-2 py-0.5 rounded-md shadow-xs flex items-center gap-1">
                    <Layers className="w-3 h-3 text-slate-600 dark:text-slate-400" />
                    <span>{(comic.sizeThickness ?? 1.0).toFixed(1)}x Size</span>
                  </div>

                  {/* Full Art Badge */}
                  {comic.coverImageFull && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setFullArtComic(comic);
                      }}
                      className="absolute top-8 left-2 bg-purple-600 hover:bg-purple-700 text-white text-[9px] font-extrabold px-1.5 py-0.5 rounded shadow-md flex items-center gap-1 transition-transform hover:scale-105 cursor-pointer z-10"
                      title="View Full Wraparound Cover Art"
                    >
                      <Sparkles className="w-2.5 h-2.5 text-amber-300" />
                      <span>Full Art</span>
                    </button>
                  )}

                  {/* Top-Right Badge: Wishlist or Box Location */}
                  <div className={`comic-caption-badge absolute top-2 right-2 text-[10px] font-bold px-2 py-0.5 rounded-md shadow-xs flex items-center gap-1 ${
                    comic.readingStatus === 'Wishlist'
                      ? 'bg-rose-900 text-white'
                      : comic.currentBoxId === 0
                        ? 'bg-amber-500 text-slate-950 font-extrabold'
                        : 'bg-slate-900 dark:bg-slate-800 dark:border dark:border-slate-700 text-white'
                  }`}>
                    {comic.readingStatus === 'Wishlist' ? (
                      <Bookmark className="w-3 h-3" />
                    ) : (
                      <Boxes className="w-3 h-3" />
                    )}
                    <span>
                      {comic.readingStatus === 'Wishlist'
                        ? 'Wishlist'
                        : comic.currentBoxId === 0
                          ? 'Box #0 (Unallocated)'
                          : `Box ${comic.currentBoxId}`}
                    </span>
                  </div>

                  {/* Status Indicator Bar */}
                  <div className="absolute bottom-2 left-2 right-2 flex justify-between items-center">
                    {comic.readingStatus !== 'Wishlist' && (
                      <span
                        role="button"
                        tabIndex={0}
                        data-testid="grid-quick-status-btn"
                        onClick={(e) => {
                          e.stopPropagation();
                          const nextStatus: Record<string, ComicBook['readingStatus']> = {
                            'Unread': 'Reading',
                            'Reading': 'Read',
                            'Read': 'Unread',
                          };
                          onQuickStatusChange(comic.id, nextStatus[comic.readingStatus] || 'Read');
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            e.stopPropagation();
                            const nextStatus: Record<string, ComicBook['readingStatus']> = {
                              'Unread': 'Reading',
                              'Reading': 'Read',
                              'Read': 'Unread',
                            };
                            onQuickStatusChange(comic.id, nextStatus[comic.readingStatus] || 'Read');
                          }
                        }}
                        title={`Click to cycle reading status (${comic.readingStatus})`}
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-md backdrop-blur-md border shadow-xs cursor-pointer transition-transform active:scale-95 ${
                          comic.readingStatus === 'Read'
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/80 dark:text-emerald-300 dark:border-emerald-800'
                            : comic.readingStatus === 'Reading'
                            ? 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/80 dark:text-amber-300 dark:border-amber-800'
                            : 'bg-white/90 text-slate-700 border-slate-200 dark:bg-slate-900/90 dark:text-slate-300 dark:border-slate-700'
                        }`}
                      >
                        {comic.readingStatus}
                      </span>
                    )}

                    {comic.userRating ? (
                      <span className="ml-auto flex items-center gap-0.5 bg-white/90 dark:bg-slate-900/90 text-amber-500 text-[10px] font-bold px-1.5 py-0.5 rounded-md border border-slate-200 dark:border-slate-700 shadow-xs">
                        <Star className="w-3 h-3 fill-amber-400 text-amber-400" />
                        {comic.userRating}
                      </span>
                    ) : null}
                  </div>
                </div>

                {/* Content */}
                <div className="p-3 flex-1 flex flex-col justify-between">
                  <div>
                    <div className="flex items-baseline justify-between gap-1">
                      <h3 className="font-bold text-slate-800 dark:text-slate-100 text-xs truncate group-hover:text-slate-900 dark:group-hover:text-white transition-colors">
                        {comic.title || comic.fullTitle || comic.seriesName || 'Untitled Comic'} {comic.volume ? <span className="font-normal text-slate-500 dark:text-slate-400 text-[10px]">({comic.volume})</span> : null}
                      </h3>
                      <span className="text-[11px] font-extrabold text-slate-900 dark:text-slate-100 shrink-0">
                        #{comic.issueNumber}
                      </span>
                    </div>

                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 font-medium truncate">
                      {comic.publisher} • {formatPublicationDate(comic.publicationYear, comic.publicationMonth)}
                    </p>

                    {/* Event & Copies Badges */}
                    <div className="flex flex-wrap items-center gap-1 mt-1.5">
                      {comic.event && (
                        <span className="inline-block bg-purple-50 dark:bg-purple-950/60 text-purple-700 dark:text-purple-300 border border-purple-200 dark:border-purple-800 text-[9px] font-bold px-1.5 py-0.2 rounded truncate max-w-[130px]">
                          ⚡ {comic.event}
                        </span>
                      )}
                      {comic.readingStatus !== 'Wishlist' && (comic.copiesOwned ?? 1) > 1 && (
                        <span className="inline-block bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800 text-[9px] font-bold px-1.5 py-0.2 rounded">
                          {comic.copiesOwned} Copies
                        </span>
                      )}
                    </div>

                    {/* Creator Contributions Badges */}
                    {comic.creatorContributions && comic.creatorContributions.length > 0 ? (
                      <div className="mt-1.5 flex flex-wrap gap-1">
                        {comic.creatorContributions.slice(0, 2).map((cc, i) => (
                          <span
                            key={i}
                            onClick={(e) => {
                              e.stopPropagation();
                              setSelectedAuthor(cc.creatorName);
                            }}
                            className="inline-block bg-slate-100 dark:bg-slate-800 hover:bg-indigo-100 dark:hover:bg-indigo-900/60 text-slate-700 dark:text-slate-300 hover:text-indigo-900 dark:hover:text-indigo-200 text-[9px] font-medium px-1.5 py-0.5 rounded border border-slate-200 dark:border-slate-700 truncate max-w-[130px] transition-colors"
                            title={`${cc.creatorName} (${cc.roleName})`}
                          >
                            ✍️ {cc.creatorName} ({cc.roleName})
                          </span>
                        ))}
                        {comic.creatorContributions.length > 2 && (
                          <span className="text-[9px] text-slate-400 dark:text-slate-500 font-semibold self-center">
                            +{comic.creatorContributions.length - 2}
                          </span>
                        )}
                      </div>
                    ) : (
                      <p className="text-[10px] text-slate-400 dark:text-slate-500 mt-1 truncate">
                        By: {comic.writer || comic.artist || 'Unknown'}
                      </p>
                    )}

                    {/* Character Appearances Badges */}
                    {comic.characterAppearances && comic.characterAppearances.length > 0 && (
                      <div className="mt-1 flex flex-wrap gap-1">
                        {comic.characterAppearances.slice(0, 2).map((ca, i) => (
                          <span
                            key={i}
                            onClick={(e) => {
                              e.stopPropagation();
                              setSelectedCharacter(ca.characterName);
                            }}
                            className={`inline-block text-[9px] font-medium px-1.5 py-0.5 rounded border truncate max-w-[130px] transition-colors ${
                              ca.appearanceType?.toLowerCase().includes('main')
                                ? 'bg-emerald-50 dark:bg-emerald-950/60 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                                : 'bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                            }`}
                            title={`${ca.characterName} (${ca.appearanceType})`}
                          >
                            🦸 {ca.characterName}
                          </span>
                        ))}
                      </div>
                    )}

                    {/* Series Run Indicator Pill & Mini Progress Bar */}
                    {(() => {
                      const sKey = (comic.seriesName || comic.title || '').trim().toLowerCase();
                      const stat = seriesStatsMap.get(sKey);
                      if (!stat || !stat.totalIssues) return null;
                      const { owned, totalIssues, pct, isComplete } = stat;

                      return (
                        <div className="mt-2 space-y-1">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setSelectedSeries(comic.seriesName || comic.title || 'all');
                            }}
                            className={`text-[9px] font-bold px-2 py-0.5 rounded border transition-colors cursor-pointer flex items-center gap-1 ${
                              isComplete
                                ? 'bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border-amber-300 dark:border-amber-700 hover:bg-amber-100'
                                : pct >= 75
                                ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border-emerald-300 dark:border-emerald-700 hover:bg-emerald-100'
                                : 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border-indigo-200 dark:border-indigo-800 hover:bg-indigo-100'
                            }`}
                            title={`Series Run: ${owned} of ${totalIssues} issues owned (${pct}%). Click to filter catalog to this series.`}
                          >
                            <span>{isComplete ? '🏆 100% Full Run' : `Run: ${owned}/${totalIssues} (${pct}%)`}</span>
                          </button>
                          
                          <div className="w-full bg-slate-100 dark:bg-slate-800 h-1.5 rounded-full overflow-hidden border border-slate-200/60 dark:border-slate-700/60">
                            <div
                              className={`h-full rounded-full transition-all duration-300 ${
                                isComplete
                                  ? 'bg-gradient-to-r from-amber-400 to-amber-500'
                                  : pct >= 75
                                  ? 'bg-gradient-to-r from-emerald-500 to-teal-500'
                                  : 'bg-indigo-500 dark:bg-indigo-400'
                              }`}
                              style={{ width: `${Math.min(100, pct)}%` }}
                            />
                          </div>
                        </div>
                      );
                    })()}
                  </div>

                  {/* Footer details */}
                  <div className="mt-3 pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-[10px] text-slate-500 dark:text-slate-400">
                    <span className="truncate max-w-[80px] bg-slate-50 dark:bg-slate-800 px-1.5 py-0.5 rounded border border-slate-100 dark:border-slate-700">
                      {comic.format}
                    </span>
                    {comic.estimatedValue && (
                      <span className="font-bold text-slate-900 dark:text-slate-100">
                        ${comic.estimatedValue.toFixed(2)}
                      </span>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      ) : (

        /* TABLE VIEW */
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden shadow-sm">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs text-slate-700 dark:text-slate-300">
              <thead className="bg-slate-50 dark:bg-slate-800/80 text-slate-500 dark:text-slate-400 text-[11px] uppercase tracking-wider font-semibold border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th
                    onClick={(e) => handleColumnHeaderClick('seriesName', e.shiftKey)}
                    className="py-3 px-4 cursor-pointer hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors select-none"
                    title="Click to sort by Title & Issue. Shift+click to add to multi-sort."
                  >
                    <div className="flex items-center gap-1">
                      <span>Comic Title & Issue</span>
                      {getColumnSortIndicator('seriesName') || getColumnSortIndicator('title') || getColumnSortIndicator('issueNumber')}
                    </div>
                  </th>
                  <th
                    onClick={(e) => handleColumnHeaderClick('publisher', e.shiftKey)}
                    className="py-3 px-3 cursor-pointer hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors select-none"
                    title="Click to sort by Publisher. Shift+click to add to multi-sort."
                  >
                    <div className="flex items-center gap-1">
                      <span>Publisher & Year</span>
                      {getColumnSortIndicator('publisher') || getColumnSortIndicator('publicationYear')}
                    </div>
                  </th>
                  <th
                    onClick={(e) => handleColumnHeaderClick('writer', e.shiftKey)}
                    className="py-3 px-3 cursor-pointer hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors select-none"
                    title="Click to sort by Creator/Artist. Shift+click to add to multi-sort."
                  >
                    <div className="flex items-center gap-1">
                      <span>Creator / Artist</span>
                      {getColumnSortIndicator('writer') || getColumnSortIndicator('artist')}
                    </div>
                  </th>
                  <th
                    onClick={(e) => handleColumnHeaderClick('format', e.shiftKey)}
                    className="py-3 px-3 cursor-pointer hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors select-none whitespace-nowrap"
                    title="Click to sort by Format. Shift+click to add to multi-sort."
                  >
                    <div className="flex items-center gap-1">
                      <span>Format</span>
                      {getColumnSortIndicator('format')}
                    </div>
                  </th>
                  <th
                    onClick={(e) => handleColumnHeaderClick('sizeThickness', e.shiftKey)}
                    className="py-3 px-3 cursor-pointer hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors select-none whitespace-nowrap"
                    title="Click to sort by Size Thickness. Shift+click to add to multi-sort."
                  >
                    <div className="flex items-center gap-1">
                      <span>Size Units</span>
                      {getColumnSortIndicator('sizeThickness')}
                    </div>
                  </th>
                  <th
                    onClick={(e) => handleColumnHeaderClick('currentBoxId', e.shiftKey)}
                    className="py-3 px-3 cursor-pointer hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors select-none whitespace-nowrap"
                    title="Click to sort by Storage Box. Shift+click to add to multi-sort."
                  >
                    <div className="flex items-center gap-1">
                      <span>Storage Box</span>
                      {getColumnSortIndicator('currentBoxId')}
                    </div>
                  </th>
                  <th
                    onClick={(e) => handleColumnHeaderClick('readingStatus', e.shiftKey)}
                    className="py-3 px-3 cursor-pointer hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors select-none"
                    title="Click to sort by Reading Status. Shift+click to add to multi-sort."
                  >
                    <div className="flex items-center gap-1">
                      <span>Status</span>
                      {getColumnSortIndicator('readingStatus')}
                    </div>
                  </th>
                  <th
                    onClick={(e) => handleColumnHeaderClick('userRating', e.shiftKey)}
                    className="py-3 px-3 cursor-pointer hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors select-none"
                    title="Click to sort by Rating. Shift+click to add to multi-sort."
                  >
                    <div className="flex items-center gap-1">
                      <span>Rating</span>
                      {getColumnSortIndicator('userRating')}
                    </div>
                  </th>
                  <th
                    onClick={(e) => handleColumnHeaderClick('estimatedValue', e.shiftKey)}
                    className="py-3 px-3 text-right cursor-pointer hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors select-none"
                    title="Click to sort by Estimated Value. Shift+click to add to multi-sort."
                  >
                    <div className="flex items-center justify-end gap-1">
                      <span>Est. Value</span>
                      {getColumnSortIndicator('estimatedValue')}
                    </div>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {visibleComics.map((comic) => (
                  <tr
                    key={comic.id}
                    onClick={() => onSelectComic(comic)}
                    className="hover:bg-slate-50 dark:hover:bg-slate-800/60 cursor-pointer transition-colors"
                  >
                    <td className="py-3 px-4 font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-3">
                      <img
                        src={getComicCoverUrl(comic.coverImage)}
                        alt=""
                        onError={handleImageError}
                        referrerPolicy="no-referrer"
                        className="w-8 h-12 object-cover rounded shadow-xs border border-slate-200 dark:border-slate-700 shrink-0"
                        loading="lazy"
                      />
                      <div>
                        <div className="font-bold text-slate-800 dark:text-slate-100 hover:text-slate-900 dark:hover:text-white">
                          {comic.title || comic.fullTitle || comic.seriesName || 'Untitled Comic'} <span className="text-slate-900 dark:text-slate-200 font-extrabold">#{comic.issueNumber}</span>
                        </div>
                        <div className="flex items-center gap-2 text-[10px] text-slate-400 dark:text-slate-500 font-normal mt-0.5">
                          <span>{comic.genre}</span>
                          {(() => {
                            const sKey = (comic.seriesName || comic.title || '').trim().toLowerCase();
                            const stat = seriesStatsMap.get(sKey);
                            if (!stat || !stat.totalIssues) return null;
                            const { owned, totalIssues, pct, isComplete } = stat;
                            return (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setSelectedSeries(comic.seriesName || comic.title || 'all');
                                }}
                                className={`text-[9px] font-bold px-1.5 py-0.2 rounded border transition-colors cursor-pointer ${
                                  isComplete
                                    ? 'bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border-amber-300'
                                    : pct >= 75
                                    ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border-emerald-300'
                                    : 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border-indigo-200 hover:bg-indigo-100'
                                }`}
                                title={`Click to filter catalog by series: ${owned}/${totalIssues} owned (${pct}%)`}
                              >
                                {isComplete ? '🏆 100% Run' : `Run ${owned}/${totalIssues} (${pct}%)`}
                              </button>
                            );
                          })()}
                          {comic.coverImageFull && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setFullArtComic(comic);
                              }}
                              className="inline-flex items-center gap-1 bg-purple-50 hover:bg-purple-100 dark:bg-purple-950/60 dark:hover:bg-purple-900/60 text-purple-700 dark:text-purple-300 border border-purple-300 dark:border-purple-800 text-[9px] font-bold px-1.5 py-0.2 rounded transition-colors cursor-pointer"
                              title="Show Full Wraparound Cover Art"
                            >
                              <Sparkles className="w-2.5 h-2.5 text-amber-500" />
                              <span>Full Art</span>
                            </button>
                          )}
                        </div>
                      </div>
                    </td>
                    <td className="py-3 px-3 text-slate-600 dark:text-slate-400">
                      {comic.publisher} ({formatPublicationDate(comic.publicationYear, comic.publicationMonth)})
                    </td>
                    <td className="py-3 px-3 text-slate-600 dark:text-slate-400">
                      {comic.creatorContributions && comic.creatorContributions.length > 0 ? (
                        <div className="space-y-0.5">
                          <div className="flex flex-wrap gap-1">
                            {comic.creatorContributions.slice(0, 2).map((cc, i) => (
                              <span
                                key={i}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setSelectedAuthor(cc.creatorName);
                                }}
                                className="inline-block bg-slate-100 dark:bg-slate-800 hover:bg-indigo-100 dark:hover:bg-indigo-900/50 text-slate-800 dark:text-slate-200 text-[10px] font-semibold px-1.5 py-0.5 rounded border border-slate-200 dark:border-slate-700 transition-colors"
                              >
                                {cc.creatorName} <span className="text-slate-400 dark:text-slate-500 font-normal">({cc.roleName})</span>
                              </span>
                            ))}
                            {comic.creatorContributions.length > 2 && (
                              <span className="text-[10px] text-slate-400 dark:text-slate-500 font-semibold self-center">
                                +{comic.creatorContributions.length - 2}
                              </span>
                            )}
                          </div>
                          {comic.characterAppearances && comic.characterAppearances.length > 0 && (
                            <div className="text-[10px] text-emerald-700 dark:text-emerald-400 font-medium truncate max-w-[180px] 2xl:max-w-[300px] 4xl:max-w-[440px]">
                              🦸 {comic.characterAppearances.map(c => c.characterName).slice(0, 2).join(', ')}
                            </div>
                          )}
                        </div>
                      ) : (
                        <div>
                          <div>W: {comic.writer || 'N/A'}</div>
                          <div className="text-[10px] text-slate-400 dark:text-slate-500">A: {comic.artist || 'N/A'}</div>
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-3 whitespace-nowrap">
                      <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 text-[10px] whitespace-nowrap inline-block">
                        {comic.format}
                      </span>
                    </td>
                    <td className="py-3 px-3 font-bold text-slate-800 dark:text-slate-200 whitespace-nowrap">
                      {(comic.sizeThickness ?? 1.0).toFixed(1)}x
                    </td>
                    <td className="py-3 px-3 whitespace-nowrap">
                      {comic.readingStatus === 'Wishlist' || comic.currentBoxId < 0 ? (
                        <span
                          className="px-2 py-1 rounded bg-rose-100 dark:bg-rose-950/60 text-rose-800 dark:text-rose-300 border border-rose-200 dark:border-rose-800 text-[11px] font-semibold whitespace-nowrap inline-block"
                          title="Wishlist (Unassigned)"
                        >
                          Wishlist
                        </span>
                      ) : comic.currentBoxId === 0 ? (
                        <span
                          className="px-2 py-1 rounded bg-amber-100 dark:bg-amber-950/60 text-amber-900 dark:text-amber-300 border border-amber-300 dark:border-amber-800 text-[11px] font-bold whitespace-nowrap inline-block"
                          title="Box #0 (Unallocated)"
                        >
                          Box #0 (Unallocated)
                        </span>
                      ) : (
                        <span className="px-2 py-1 rounded bg-slate-900 dark:bg-slate-800 text-white text-[11px] font-semibold border dark:border-slate-700 whitespace-nowrap inline-block">
                          Box #{comic.currentBoxId}
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-3">
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          const nextStatus: Record<string, ComicBook['readingStatus']> = {
                            'Unread': 'Reading',
                            'Reading': 'Read',
                            'Read': 'Unread',
                            'Wishlist': 'Unread',
                          };
                          onQuickStatusChange(comic.id, nextStatus[comic.readingStatus] || 'Read');
                        }}
                        className={`px-2 py-1 rounded text-[11px] font-bold border transition-colors cursor-pointer ${
                          comic.readingStatus === 'Read'
                            ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                            : comic.readingStatus === 'Reading'
                            ? 'bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800'
                            : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                        }`}
                      >
                        {comic.readingStatus}
                      </button>
                    </td>
                    <td className="py-3 px-3">
                      {comic.userRating ? (
                        <div className="flex items-center gap-1 text-amber-500 font-bold">
                          <Star className="w-3.5 h-3.5 fill-amber-400" />
                          {comic.userRating}
                        </div>
                      ) : (
                        <span className="text-slate-400 dark:text-slate-600">-</span>
                      )}
                    </td>
                    <td className="py-3 px-3 text-right font-semibold text-slate-900 dark:text-slate-100">
                      {comic.estimatedValue ? `$${comic.estimatedValue.toFixed(2)}` : '-'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Progressive Loading Sentinel / Progress Indicator */}
      {!isLoading && isSettled && viewMode !== 'flip' && filteredComics.length > 0 && (
        <div className="w-full">
          {hasMore ? (
            <div
              ref={sentinelRef}
              data-testid="catalog-sentinel"
              className="py-8 flex flex-col items-center justify-center gap-2 text-slate-500 dark:text-slate-400"
            >
              <div className="flex items-center gap-2 text-xs font-semibold">
                <div className="w-4 h-4 border-2 border-indigo-600 dark:border-indigo-400 border-t-transparent rounded-full animate-spin" />
                <span>Loading more comics...</span>
              </div>
              <span className="text-[11px] text-slate-400 dark:text-slate-500">
                Showing {visibleComics.length} of {filteredComics.length} comics
              </span>
            </div>
          ) : filteredComics.length > (viewMode === 'grid' ? CHUNK_SIZE_GRID : CHUNK_SIZE_TABLE) ? (
            <div className="py-6 text-center text-xs font-medium text-slate-400 dark:text-slate-500 border-t border-slate-100 dark:border-slate-800 mt-2">
              All {filteredComics.length} comics loaded
            </div>
          ) : null}
        </div>
      )}

      {/* Multi-Sort Configuration Modal */}
      <CatalogSortModal
        isOpen={isSortModalOpen}
        onClose={() => setIsSortModalOpen(false)}
        options={multiSortOptions}
        onChange={updateMultiSortOptions}
      />

      {/* Full Art Wraparound Showcase Modal */}
      {fullArtComic && (
        <FullArtShowcaseModal
          isOpen={!!fullArtComic}
          onClose={() => setFullArtComic(null)}
          comic={fullArtComic}
          allComics={comics}
          onSelectComic={(c) => setFullArtComic(c)}
        />
      )}

      {/* Admin Canonical Event Order & Blurb Editor */}
      {isEventEditorOpen && selectedEvent !== 'all' && (
        <EventOrderModal
          isOpen={isEventEditorOpen}
          onClose={() => setIsEventEditorOpen(false)}
          eventName={selectedEvent}
          eventComics={comics.filter((c) => c.event === selectedEvent)}
          existingProfile={findEventProfile(selectedEvent, eventProfiles)}
          onSaved={(saved) => {
            if (onEventsChanged) {
              const next = eventProfiles.filter((p) => p.slug !== saved.slug);
              next.push(saved);
              next.sort((a, b) => (a.name || '').localeCompare(b.name || ''));
              onEventsChanged(next);
            }
          }}
        />
      )}

      {/* Individual Missing Issue / Annual Quick-Add to Wishlist Modal */}
      {missingIssueToAdd !== null && selectedSeries !== 'all' && onAddComic && (
        <AddMissingIssueModal
          isOpen={missingIssueToAdd !== null}
          onClose={() => setMissingIssueToAdd(null)}
          seriesName={selectedSeries}
          issueNumber={missingIssueToAdd.issueNumber}
          isAnnual={missingIssueToAdd.isAnnual}
          seriesComics={comics.filter(
            (c) => (c.seriesName || c.title || '').trim().toLowerCase() === selectedSeries.toLowerCase().trim()
          )}
          seriesTotal={seriesTotalsMap.get(selectedSeries.toLowerCase().trim()) || null}
          onAddComic={onAddComic}
        />
      )}
    </div>
  );
};
