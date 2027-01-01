import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ComicBook, EventProfile, PublisherProfile, ReadingStatus, StorageBox, SeriesIssueTotal } from './types';
import { DEFAULT_BOXES, INITIAL_COMICS, isSampleComicId } from './data/initialData';
import { Navbar } from './components/Navbar';
import { CollectionCatalog } from './components/CollectionCatalog';
import { BoxManager } from './components/BoxManager';
import { WishlistShoppingList } from './components/WishlistShoppingList';
import { AddAndScanModal } from './components/AddAndScanModal';
import { ComicDetailModal } from './components/ComicDetailModal';
import { AuthModal } from './components/AuthModal';
import { MobileBottomNav } from './components/MobileBottomNav';
import { LogIn, X } from 'lucide-react';
import {
  ComicActionBurstItem,
  ComicActionBurstOverlay,
} from './components/ComicActionBurstOverlay';
import {
  applyUiStyleToDocument,
  loadUiStylePreferences,
  saveUiStylePreferences,
  UiStylePreferences,
} from './utils/uiThemeConfig';
import {
  clearLocalUserDataForAccountSwitch,
  deleteLocalBoxAndEnqueue,
  deleteLocalComicAndEnqueue,
  getLocalActiveUserId,
  loadCachedEvents,
  loadCachedPublishers,
  loadLocalSnapshot,
  LocalDbSnapshot,
  putLocalBoxesDirect,
  putLocalComicsDirect,
  replaceAllLocalComicsAndEnqueue,
  saveCachedEvents,
  saveCachedPublishers,
  saveLocalBoxAndEnqueue,
  saveLocalComicAndEnqueue,
  saveLocalComicsBatchAndEnqueue,
  setLastSyncTimestamp,
  setLocalActiveUserId,
  SyncMutation,
  normalizeLocalComic,
} from './services/localDbService';
import { performBidirectionalSync, SyncStatusState } from './services/syncService';
import {
  deleteBox,
  deleteComic,
  fetchEvents,
  fetchPublishers,
  loadCollection,
  replaceComics,
  saveBox,
  saveBoxes,
  saveComic,
  saveComicsBatch,
} from './services/postgresService';
import { pullComicToStaging } from './utils/boxUtils';
import {
  sortBoxes,
  clampBoxCapacity,
  normalizeBoxType,
  getStorageBoxPreset,
} from './utils/boxUtils';
import { getSeriesOverviewSummary } from './utils/seriesUtils';
import { useAuth } from './context/AuthContext';
import { evaluateCollectionActionBurst } from './utils/actionStampUtils';
import {
  CatalogFilters,
  DEFAULT_CATALOG_FILTERS,
  loadSavedCatalogFilters,
  saveCatalogFilters,
  sanitizeCatalogFilters,
} from './utils/catalogFilterUtils';

const ReadingStats = React.lazy(() => import('./components/ReadingStats').then(m => ({ default: m.ReadingStats })));
const ReadingChallengeView = React.lazy(() => import('./components/reading-challenge/ReadingChallengeView').then(m => ({ default: m.ReadingChallengeView })));
const GoogleSheetsImporter = React.lazy(() => import('./components/GoogleSheetsImporter').then(m => ({ default: m.GoogleSheetsImporter })));
const DatabasePlanner = React.lazy(() => import('./components/DatabasePlanner').then(m => ({ default: m.DatabasePlanner })));
const GoogleDriveCoversModal = React.lazy(() => import('./components/GoogleDriveCoversModal').then(m => ({ default: m.GoogleDriveCoversModal })));
const DataManagementModal = React.lazy(() => import('./components/DataManagementModal').then(m => ({ default: m.DataManagementModal })));
const GenerateSeriesWishlistModal = React.lazy(() => import('./components/GenerateSeriesWishlistModal').then(m => ({ default: m.GenerateSeriesWishlistModal })));
const ServerSettingsModal = React.lazy(() => import('./components/ServerSettingsModal').then(m => ({ default: m.ServerSettingsModal })));
const ValuationManagerModal = React.lazy(() => import('./components/ValuationManagerModal').then(m => ({ default: m.ValuationManagerModal })));
const StyleStudioModal = React.lazy(() => import('./components/StyleStudioModal').then(m => ({ default: m.StyleStudioModal })));
const CommunityVotingModal = React.lazy(() => import('./components/CommunityVotingModal').then(m => ({ default: m.CommunityVotingModal })));
const AdminPortalModal = React.lazy(() => import('./components/AdminPortalModal').then(m => ({ default: m.AdminPortalModal })));
const VaultCommandPalette = React.lazy(() => import('./components/VaultCommandPalette').then(m => ({ default: m.VaultCommandPalette })));

export default function App() {
  const [activeTab, setActiveTab] = useState<'catalog' | 'boxes' | 'challenge' | 'stats' | 'sheets' | 'database' | 'shopping'>('catalog');
  const [isCommandPaletteOpen, setIsCommandPaletteOpen] = useState<boolean>(false);

  // Global Ctrl+K / Cmd+K shortcut for Vault Command Palette
  useEffect(() => {
    const handleGlobalKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setIsCommandPaletteOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', handleGlobalKeyDown);
    return () => window.removeEventListener('keydown', handleGlobalKeyDown);
  }, []);
  const [statsSubTab, setStatsSubTab] = useState<'events' | 'series' | 'creators' | 'characters' | 'publishers' | 'achievements' | 'general'>('events');
  const [publishers, setPublishers] = useState<PublisherProfile[]>([]);
  const [eventProfiles, setEventProfiles] = useState<EventProfile[]>([]);
  const [selectedShowcasePublisher, setSelectedShowcasePublisher] = useState<string | null>(null);
  const [adminInitialTab, setAdminInitialTab] = useState<'proposals' | 'series_totals' | 'publishers' | 'creators_roles' | 'users' | 'audit' | undefined>(undefined);
  const [adminInitialPublisherName, setAdminInitialPublisherName] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [challengePrefillEvent, setChallengePrefillEvent] = useState<string | null>(null);
  const [challengePrefillCriterion, setChallengePrefillCriterion] = useState<{
    type: 'event' | 'creator' | 'character';
    name: string;
  } | null>(null);

  const handleStartEventChallenge = (eventName: string) => {
    setChallengePrefillCriterion({ type: 'event', name: eventName });
    setChallengePrefillEvent(eventName);
    setActiveTab('challenge');
  };

  const handleStartCreatorChallenge = (creatorName: string) => {
    setChallengePrefillCriterion({ type: 'creator', name: creatorName });
    setChallengePrefillEvent(null);
    setActiveTab('challenge');
  };

  const handleStartCharacterChallenge = (characterName: string) => {
    setChallengePrefillCriterion({ type: 'character', name: characterName });
    setChallengePrefillEvent(null);
    setActiveTab('challenge');
  };

  const handleSetActiveTab = (tab: 'catalog' | 'boxes' | 'challenge' | 'stats' | 'sheets' | 'database' | 'shopping') => {
    setActiveTab(tab);
  };

  // Dark Mode State with LocalStorage Persistence and system preference fallback
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    const saved = localStorage.getItem('comic_vault_theme');
    if (saved) return saved === 'dark';
    return typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
  });

  useEffect(() => {
    if (darkMode) {
      document.documentElement.classList.add('dark');
      localStorage.setItem('comic_vault_theme', 'dark');
    } else {
      document.documentElement.classList.remove('dark');
      localStorage.setItem('comic_vault_theme', 'light');
    }
  }, [darkMode]);

  const handleToggleDarkMode = () => setDarkMode((prev) => !prev);

  // UI Theme Skin & Motion FX Preferences
  const [uiStylePrefs, setUiStylePrefs] = useState<UiStylePreferences>(() =>
    loadUiStylePreferences()
  );
  const [isStyleStudioModalOpen, setIsStyleStudioModalOpen] = useState<boolean>(false);
  const [actionBursts, setActionBursts] = useState<ComicActionBurstItem[]>([]);

  useEffect(() => {
    applyUiStyleToDocument(uiStylePrefs);
    saveUiStylePreferences(uiStylePrefs);
  }, [uiStylePrefs]);

  const triggerActionBurst = useCallback(
    (burst: Omit<ComicActionBurstItem, 'id'>, forceShow = false) => {
      if (!forceShow && !uiStylePrefs.enableActionStamps) return;
      const id = `burst-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      setActionBursts([{ ...burst, id }]);
      setTimeout(() => {
        setActionBursts((prev) => prev.filter((b) => b.id !== id));
      }, 1150);
    },
    [uiStylePrefs.enableActionStamps]
  );

  // Local Storage Persistent State
  const [boxes, setBoxes] = useState<StorageBox[]>(() => {
    const saved = localStorage.getItem('comic_vault_boxes');
    return sortBoxes(saved ? JSON.parse(saved) : DEFAULT_BOXES);
  });

  const [comics, setComics] = useState<ComicBook[]>(() => {
    const saved = localStorage.getItem('comic_vault_comics');
    const parsed: ComicBook[] = saved ? JSON.parse(saved) : INITIAL_COMICS;
    return parsed
      .filter((c) => !isSampleComicId(c.id))
      .map(normalizeLocalComic);
  });

  const [isLoadingCollection, setIsLoadingCollection] = useState<boolean>(true);

  const comicsRef = useRef(comics);
  comicsRef.current = comics;
  const boxesRef = useRef(boxes);
  boxesRef.current = boxes;

  const [seriesTotals, setSeriesTotals] = useState<SeriesIssueTotal[]>(() => {
    const saved = localStorage.getItem('comic_vault_series_totals');
    return saved ? JSON.parse(saved) : [];
  });

  const [creatorTypes, setCreatorTypes] = useState<string[]>([]);

  // Modal States
  const [isAddModalOpen, setIsAddModalOpen] = useState<boolean>(false);
  const [initialScanMode, setInitialScanMode] = useState<boolean>(false);
  const [isGenerateWishlistModalOpen, setIsGenerateWishlistModalOpen] = useState<boolean>(false);
  const [generateWishlistSeriesName, setGenerateWishlistSeriesName] = useState<string>('');
  const [selectedComic, setSelectedComic] = useState<ComicBook | null>(null);
  const [catalogFilters, setCatalogFilters] = useState<CatalogFilters>(() => {
    return loadSavedCatalogFilters();
  });
  const [isDriveModalOpen, setIsDriveModalOpen] = useState<boolean>(false);
  const [isValuationModalOpen, setIsValuationModalOpen] = useState<boolean>(false);
  const [isDataModalOpen, setIsDataModalOpen] = useState<boolean>(false);
  const [isServerModalOpen, setIsServerModalOpen] = useState<boolean>(false);
  const [isVotingModalOpen, setIsVotingModalOpen] = useState<boolean>(false);
  const [isAdminPortalOpen, setIsAdminPortalOpen] = useState<boolean>(false);
  const [isAuthModalOpen, setIsAuthModalOpen] = useState<boolean>(false);
  const [isAuthBannerDismissed, setIsAuthBannerDismissed] = useState<boolean>(false);
  const {
    isAdmin,
    firebaseUser,
    userProfile,
    isLoading: isAuthLoading,
    authRequired,
    signInWithGoogle,
  } = useAuth();
  const prevAuthUidRef = useRef<string | null | undefined>(undefined);

  const [syncStatus, setSyncStatus] = useState<SyncStatusState>({
    connectionState: 'online',
    pendingCount: 0,
    pendingOutbox: [],
    lastSyncAt: null,
    lastSyncError: null,
    lastSyncSummary: null,
  });
  const [syncToast, setSyncToast] = useState<string | null>(null);

  const handleOpenGenerateWishlistModal = (seriesName?: string) => {
    setGenerateWishlistSeriesName(seriesName || '');
    setIsGenerateWishlistModalOpen(true);
  };

  const handleViewSeriesInCatalog = (seriesName: string) => {
    setCatalogFilters((prev) => ({
      ...DEFAULT_CATALOG_FILTERS,
      viewMode: prev.viewMode,
      selectedSeries: seriesName,
    }));
    handleSetActiveTab('catalog');
  };

  const handleViewPublisherInShowcase = (publisherName: string) => {
    setSelectedShowcasePublisher(publisherName);
    setStatsSubTab('publishers');
    handleSetActiveTab('stats');
  };

  const handleViewPublisherInCatalog = (publisherName: string, creatorName?: string) => {
    setCatalogFilters((prev) => ({
      ...DEFAULT_CATALOG_FILTERS,
      viewMode: prev.viewMode,
      selectedPublisher: publisherName,
      selectedAuthor: creatorName || 'all',
    }));
    handleSetActiveTab('catalog');
  };

  const handleOpenAdminPublishers = (publisherName?: string) => {
    setAdminInitialTab('publishers');
    setAdminInitialPublisherName(publisherName || null);
    setIsAdminPortalOpen(true);
  };

  // Persist catalog filters whenever they change
  useEffect(() => {
    saveCatalogFilters(catalogFilters);
  }, [catalogFilters]);

  // Sanitize catalog filters when storage boxes change (e.g., box deletion)
  useEffect(() => {
    setCatalogFilters((prev) => sanitizeCatalogFilters(prev, boxes));
  }, [boxes]);

  // Browser storage remains a local cache; IndexedDB & PostgreSQL are the system of record.
  useEffect(() => {
    try {
      localStorage.setItem('comic_vault_boxes', JSON.stringify(boxes));
    } catch (err) {
      console.warn('LocalStorage save failed for boxes:', err);
    }
  }, [boxes]);

  useEffect(() => {
    try {
      localStorage.setItem('comic_vault_comics', JSON.stringify(comics));
    } catch (err) {
      console.warn('LocalStorage quota exceeded for comics, data is safely saved in Cloud DB / IndexedDB:', err);
    }
  }, [comics]);

  useEffect(() => {
    try {
      localStorage.setItem('comic_vault_series_totals', JSON.stringify(seriesTotals));
    } catch (err) {
      console.warn('LocalStorage save failed for series totals:', err);
    }
  }, [seriesTotals]);

  const applyLocalSnapshotToState = useCallback((snapshot: LocalDbSnapshot) => {
    if (snapshot.boxes.length > 0) setBoxes(snapshot.boxes);
    if (snapshot.seriesTotals.length > 0) setSeriesTotals(snapshot.seriesTotals);
    if (snapshot.creatorTypes.length > 0) setCreatorTypes(snapshot.creatorTypes);
    if (snapshot.comics.length > 0) setComics(snapshot.comics);
    setSyncStatus((prev) => ({
      ...prev,
      pendingCount: snapshot.outbox.length,
      pendingOutbox: snapshot.outbox,
      lastSyncAt: snapshot.lastSyncAt,
    }));
  }, []);

  const updateOutboxStatus = useCallback((outbox: SyncMutation[]) => {
    setSyncStatus((prev) => ({
      ...prev,
      pendingCount: outbox.length,
      pendingOutbox: outbox,
    }));
  }, []);

  const triggerSync = useCallback(
    async (options?: { forceFull?: boolean }) => {
      const result = await performBidirectionalSync({
        forceFull: options?.forceFull,
        onStatusChange: (partial) => {
          setSyncStatus((prev) => ({ ...prev, ...partial }));
        },
        onSnapshotUpdated: (snapshot, summary) => {
          applyLocalSnapshotToState(snapshot);
          if (summary && (summary.includes('Pushed') || summary.includes('Synced') || summary.includes('Pulled'))) {
            setSyncToast(summary);
          }
        },
      });
      return result;
    },
    [applyLocalSnapshotToState]
  );

  // Auto-dismiss sync toast after 4 seconds
  useEffect(() => {
    if (!syncToast) return;
    const t = setTimeout(() => setSyncToast(null), 4000);
    return () => clearTimeout(t);
  }, [syncToast]);

  const refreshCollectionData = useCallback((isAccountSwitch = false) => {
    if (comicsRef.current.length === 0) {
      setIsLoadingCollection(true);
    }
    return loadCollection()
      .then(({ comics: storedComics, boxes: storedBoxes, seriesTotals: storedSeriesTotals, creatorTypes: storedCreatorTypes }) => {
        if (storedBoxes.length > 0) {
          setBoxes(storedBoxes);
          void putLocalBoxesDirect(storedBoxes);
        } else if (isAccountSwitch) {
          setBoxes(DEFAULT_BOXES);
          void putLocalBoxesDirect(DEFAULT_BOXES);
        }
        if (storedSeriesTotals && storedSeriesTotals.length > 0) setSeriesTotals(storedSeriesTotals);
        if (storedCreatorTypes && storedCreatorTypes.length > 0) setCreatorTypes(storedCreatorTypes);
        if (storedComics.length > 0) {
          const clean = storedComics
            .filter((c) => !isSampleComicId(c.id))
            .map(normalizeLocalComic);
          setComics(clean);
          void putLocalComicsDirect(clean);
        } else if (isAccountSwitch || Boolean(firebaseUser)) {
          setComics([]);
          void putLocalComicsDirect([], { allowEmpty: true });
        } else if (storedBoxes.length === 0) {
          saveBoxes(boxesRef.current).catch(() => {});
        }
        void setLastSyncTimestamp(new Date().toISOString());
        setSyncStatus((prev) => ({ ...prev, connectionState: 'online', lastSyncError: null }));
      })
      .catch((err) => {
        console.warn('Backend loadCollection unavailable, running with local IndexedDB collection:', err);
        setSyncStatus((prev) => ({ ...prev, connectionState: 'offline' }));
      })
      .finally(() => {
        setIsLoadingCollection(false);
      });
  }, [firebaseUser]);

  const refreshPublishers = useCallback(() => {
    return fetchPublishers()
      .then((fresh) => {
        if (fresh.length > 0) {
          setPublishers(fresh);
          void saveCachedPublishers(fresh);
        }
      })
      .catch(() => {});
  }, []);

  const refreshEvents = useCallback(() => {
    return fetchEvents()
      .then((fresh) => {
        setEventProfiles(fresh);
        void saveCachedEvents(fresh);
      })
      .catch(() => {});
  }, []);

  // 1. Hydrate immediately from IndexedDB/localStorage on startup, then load collection / sync
  useEffect(() => {
    let active = true;
    loadCachedPublishers()
      .then((cached) => {
        if (active && cached.length > 0) setPublishers(cached);
      })
      .catch(() => {});
    loadCachedEvents()
      .then((cached) => {
        if (active && cached.length > 0) setEventProfiles(cached);
      })
      .catch(() => {});
    void refreshPublishers();
    void refreshEvents();
    loadLocalSnapshot()
      .then((localSnapshot) => {
        if (!active) return;
        applyLocalSnapshotToState(localSnapshot);
        if (localSnapshot.comics.length > 0) {
          setIsLoadingCollection(false);
        }
        if (localSnapshot.outbox.length > 0) {
          void triggerSync();
        }
      })
      .finally(() => {
        if (active) {
          refreshCollectionData();
        }
      });

    return () => {
      active = false;
    };
    // Only run on initial mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 1b. Re-hydrate from backend once Firebase Auth session finishes restoring or switches accounts
  useEffect(() => {
    const currentUid = firebaseUser?.uid ?? null;
    let cancelled = false;

    const runAccountSync = async () => {
      if (prevAuthUidRef.current === undefined) {
        prevAuthUidRef.current = currentUid;
        if (!currentUid) return;

        const cachedUid = await getLocalActiveUserId();
        if (cancelled) return;

        if ((cachedUid && cachedUid !== currentUid) || (cachedUid === null && comicsRef.current.length > 0)) {
          await clearLocalUserDataForAccountSwitch(currentUid);
          if (cancelled) return;
          setComics([]);
          setBoxes(DEFAULT_BOXES);
          setSelectedComic(null);
          updateOutboxStatus([]);
        } else {
          await setLocalActiveUserId(currentUid);
        }
        if (cancelled) return;
        await refreshCollectionData(true);
        void refreshPublishers();
        void refreshEvents();
        return;
      }

      if (prevAuthUidRef.current !== currentUid) {
        prevAuthUidRef.current = currentUid;
        setIsAuthBannerDismissed(false);
        await clearLocalUserDataForAccountSwitch(currentUid);
        if (cancelled) return;
        setComics([]);
        setBoxes(DEFAULT_BOXES);
        setSelectedComic(null);
        updateOutboxStatus([]);
        if (currentUid) {
          await refreshCollectionData(true);
          void refreshPublishers();
          void refreshEvents();
        }
      }
    };

    void runAccountSync();
    return () => {
      cancelled = true;
    };
  }, [firebaseUser?.uid, refreshCollectionData, refreshPublishers, refreshEvents, updateOutboxStatus]);

  // 2. Auto-sync when returning to Wi-Fi / online or unlocking mobile screen
  useEffect(() => {
    const handleOnline = () => {
      void triggerSync();
    };
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        void triggerSync();
      }
    };

    window.addEventListener('online', handleOnline);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      window.removeEventListener('online', handleOnline);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [triggerSync]);

  // 3. Background heartbeat poll when offline or when pending offline mutations exist
  useEffect(() => {
    if (syncStatus.connectionState !== 'offline' && syncStatus.pendingCount === 0) return;
    const interval = setInterval(() => {
      void triggerSync();
    }, 15000);
    return () => clearInterval(interval);
  }, [syncStatus.connectionState, syncStatus.pendingCount, triggerSync]);

  // Total Collection Metrics (In Collection vs Wishlist) - single-pass memoized calculation
  const { inCollectionComics, wishlistComics, totalThicknessUnits } = useMemo(() => {
    const inCol: ComicBook[] = [];
    const wish: ComicBook[] = [];
    let thickness = 0;
    for (const c of comics) {
      if (c.readingStatus === 'Wishlist') {
        wish.push(c);
      } else {
        inCol.push(c);
        thickness += c.sizeThickness || 1.0;
      }
    }
    return {
      inCollectionComics: inCol,
      wishlistComics: wish,
      totalThicknessUnits: thickness,
    };
  }, [comics]);

  const totalComicsCount = inCollectionComics.length;
  const wishlistCount = wishlistComics.length;

  // Handlers update the UI immediately, persist to IndexedDB + sync_outbox, and send to backend REST API.
  const handleAddComic = (newComic: ComicBook) => {
    const nowIso = new Date().toISOString();
    const cleanComic: ComicBook = normalizeLocalComic({
      ...newComic,
      createdAt: newComic.createdAt || nowIso,
      updatedAt: nowIso,
    });
    const nextComics = [cleanComic, ...comics];
    setComics(nextComics);
    const burst = evaluateCollectionActionBurst(comics, nextComics, seriesTotals, [cleanComic.id]);
    if (burst) {
      triggerActionBurst(burst);
    }
    saveLocalComicAndEnqueue(cleanComic)
      .then(updateOutboxStatus)
      .then(() => triggerSync());
    saveComic(cleanComic).catch(() => {});
  };

  const handleBatchAddComics = async (newComics: ComicBook[]) => {
    const nowIso = new Date().toISOString();
    const cleanComics = newComics.map((c) =>
      normalizeLocalComic({
        ...c,
        createdAt: c.createdAt || nowIso,
        updatedAt: nowIso,
      })
    );
    setComics((prev) => [...cleanComics, ...prev]);
    const outbox = await saveLocalComicsBatchAndEnqueue(cleanComics);
    updateOutboxStatus(outbox);
    void triggerSync();
    saveComicsBatch(cleanComics).catch(() => {});
  };

  const handleUpdateComic = (updatedComic: ComicBook) => {
    const existing = comics.find((c) => c.id === updatedComic.id);
    const nowIso = new Date().toISOString();

    // Defensively ensure that if currentBoxId was directly changed and proposedBoxId was still
    // pointing to the old box, proposedBoxId is synchronized to prevent a phantom proposed move —
    // EXCEPT when pulling a comic out of a physical box into Box #0 staging (proposedBoxId intentionally
    // retains the origin box so the Boxing Assistant knows where it belongs).
    const isPullToStaging =
      Boolean(existing) &&
      (existing?.currentBoxId ?? 0) > 0 &&
      updatedComic.currentBoxId === 0 &&
      Number(updatedComic.proposedBoxId) === Number(existing?.currentBoxId);
    const isBoxChanged = existing && updatedComic.currentBoxId !== existing.currentBoxId;
    const resolvedProposedBoxId = isPullToStaging
      ? Number(existing!.currentBoxId)
      : isBoxChanged && updatedComic.proposedBoxId === existing.currentBoxId
      ? updatedComic.currentBoxId
      : updatedComic.proposedBoxId ?? updatedComic.currentBoxId;

    const cleanComic: ComicBook = normalizeLocalComic({
      ...updatedComic,
      proposedBoxId: resolvedProposedBoxId,
      updatedAt: nowIso,
    });
    const nextComics = comics.map((c) => (c.id === cleanComic.id ? cleanComic : c));
    setComics(nextComics);
    setSelectedComic((prev) => (prev && prev.id === cleanComic.id ? cleanComic : prev));
    const burst = evaluateCollectionActionBurst(comics, nextComics, seriesTotals, [cleanComic.id]);
    if (burst) {
      triggerActionBurst(burst);
    }
    saveLocalComicAndEnqueue(cleanComic, existing?.readingStatus)
      .then(updateOutboxStatus)
      .then(() => triggerSync());
    saveComic(cleanComic).catch(() => {});
  };

  const handlePullComics = useCallback((comicIds: string[]) => {
    if (!Array.isArray(comicIds) || comicIds.length === 0) return;
    const idSet = new Set(comicIds);
    const nowIso = new Date().toISOString();
    const changed: ComicBook[] = [];
    const nextComics = comicsRef.current.map((c) => {
      if (!idSet.has(c.id)) return c;
      const pulled = pullComicToStaging(c, nowIso);
      if (pulled !== c) {
        changed.push(normalizeLocalComic(pulled));
        return changed[changed.length - 1];
      }
      return c;
    });
    if (changed.length === 0) return;
    setComics(nextComics);
    setSelectedComic((prev) => (prev ? changed.find((c) => c.id === prev.id) || prev : null));
    const baseStatusMap = new Map<string, ReadingStatus>(
      comicsRef.current.map((c) => [c.id, c.readingStatus])
    );
    saveLocalComicsBatchAndEnqueue(changed, baseStatusMap)
      .then(updateOutboxStatus)
      .then(() => triggerSync());
    saveComicsBatch(changed).catch(() => {});
  }, [triggerSync, updateOutboxStatus]);

  const handleUpdateAllComics = (updatedComics: ComicBook[]) => {
    const nowIso = new Date().toISOString();
    const existingMap = new Map<string, ComicBook>(comics.map((c) => [c.id, c]));
    const changedComics: ComicBook[] = [];

    const cleanList = updatedComics.map((c) => {
      const clean: ComicBook = normalizeLocalComic(c);
      const prev = existingMap.get(clean.id);
      if (
        !prev ||
        prev.currentBoxId !== clean.currentBoxId ||
        prev.proposedBoxId !== clean.proposedBoxId ||
        prev.readingStatus !== clean.readingStatus ||
        prev.updatedAt !== clean.updatedAt
      ) {
        const stamped = { ...clean, updatedAt: nowIso };
        changedComics.push(stamped);
        return stamped;
      }
      return clean;
    });

    setComics(cleanList);
    if (changedComics.length > 0 && cleanList.length === comics.length) {
      saveLocalComicsBatchAndEnqueue(changedComics)
        .then(updateOutboxStatus)
        .then(() => triggerSync());
    } else {
      replaceAllLocalComicsAndEnqueue(cleanList)
        .then(updateOutboxStatus)
        .then(() => triggerSync());
    }
    replaceComics(cleanList).catch(() => {});
  };

  const handleDeleteComic = (comicId: string) => {
    const existing = comics.find((c) => c.id === comicId);
    const label = existing ? `${existing.title} #${existing.issueNumber}` : undefined;
    setComics((prev) => prev.filter((c) => c.id !== comicId));
    deleteLocalComicAndEnqueue(comicId, label)
      .then(updateOutboxStatus)
      .then(() => triggerSync());
    deleteComic(comicId).catch(() => {});
  };

  const handleQuickStatusChange = (comicId: string, newStatus: ComicBook['readingStatus']) => {
    const existing = comics.find((c) => c.id === comicId);
    if (!existing) return;
    const nowIso = new Date().toISOString();
    const newCopies =
      newStatus === 'Wishlist' ? 0 : existing.copiesOwned && existing.copiesOwned > 0 ? existing.copiesOwned : 1;
    const nextBoxId =
      newStatus === 'Wishlist'
        ? -1
        : existing.currentBoxId < 0
        ? 0
        : existing.currentBoxId;
    const updatedComic: ComicBook = {
      ...existing,
      readingStatus: newStatus,
      copiesOwned: newCopies,
      currentBoxId: nextBoxId,
      proposedBoxId: existing.currentBoxId < 0 || newStatus === 'Wishlist' ? nextBoxId : existing.proposedBoxId,
      lastReadDate: newStatus === 'Read' ? nowIso.split('T')[0] : existing.lastReadDate,
      updatedAt: nowIso,
    };
    const nextComics = comics.map((c) => (c.id === comicId ? updatedComic : c));
    setComics(nextComics);
    const burst = evaluateCollectionActionBurst(comics, nextComics, seriesTotals, [comicId]);
    if (burst) {
      triggerActionBurst(burst);
    }
    saveLocalComicAndEnqueue(updatedComic, existing.readingStatus)
      .then(updateOutboxStatus)
      .then(() => triggerSync());
    saveComic(updatedComic).catch(() => {});
  };

  const handlePurchaseWishlistComics = async (comicIds: string[], targetBoxId?: number) => {
    const idSet = new Set(comicIds);
    const nowIso = new Date().toISOString();
    const updatedComicsToPersist: ComicBook[] = [];
    const baseStatuses = new Map<string, ReadingStatus>();

    const updatedList = comics.map((c) => {
      if (idSet.has(c.id)) {
        baseStatuses.set(c.id, c.readingStatus);
        const targetBox = targetBoxId !== undefined ? (targetBoxId >= 0 ? targetBoxId : 0) : c.currentBoxId >= 0 ? c.currentBoxId : 0;
        const updatedComic: ComicBook = {
          ...c,
          readingStatus: 'Unread' as const,
          copiesOwned: c.copiesOwned && c.copiesOwned > 0 ? c.copiesOwned : 1,
          currentBoxId: targetBox,
          proposedBoxId: targetBox,
          updatedAt: nowIso,
        };
        updatedComicsToPersist.push(updatedComic);
        return updatedComic;
      }
      return c;
    });

    setComics(updatedList);

    if (updatedComicsToPersist.length > 0) {
      const evaluatedBurst = evaluateCollectionActionBurst(
        comics,
        updatedList,
        seriesTotals,
        updatedComicsToPersist.map((c) => c.id)
      );
      if (evaluatedBurst && evaluatedBurst.variant === 'excelsior') {
        triggerActionBurst(evaluatedBurst);
      } else {
        triggerActionBurst({
          text: 'COLLECTED! 💥',
          subtext: `${updatedComicsToPersist.length} Wishlist ${
            updatedComicsToPersist.length === 1 ? 'Issue' : 'Issues'
          } Bagged`,
          variant: 'collected',
        });
      }
      const outbox = await saveLocalComicsBatchAndEnqueue(updatedComicsToPersist, baseStatuses);
      updateOutboxStatus(outbox);
      void triggerSync();
      saveComicsBatch(updatedComicsToPersist).catch(() => {});
    }
  };

  const handleUpdateBoxCapacity = (boxId: number, newCapacity: number) => {
    const clampedCapacity = clampBoxCapacity(newCapacity, 150);
    const existing = boxes.find((b) => b.id === boxId);
    const nowIso = new Date().toISOString();
    setBoxes((prev) =>
      prev.map((b) => (b.id === boxId ? { ...b, maxCapacity: clampedCapacity, updatedAt: nowIso } : b))
    );
    if (existing) {
      const updatedBox = { ...existing, maxCapacity: clampedCapacity, updatedAt: nowIso };
      saveLocalBoxAndEnqueue(updatedBox)
        .then(updateOutboxStatus)
        .then(() => triggerSync());
      saveBox(updatedBox).catch(() => {});
    }
  };

  const handleAddBox = (newBoxData?: Partial<StorageBox>) => {
    const nextId = boxes.length > 0 ? Math.max(...boxes.map((b) => b.id)) + 1 : 1;
    const nowIso = new Date().toISOString();
    const resolvedType = normalizeBoxType(newBoxData?.boxType, newBoxData?.maxCapacity);
    const preset = getStorageBoxPreset(resolvedType, newBoxData?.maxCapacity);
    const resolvedCapacity = clampBoxCapacity(newBoxData?.maxCapacity, preset.defaultCapacity);
    const newBox: StorageBox = {
      id: nextId,
      name: newBoxData?.name || `Box ${nextId.toString().padStart(2, '0')} - New ${preset.label}`,
      location: newBoxData?.location || 'Storage Shelf',
      maxCapacity: resolvedCapacity,
      boxType: resolvedType,
      colorTag: newBoxData?.colorTag || '#3B82F6',
      notes: newBoxData?.notes || 'Custom added storage container',
      updatedAt: nowIso,
    };
    setBoxes((prev) => sortBoxes([...prev, newBox]));
    saveLocalBoxAndEnqueue(newBox)
      .then(updateOutboxStatus)
      .then(() => triggerSync());
    saveBox(newBox).catch(() => {});
  };

  const handleUpdateBox = (updatedBox: StorageBox) => {
    const nowIso = new Date().toISOString();
    const resolvedCapacity = clampBoxCapacity(updatedBox.maxCapacity, 150);
    const resolvedType = normalizeBoxType(updatedBox.boxType, resolvedCapacity);
    const clampedBox: StorageBox = {
      ...updatedBox,
      maxCapacity: resolvedCapacity,
      boxType: resolvedType,
      updatedAt: nowIso,
    };
    setBoxes((prev) => sortBoxes(prev.map((b) => (b.id === updatedBox.id ? clampedBox : b))));
    saveLocalBoxAndEnqueue(clampedBox)
      .then(updateOutboxStatus)
      .then(() => triggerSync());
    saveBox(clampedBox).catch(() => {});
  };

  const handleDeleteBox = (boxId: number) => {
    const remaining = boxes.filter((b) => b.id !== boxId);
    const fallbackBoxId = remaining.length > 0 ? remaining[0].id : 1;
    const nowIso = new Date().toISOString();
    const reassignedComics: ComicBook[] = [];
    const updatedComics = comics.map((c) => {
      if (c.currentBoxId === boxId) {
        const updated = { ...c, currentBoxId: fallbackBoxId, proposedBoxId: fallbackBoxId, updatedAt: nowIso };
        reassignedComics.push(updated);
        return updated;
      }
      return c;
    });

    setBoxes(remaining);
    setComics(updatedComics);

    const persistPromise =
      reassignedComics.length > 0
        ? saveLocalComicsBatchAndEnqueue(reassignedComics).then(() => deleteLocalBoxAndEnqueue(boxId))
        : deleteLocalBoxAndEnqueue(boxId);
    persistPromise.then(updateOutboxStatus).then(() => triggerSync());
    if (reassignedComics.length > 0) {
      saveComicsBatch(reassignedComics).then(() => deleteBox(boxId)).catch(() => {});
    } else {
      deleteBox(boxId).catch(() => {});
    }
  };

  const handleImportComics = async (
    importedComics: ComicBook[],
    mode: 'append' | 'replace' = 'append',
    navigate = true
  ): Promise<void> => {
    const nowIso = new Date().toISOString();
    const sanitizedImports = importedComics.map((c) => ({
      ...c,
      copiesOwned: c.readingStatus === 'Wishlist' ? 0 : c.copiesOwned,
      createdAt: c.createdAt || nowIso,
      updatedAt: nowIso,
    }));
    if (mode === 'replace') {
      setComics(sanitizedImports);
      const outbox = await replaceAllLocalComicsAndEnqueue(sanitizedImports);
      updateOutboxStatus(outbox);
      replaceComics(sanitizedImports).catch(() => {});
    } else {
      setComics((prev) => [...sanitizedImports, ...prev]);
      const outbox = await saveLocalComicsBatchAndEnqueue(sanitizedImports);
      updateOutboxStatus(outbox);
      saveComicsBatch(sanitizedImports).catch(() => {});
    }
    void triggerSync();
    if (navigate) {
      handleSetActiveTab('catalog');
    }
  };

  const handleRefreshCollection = async () => {
    await refreshCollectionData();
  };

  const handleRemoveDuplicates = (): number => {
    const seen = new Set<string>();
    const unique: ComicBook[] = [];
    let removedCount = 0;

    for (const comic of comics) {
      const titleKey = (comic.title || comic.fullTitle || comic.seriesName || '').trim().toLowerCase();
      const key = `${titleKey}|${comic.issueNumber.trim().toLowerCase()}|${comic.publisher.trim().toLowerCase()}`;
      if (!seen.has(key)) {
        seen.add(key);
        unique.push(comic);
      } else {
        removedCount++;
      }
    }

    if (removedCount > 0) {
      setComics(unique);
      replaceAllLocalComicsAndEnqueue(unique)
        .then(updateOutboxStatus)
        .then(() => triggerSync());
      replaceComics(unique).catch(() => {});
    }
    return removedCount;
  };

  const handleClearAllComics = () => {
    setComics([]);
    localStorage.removeItem('comic_vault_comics');
    replaceAllLocalComicsAndEnqueue([])
      .then(updateOutboxStatus)
      .then(() => triggerSync());
    replaceComics([]).catch(() => {});
  };

  const handleUpdateComicCover = (comicId: string, coverUrl: string) => {
    const existing = comics.find((c) => c.id === comicId);
    const nowIso = new Date().toISOString();
    const updated = existing
      ? { ...existing, coverImage: coverUrl, coverImageOverride: coverUrl, updatedAt: nowIso }
      : null;
    setComics((prev) =>
      prev.map((c) =>
        c.id === comicId ? { ...c, coverImage: coverUrl, coverImageOverride: coverUrl, updatedAt: nowIso } : c
      )
    );
    setSelectedComic((prev) =>
      prev && prev.id === comicId
        ? { ...prev, coverImage: coverUrl, coverImageOverride: coverUrl, updatedAt: nowIso }
        : prev
    );
    if (updated) {
      saveLocalComicAndEnqueue(updated)
        .then(updateOutboxStatus)
        .then(() => triggerSync());
      saveComic(updated).catch(() => {});
    }
  };

  const handleUpdateComicFullCover = (comicId: string, coverFullUrl: string) => {
    const existing = comics.find((c) => c.id === comicId);
    const nowIso = new Date().toISOString();
    const updated = existing
      ? { ...existing, coverImageFull: coverFullUrl, coverImageFullOverride: coverFullUrl, updatedAt: nowIso }
      : null;
    setComics((prev) =>
      prev.map((c) =>
        c.id === comicId
          ? { ...c, coverImageFull: coverFullUrl, coverImageFullOverride: coverFullUrl, updatedAt: nowIso }
          : c
      )
    );
    setSelectedComic((prev) =>
      prev && prev.id === comicId
        ? { ...prev, coverImageFull: coverFullUrl, coverImageFullOverride: coverFullUrl, updatedAt: nowIso }
        : prev
    );
    if (updated) {
      saveLocalComicAndEnqueue(updated)
        .then(updateOutboxStatus)
        .then(() => triggerSync());
      saveComic(updated).catch(() => {});
    }
  };

  const handleUpdateComicCoversBatch = (
    updates: Array<{ comicId: string; coverUrl?: string; coverImageFullUrl?: string }>
  ) => {
    if (updates.length === 0) return;
    const nowIso = new Date().toISOString();
    const coverMap = new Map<string, string>();
    const fullCoverMap = new Map<string, string>();
    updates.forEach((u) => {
      if (u.coverUrl) coverMap.set(u.comicId, u.coverUrl);
      if (u.coverImageFullUrl) fullCoverMap.set(u.comicId, u.coverImageFullUrl);
    });

    const changedComics: ComicBook[] = [];
    const updatedList = comics.map((c) => {
      let changed = false;
      let newCover = c.coverImage;
      let newFull = c.coverImageFull;
      let newCoverOverride = c.coverImageOverride;
      let newFullOverride = c.coverImageFullOverride;

      if (coverMap.has(c.id)) {
        newCover = coverMap.get(c.id)!;
        newCoverOverride = newCover;
        changed = true;
      }
      if (fullCoverMap.has(c.id)) {
        newFull = fullCoverMap.get(c.id)!;
        newFullOverride = newFull;
        changed = true;
      }

      if (changed) {
        const updatedComic = {
          ...c,
          coverImage: newCover,
          coverImageFull: newFull,
          coverImageOverride: newCoverOverride,
          coverImageFullOverride: newFullOverride,
          updatedAt: nowIso,
        };
        changedComics.push(updatedComic);
        return updatedComic;
      }
      return c;
    });

    setComics(updatedList);
    if (changedComics.length > 0) {
      saveLocalComicsBatchAndEnqueue(changedComics)
        .then(updateOutboxStatus)
        .then(() => triggerSync());
      saveComicsBatch(changedComics).catch(() => {});
    }
  };

  const handleApplyNoImageFallback = (noImageUrl: string) => {
    const nowIso = new Date().toISOString();
    const changedComics: ComicBook[] = [];
    const updatedList = comics.map((c) => {
      if (!c.coverImage || c.coverImage === 'NoImage.webp' || c.coverImage === 'NoImage.png' || c.coverImage.toLowerCase().includes('noimage')) {
        const updatedComic = { ...c, coverImage: noImageUrl, updatedAt: nowIso };
        changedComics.push(updatedComic);
        return updatedComic;
      }
      return c;
    });
    setComics(updatedList);
    if (changedComics.length > 0) {
      saveLocalComicsBatchAndEnqueue(changedComics)
        .then(updateOutboxStatus)
        .then(() => triggerSync());
      saveComicsBatch(changedComics).catch(() => {});
    }
  };

  const handleBatchUpdateValuations = async (updatedBatch: ComicBook[]) => {
    if (!updatedBatch || updatedBatch.length === 0) return;
    const byId = new Map(updatedBatch.map((c) => [c.id, c]));
    setComics((prev) => prev.map((c) => byId.get(c.id) || c));
    setSelectedComic((prev) => (prev && byId.has(prev.id) ? byId.get(prev.id)! : prev));

    saveLocalComicsBatchAndEnqueue(updatedBatch)
      .then(updateOutboxStatus)
      .then(() => triggerSync());
    await saveComicsBatch(updatedBatch).catch(() => {});
  };

  const seriesOverviewSummary = useMemo(
    () => getSeriesOverviewSummary(comics, seriesTotals),
    [comics, seriesTotals]
  );

  return (
    <div className="min-h-screen bg-[#F8FAFC] dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col font-sans antialiased selection:bg-slate-900 dark:selection:bg-indigo-600 selection:text-white transition-colors duration-150">
      
      {/* Navigation Header */}
      <Navbar
        activeTab={activeTab}
        setActiveTab={handleSetActiveTab}
        searchQuery={searchQuery}
        setSearchQuery={setSearchQuery}
        darkMode={darkMode}
        onToggleDarkMode={handleToggleDarkMode}
        onOpenAddModal={() => {
          setInitialScanMode(false);
          setIsAddModalOpen(true);
        }}
        onOpenScanModal={() => {
          setInitialScanMode(true);
          setIsAddModalOpen(true);
        }}
        onOpenDriveModal={() => setIsDriveModalOpen(true)}
        onOpenValuationModal={() => setIsValuationModalOpen(true)}
        onOpenStyleStudioModal={() => setIsStyleStudioModalOpen(true)}
        onOpenCommandPalette={() => setIsCommandPaletteOpen(true)}
        onOpenDataManagementModal={() => setIsDataModalOpen(true)}
        onOpenCommunityVoting={() => setIsVotingModalOpen(true)}
        onOpenAdminPortal={isAdmin ? () => setIsAdminPortalOpen(true) : undefined}
        onOpenAuthModal={() => setIsAuthModalOpen(true)}
        isAuthenticated={Boolean(firebaseUser)}
        userDisplayName={firebaseUser?.displayName || userProfile.displayName}
        userAvatarUrl={firebaseUser?.photoURL || userProfile.avatarUrl}
        totalComicsCount={totalComicsCount}
        totalThicknessUnits={totalThicknessUnits}
        fullRunsCount={seriesOverviewSummary.completeRuns}
        totalRunsCount={seriesOverviewSummary.totalKnownRuns}
        wishlistCount={wishlistCount}
        onNavigateToStats={() => {
          setStatsSubTab('series');
          handleSetActiveTab('stats');
        }}
        onOpenServerSettings={() => setIsServerModalOpen(true)}
        connectionState={syncStatus.connectionState}
        pendingSyncCount={syncStatus.pendingCount}
        onSyncNow={() => {
          void triggerSync();
        }}
      />

      {!isAuthLoading && !firebaseUser && authRequired && !isAuthBannerDismissed && (
        <div
          data-testid="guest-signin-banner"
          className="bg-indigo-50 dark:bg-indigo-950/60 border-b border-indigo-200 dark:border-indigo-900/70 py-2.5 text-xs text-indigo-950 dark:text-indigo-100 shadow-xs"
        >
          <div className="vault-container px-4 sm:px-6 lg:px-8 2xl:px-10 4xl:px-12 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="font-bold shrink-0 bg-indigo-600 text-white px-2 py-0.5 rounded text-[10px] uppercase tracking-wider">
                Guest Mode
              </span>
              <span className="leading-snug">
                <strong>Sign in to save your collection permanently.</strong> You&apos;re browsing in temporary guest mode. Sign in with Google to create your personal cloud vault and sync across devices.
              </span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  void signInWithGoogle().catch(() => {
                    setIsAuthModalOpen(true);
                  });
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-xs shadow-xs cursor-pointer transition-colors"
              >
                <LogIn className="w-3.5 h-3.5" />
                <span>Sign In with Google</span>
              </button>
              <button
                type="button"
                onClick={() => setIsAuthBannerDismissed(true)}
                aria-label="Dismiss sign-in banner"
                title="Dismiss"
                className="p-1 rounded-md text-indigo-500 hover:text-indigo-800 dark:hover:text-indigo-200 hover:bg-indigo-100 dark:hover:bg-indigo-900/60 cursor-pointer transition-colors"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      )}

      {syncToast && (
        <div className="bg-emerald-50 dark:bg-emerald-950/60 border-b border-emerald-200 dark:border-emerald-900/60 py-2 text-xs text-emerald-900 dark:text-emerald-200 shadow-xs">
          <div className="vault-container px-4 sm:px-6 lg:px-8 2xl:px-10 4xl:px-12 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <span className="font-bold shrink-0 bg-emerald-200 dark:bg-emerald-900 text-emerald-900 dark:text-emerald-200 px-2 py-0.5 rounded text-[11px]">
                Wi-Fi Sync Complete
              </span>
              <span>{syncToast}</span>
            </div>
          </div>
        </div>
      )}

      {syncStatus.connectionState === 'offline' && syncStatus.pendingCount > 0 && (
        <div className="bg-amber-50 dark:bg-amber-950/60 border-b border-amber-200 dark:border-amber-900/60 py-2 text-xs text-amber-900 dark:text-amber-200 shadow-xs">
          <div className="vault-container px-4 sm:px-6 lg:px-8 2xl:px-10 4xl:px-12 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <span className="font-bold shrink-0 bg-amber-200 dark:bg-amber-900 text-amber-900 dark:text-amber-200 px-2 py-0.5 rounded text-[11px]">
                Offline Mode Active
              </span>
              <span>
                {syncStatus.pendingCount} offline {syncStatus.pendingCount === 1 ? 'change' : 'changes'} saved locally in IndexedDB. Will auto-sync when back on home Wi-Fi.
              </span>
            </div>
            <button
              type="button"
              onClick={() => {
                void triggerSync();
              }}
              className="px-2.5 py-1 rounded-md bg-amber-600 hover:bg-amber-500 text-white font-bold text-[11px] shrink-0 cursor-pointer transition-colors"
            >
              Sync Now
            </button>
          </div>
        </div>
      )}

      {/* Main Content View Container */}
      <main className="flex-1 vault-container px-4 sm:px-6 lg:px-8 2xl:px-10 4xl:px-12 py-6 pb-24 md:pb-6">
        <AnimatePresence mode="wait">
          <motion.div
            key={activeTab}
            data-testid="tab-spring-container"
            data-motion-mode={uiStylePrefs.motionIntensity}
            initial={
              uiStylePrefs.motionIntensity === 'off'
                ? false
                : uiStylePrefs.motionIntensity === 'full'
                ? { opacity: 0, y: 32, scale: 0.94, rotate: -0.8 }
                : { opacity: 0, y: 12, scale: 0.985 }
            }
            animate={{ opacity: 1, y: 0, scale: 1, rotate: 0 }}
            exit={
              uiStylePrefs.motionIntensity === 'off'
                ? { opacity: 1 }
                : { opacity: 0, y: -12, scale: 0.985, transition: { duration: 0.1 } }
            }
            transition={
              uiStylePrefs.motionIntensity === 'off'
                ? { duration: 0 }
                : uiStylePrefs.motionIntensity === 'full'
                ? { type: 'spring', stiffness: 320, damping: 18, mass: 0.85 }
                : { type: 'spring', stiffness: 420, damping: 32, mass: 0.9 }
            }
          >
            {activeTab === 'catalog' && (
              <CollectionCatalog
                comics={comics}
                boxes={boxes}
                searchQuery={searchQuery}
                onSelectComic={setSelectedComic}
                onQuickStatusChange={handleQuickStatusChange}
                seriesTotals={seriesTotals}
                filters={catalogFilters}
                onUpdateFilters={setCatalogFilters}
                selectedSeries={catalogFilters.selectedSeries}
                onSelectSeries={(series) =>
                  setCatalogFilters((prev) => ({ ...prev, selectedSeries: series }))
                }
                onOpenGenerateWishlist={handleOpenGenerateWishlistModal}
                onAddComic={handleAddComic}
                isLoading={isLoadingCollection}
                uiStylePrefs={uiStylePrefs}
                publisherProfiles={publishers}
                onViewPublisherShowcase={handleViewPublisherInShowcase}
                eventProfiles={eventProfiles}
                isAdmin={isAdmin}
                onEventsChanged={(next) => {
                  setEventProfiles(next);
                  void saveCachedEvents(next);
                }}
                onPullComics={handlePullComics}
              />
            )}

            {activeTab === 'shopping' && (
              <WishlistShoppingList
                comics={comics}
                boxes={boxes}
                seriesTotals={seriesTotals}
                onSelectComic={setSelectedComic}
                onPurchaseComics={handlePurchaseWishlistComics}
              />
            )}

            {activeTab === 'boxes' && (
              <BoxManager
                boxes={boxes}
                comics={comics}
                eventProfiles={eventProfiles}
                onUpdateComics={handleUpdateAllComics}
                onUpdateBoxCapacity={handleUpdateBoxCapacity}
                onAddBox={handleAddBox}
                onUpdateBox={handleUpdateBox}
                onDeleteBox={handleDeleteBox}
                onSelectComic={setSelectedComic}
              />
            )}

            {activeTab === 'challenge' && (
              <React.Suspense fallback={<div className="flex items-center justify-center min-h-[300px] text-slate-400">Loading Reading Challenge...</div>}>
                <ReadingChallengeView
                  comics={inCollectionComics}
                  boxes={boxes}
                  onSelectComic={setSelectedComic}
                  onRefreshCollection={handleRefreshCollection}
                  onTriggerBurst={triggerActionBurst}
                  initialCriterion={challengePrefillCriterion}
                  onClearInitialCriterion={() => {
                    setChallengePrefillCriterion(null);
                    setChallengePrefillEvent(null);
                  }}
                  initialEventCriterion={challengePrefillEvent}
                  onClearInitialEventCriterion={() => setChallengePrefillEvent(null)}
                />
              </React.Suspense>
            )}

            {activeTab === 'stats' && (
              <React.Suspense fallback={<div className="flex items-center justify-center min-h-[300px] text-slate-400">Loading Reading Stats...</div>}>
                <ReadingStats
                  comics={comics}
                  boxes={boxes}
                  seriesTotals={seriesTotals}
                  onViewSeriesInCatalog={handleViewSeriesInCatalog}
                  onOpenGenerateWishlist={handleOpenGenerateWishlistModal}
                  onStartEventChallenge={handleStartEventChallenge}
                  onStartCreatorChallenge={handleStartCreatorChallenge}
                  onStartCharacterChallenge={handleStartCharacterChallenge}
                  initialSubTab={statsSubTab}
                  publishers={publishers}
                  initialSelectedPublisher={selectedShowcasePublisher}
                  onClearInitialSelectedPublisher={() => setSelectedShowcasePublisher(null)}
                  onViewPublisherInCatalog={handleViewPublisherInCatalog}
                  onOpenAdminPublishers={isAdmin ? handleOpenAdminPublishers : undefined}
                  eventProfiles={eventProfiles}
                  isAdmin={isAdmin}
                  onEventsChanged={(next) => {
                    setEventProfiles(next);
                    void saveCachedEvents(next);
                  }}
                />
              </React.Suspense>
            )}

            {activeTab === 'sheets' && (
              <React.Suspense fallback={<div className="flex items-center justify-center min-h-[300px] text-slate-400">Loading Importer...</div>}>
                <GoogleSheetsImporter 
                  boxes={boxes} 
                  onImportComics={handleImportComics}
                  onRefreshCollection={handleRefreshCollection}
                  onNavigateToTab={(tab) => handleSetActiveTab(tab)}
                  onOpenDataManagementModal={() => setIsDataModalOpen(true)}
                  comicsCount={comics.length}
                />
              </React.Suspense>
            )}

            {activeTab === 'database' && (
              <React.Suspense fallback={<div className="flex items-center justify-center min-h-[300px] text-slate-400">Loading Database Planner...</div>}>
                <DatabasePlanner comics={comics} boxes={boxes} seriesTotals={seriesTotals} />
              </React.Suspense>
            )}
          </motion.div>
        </AnimatePresence>
      </main>

      {/* Modals */}
      <AddAndScanModal
        isOpen={isAddModalOpen}
        onClose={() => setIsAddModalOpen(false)}
        boxes={boxes}
        existingComics={comics}
        seriesTotals={seriesTotals}
        onAddComic={handleAddComic}
        onUpdateComic={handleUpdateComic}
        initialScanMode={initialScanMode}
        onOpenGenerateWishlist={() => handleOpenGenerateWishlistModal()}
      />

      <ComicDetailModal
        comic={selectedComic}
        onClose={() => setSelectedComic(null)}
        boxes={boxes}
        onUpdateComic={handleUpdateComic}
        onDeleteComic={handleDeleteComic}
        seriesTotals={seriesTotals}
        allComics={comics}
        creatorTypes={creatorTypes}
        onViewSeriesInCatalog={handleViewSeriesInCatalog}
        onOpenGenerateWishlist={handleOpenGenerateWishlistModal}
      />

      <AuthModal
        isOpen={isAuthModalOpen}
        onClose={() => setIsAuthModalOpen(false)}
        onAuthChanged={() => {
          void refreshCollectionData(true);
          void refreshPublishers();
        }}
      />

      <React.Suspense fallback={null}>
        {isGenerateWishlistModalOpen && (
          <GenerateSeriesWishlistModal
            isOpen={isGenerateWishlistModalOpen}
            onClose={() => setIsGenerateWishlistModalOpen(false)}
            comics={comics}
            seriesTotals={seriesTotals}
            initialSeriesName={generateWishlistSeriesName}
            onBatchAddComics={handleBatchAddComics}
          />
        )}

        {isDriveModalOpen && (
          <GoogleDriveCoversModal
            isOpen={isDriveModalOpen}
            onClose={() => setIsDriveModalOpen(false)}
            comics={comics}
            onUpdateComicCover={handleUpdateComicCover}
            onUpdateComicFullCover={handleUpdateComicFullCover}
            onUpdateComicCoversBatch={handleUpdateComicCoversBatch}
            onApplyNoImageFallback={handleApplyNoImageFallback}
          />
        )}

        {isValuationModalOpen && (
          <ValuationManagerModal
            isOpen={isValuationModalOpen}
            onClose={() => setIsValuationModalOpen(false)}
            comics={comics}
            onUpdateComicsBatch={handleBatchUpdateValuations}
            onSelectComic={(comic) => {
              setIsValuationModalOpen(false);
              setSelectedComic(comic);
            }}
          />
        )}

        {isStyleStudioModalOpen && (
          <StyleStudioModal
            isOpen={isStyleStudioModalOpen}
            onClose={() => setIsStyleStudioModalOpen(false)}
            prefs={uiStylePrefs}
            onUpdatePrefs={setUiStylePrefs}
            onTriggerBurst={(burst) => triggerActionBurst(burst, true)}
            sampleComics={comics}
          />
        )}

        {isDataModalOpen && (
          <DataManagementModal
            isOpen={isDataModalOpen}
            onClose={() => setIsDataModalOpen(false)}
            comics={comics}
            onRemoveDuplicates={handleRemoveDuplicates}
            onClearAllComics={handleClearAllComics}
          />
        )}

        {isServerModalOpen && (
          <ServerSettingsModal
            isOpen={isServerModalOpen}
            onClose={() => setIsServerModalOpen(false)}
            onSaved={() => void refreshCollectionData()}
            syncStatus={syncStatus}
            onSyncNow={async (opts) => {
              await triggerSync(opts);
            }}
          />
        )}

        {isVotingModalOpen && (
          <CommunityVotingModal
            isOpen={isVotingModalOpen}
            onClose={() => setIsVotingModalOpen(false)}
            onOpenAdminPortal={isAdmin ? () => setIsAdminPortalOpen(true) : undefined}
          />
        )}

        {isCommandPaletteOpen && (
          <VaultCommandPalette
            isOpen={isCommandPaletteOpen}
            onClose={() => setIsCommandPaletteOpen(false)}
            comics={comics}
            boxes={boxes}
            activeSkin={uiStylePrefs.skin}
            darkMode={darkMode}
            onSelectComic={setSelectedComic}
            onNavigateTab={handleSetActiveTab}
            onSelectSkin={(skin) => setUiStylePrefs((prev) => ({ ...prev, skin }))}
            onToggleDarkMode={handleToggleDarkMode}
            onOpenAddModal={() => {
              setInitialScanMode(false);
              setIsAddModalOpen(true);
            }}
            onOpenScanModal={() => {
              setInitialScanMode(true);
              setIsAddModalOpen(true);
            }}
            onOpenValuationModal={() => setIsValuationModalOpen(true)}
            onOpenDriveModal={() => setIsDriveModalOpen(true)}
            onOpenStyleStudioModal={() => setIsStyleStudioModalOpen(true)}
          />
        )}

        {isAdminPortalOpen && (
          <AdminPortalModal
            isOpen={isAdminPortalOpen}
            onClose={() => {
              setIsAdminPortalOpen(false);
              setAdminInitialTab(undefined);
              setAdminInitialPublisherName(null);
            }}
            onOpenVotingModal={() => setIsVotingModalOpen(true)}
            comics={comics}
            seriesTotals={seriesTotals}
            creatorTypes={creatorTypes}
            publishers={publishers}
            initialTab={adminInitialTab}
            initialPublisherName={adminInitialPublisherName}
            onPublishersChanged={(next) => {
              setPublishers(next);
              void saveCachedPublishers(next);
            }}
            onSeriesTotalsChanged={(nextTotals) => setSeriesTotals(nextTotals)}
            onCollectionMetadataMutated={() => refreshCollectionData()}
          />
        )}
      </React.Suspense>

      <ComicActionBurstOverlay bursts={actionBursts} />

      {/* Mobile Bottom Navigation Bar (thumb navigation on Android/iOS) */}
      <MobileBottomNav
        activeTab={activeTab}
        setActiveTab={handleSetActiveTab}
        onOpenScanModal={() => {
          setInitialScanMode(true);
          setIsAddModalOpen(true);
        }}
        onOpenAddModal={() => {
          setInitialScanMode(false);
          setIsAddModalOpen(true);
        }}
        onOpenServerSettings={() => setIsServerModalOpen(true)}
        wishlistCount={wishlistCount}
        connectionState={syncStatus.connectionState}
        pendingSyncCount={syncStatus.pendingCount}
      />

      {/* Footer */}
      <footer className="bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 py-6 text-center text-xs text-slate-500 dark:text-slate-400 transition-colors">
        <div className="vault-container px-4 sm:px-6 lg:px-8 2xl:px-10 4xl:px-12 flex flex-col sm:flex-row items-center justify-between gap-3">
          <div>
            <strong className="text-slate-800 dark:text-slate-200">Comic Archive Pro</strong> • {boxes.length} Storage Box & Reading Manager
          </div>
          <div className="text-slate-400 dark:text-slate-500">
            Perspective Cover Scanner, Local OCR & Google Drive Integration
          </div>
        </div>
      </footer>

    </div>
  );
}
