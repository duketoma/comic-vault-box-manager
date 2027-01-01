import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  X,
  ShieldCheck,
  Users,
  Vote,
  FileText,
  Search,
  CheckCircle2,
  RotateCcw,
  AlertTriangle,
  HardDrive,
  RefreshCw,
  ChevronDown,
  ChevronRight,
  Layers,
  Plus,
  Trash2,
  UserCog,
  Save,
  Tag,
  Edit3,
  Check,
  Building2,
} from 'lucide-react';
import { AdminPublishersPanel } from './AdminPublishersPanel';
import { readSanitizedNumericInput } from '../utils/numericInput';
import { useBackdropClose } from '../hooks/useBackdropClose';
import {
  AdminUserSummary,
  CatalogProposal,
  ModerationAuditLog,
  adminProposalAction,
  fetchAdminAuditLogs,
  fetchAdminUsers,
  fetchProposals,
  updateAdminUser,
} from '../services/proposalClientService';
import {
  addAdminCreatorType,
  deleteAdminCreatorType,
  deleteSeriesTotal,
  fetchCreatorsList,
  renameAdminCreator,
  renameAdminCreatorType,
  saveSeriesTotals,
  updateSeriesTotal,
} from '../services/postgresService';
import {
  deleteLocalSeriesTotal,
  saveLocalSeriesTotals,
} from '../services/localDbService';
import {
  CREATOR_ROLES,
  ComicBook,
  PublisherProfile,
  SeriesIssueTotal,
  SeriesStatus,
} from '../types';
import { parseIntegerIssueNumber, isAnnualComic } from '../utils/comicSortUtils';
import { useAuth } from '../context/AuthContext';

type AdminTab = 'proposals' | 'series_totals' | 'publishers' | 'creators_roles' | 'users' | 'audit';

interface MergedSeriesEntry {
  key: string;
  id?: number | string;
  publisher: string;
  seriesName: string;
  volume: string;
  issueCount: number;
  regularIssueCount?: number;
  annualIssueCount?: number;
  status: SeriesStatus;
  isMissing: boolean;
  catalogCount: number;
  ownedCount: number;
  annualCatalogCount: number;
  highestIssue: number;
  updatedAt?: string;
}

interface CreatorSummaryRow {
  id?: number;
  firstName?: string | null;
  lastName?: string | null;
  fullName: string;
  issueCount: number;
  roles?: Array<{ roleName: string }>;
  series?: string[];
  isMultiRole?: boolean;
}

interface AdminPortalModalProps {
  isOpen: boolean;
  onClose: () => void;
  onOpenVotingModal?: () => void;
  comics?: ComicBook[];
  seriesTotals?: SeriesIssueTotal[];
  creatorTypes?: string[];
  publishers?: PublisherProfile[];
  initialTab?: AdminTab;
  initialPublisherName?: string | null;
  onPublishersChanged?: (next: PublisherProfile[]) => void;
  onSeriesTotalsChanged?: (nextTotals: SeriesIssueTotal[]) => void;
  onCollectionMetadataMutated?: () => Promise<void> | void;
}

function makeSeriesKey(seriesName: string, volume = ''): string {
  return `${seriesName.trim().toLowerCase()}||${volume.trim().toLowerCase()}`;
}

export const AdminPortalModal: React.FC<AdminPortalModalProps> = ({
  isOpen,
  onClose,
  onOpenVotingModal,
  comics = [],
  seriesTotals = [],
  creatorTypes = [],
  publishers = [],
  initialTab,
  initialPublisherName = null,
  onPublishersChanged,
  onSeriesTotalsChanged,
  onCollectionMetadataMutated,
}) => {
  const { isAdmin } = useAuth();
  const [activeTab, setActiveTab] = useState<AdminTab>(initialTab || 'proposals');

  useEffect(() => {
    if (isOpen && initialTab) {
      setActiveTab(initialTab);
    }
  }, [isOpen, initialTab]);

  // Proposals State
  const [proposals, setProposals] = useState<CatalogProposal[]>([]);
  const [proposalStatusFilter, setProposalStatusFilter] = useState<string>('all');
  const [isProposalsLoading, setIsProposalsLoading] = useState(false);

  // Users State
  const [users, setUsers] = useState<AdminUserSummary[]>([]);
  const [userSearch, setUserSearch] = useState('');
  const [isUsersLoading, setIsUsersLoading] = useState(false);

  // Audit Logs State
  const [auditLogs, setAuditLogs] = useState<ModerationAuditLog[]>([]);
  const [isLogsLoading, setIsLogsLoading] = useState(false);
  const [expandedLogId, setExpandedLogId] = useState<string | null>(null);

  // Series Totals State
  const [localSeriesTotals, setLocalSeriesTotals] = useState<SeriesIssueTotal[]>(seriesTotals);
  const [selectedPublisher, setSelectedPublisher] = useState<string>('');
  const [seriesStatusFilter, setSeriesStatusFilter] = useState<'all' | 'Ongoing' | 'Completed' | 'missing'>('all');
  const [seriesSearch, setSeriesSearch] = useState('');
  const [selectedSeriesKey, setSelectedSeriesKey] = useState<string>('');
  const [isAddingNewSeries, setIsAddingNewSeries] = useState(false);
  const [editSeriesId, setEditSeriesId] = useState<number | string | undefined>(undefined);
  const [editSeriesPublisher, setEditSeriesPublisher] = useState('');
  const [editSeriesName, setEditSeriesName] = useState('');
  const [editSeriesVolume, setEditSeriesVolume] = useState('');
  const [editSeriesIssueCount, setEditSeriesIssueCount] = useState<string>('0');
  const [editSeriesAnnualCount, setEditSeriesAnnualCount] = useState<string>('0');
  const [editSeriesStatus, setEditSeriesStatus] = useState<SeriesStatus>('Completed');
  const [editSeriesOriginalKey, setEditSeriesOriginalKey] = useState<string | null>(null);
  const [editSeriesOriginalName, setEditSeriesOriginalName] = useState('');
  const [editSeriesOriginalVolume, setEditSeriesOriginalVolume] = useState('');
  const [alsoUpdateMatchingComics, setAlsoUpdateMatchingComics] = useState(false);
  const [isSavingSeries, setIsSavingSeries] = useState(false);

  // Creators & Roles State
  const [creatorsSubTab, setCreatorsSubTab] = useState<'creators' | 'roles'>('creators');
  const [creatorsList, setCreatorsList] = useState<CreatorSummaryRow[]>([]);
  const [isCreatorsLoading, setIsCreatorsLoading] = useState(false);
  const [creatorSearch, setCreatorSearch] = useState('');
  const [renamingCreator, setRenamingCreator] = useState<string | null>(null);
  const [renameCreatorTarget, setRenameCreatorTarget] = useState('');
  const [newRoleTypeInput, setNewRoleTypeInput] = useState('');
  const [renamingRole, setRenamingRole] = useState<string | null>(null);
  const [renameRoleTarget, setRenameRoleTarget] = useState('');

  // General Error / Feedback State
  const [feedbackMessage, setFeedbackMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [busyActionId, setBusyActionId] = useState<string | null>(null);

  useEffect(() => {
    setLocalSeriesTotals(seriesTotals);
  }, [seriesTotals]);

  const loadProposals = useCallback(async () => {
    setIsProposalsLoading(true);
    try {
      const res = await fetchProposals(proposalStatusFilter);
      setProposals(res.proposals || []);
    } catch (err: any) {
      setFeedbackMessage({ type: 'error', text: err.message || 'Failed to load proposals' });
    } finally {
      setIsProposalsLoading(false);
    }
  }, [proposalStatusFilter]);

  const loadUsers = useCallback(async () => {
    setIsUsersLoading(true);
    try {
      const res = await fetchAdminUsers(userSearch);
      setUsers(res.users || []);
    } catch (err: any) {
      setFeedbackMessage({ type: 'error', text: err.message || 'Failed to load users' });
    } finally {
      setIsUsersLoading(false);
    }
  }, [userSearch]);

  const loadAuditLogs = useCallback(async () => {
    setIsLogsLoading(true);
    try {
      const res = await fetchAdminAuditLogs(100);
      setAuditLogs(res.logs || []);
    } catch (err: any) {
      setFeedbackMessage({ type: 'error', text: err.message || 'Failed to load audit logs' });
    } finally {
      setIsLogsLoading(false);
    }
  }, []);

  const loadCreators = useCallback(async () => {
    setIsCreatorsLoading(true);
    try {
      const res = await fetchCreatorsList();
      setCreatorsList(Array.isArray(res?.creators) ? res.creators : []);
    } catch (err: any) {
      setFeedbackMessage({ type: 'error', text: err.message || 'Failed to load creators list' });
    } finally {
      setIsCreatorsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!isOpen || !isAdmin) return;
    if (activeTab === 'proposals') void loadProposals();
    if (activeTab === 'users') void loadUsers();
    if (activeTab === 'audit') void loadAuditLogs();
    if (activeTab === 'creators_roles' && creatorsSubTab === 'creators') void loadCreators();
  }, [isOpen, isAdmin, activeTab, creatorsSubTab, loadProposals, loadUsers, loadAuditLogs, loadCreators]);

  // --- Series Totals Derived Data ---
  const mergedSeriesCatalog = useMemo<MergedSeriesEntry[]>(() => {
    const map = new Map<string, MergedSeriesEntry>();
    const seriesNameFallbackMap = new Map<string, MergedSeriesEntry>();

    for (const st of localSeriesTotals) {
      const sName = String(st.seriesName || '').trim();
      if (!sName) continue;
      const vol = String(st.volume ?? '').trim();
      const key = makeSeriesKey(sName, vol);
      const entry: MergedSeriesEntry = {
        key,
        id: st.id,
        publisher: String(st.publisher || 'Unknown Publisher').trim(),
        seriesName: sName,
        volume: vol,
        issueCount: Math.max(0, Number(st.issueCount) || 0),
        regularIssueCount:
          st.regularIssueCount !== undefined && st.regularIssueCount !== null
            ? Math.max(0, Number(st.regularIssueCount) || 0)
            : undefined,
        annualIssueCount:
          st.annualIssueCount !== undefined && st.annualIssueCount !== null
            ? Math.max(0, Number(st.annualIssueCount) || 0)
            : undefined,
        status: st.status === 'Ongoing' ? 'Ongoing' : 'Completed',
        isMissing: false,
        catalogCount: 0,
        ownedCount: 0,
        annualCatalogCount: 0,
        highestIssue: 0,
        updatedAt: st.updatedAt,
      };
      map.set(key, entry);
      if (!seriesNameFallbackMap.has(sName.toLowerCase())) {
        seriesNameFallbackMap.set(sName.toLowerCase(), entry);
      }
    }

    for (const c of comics) {
      const sName = String(c.seriesName || c.title || '').trim();
      if (!sName) continue;
      const vol = String(c.volume ?? '').trim();
      const exactKey = makeSeriesKey(sName, vol);
      let entry = map.get(exactKey) || seriesNameFallbackMap.get(sName.toLowerCase());
      if (!entry) {
        entry = {
          key: exactKey,
          publisher: String(c.publisher || 'Unknown Publisher').trim(),
          seriesName: sName,
          volume: vol,
          issueCount: 0,
          status: 'Ongoing',
          isMissing: true,
          catalogCount: 0,
          ownedCount: 0,
          annualCatalogCount: 0,
          highestIssue: 0,
        };
        map.set(exactKey, entry);
        seriesNameFallbackMap.set(sName.toLowerCase(), entry);
      }
      entry.catalogCount += 1;
      if (c.readingStatus !== 'Wishlist') {
        entry.ownedCount += 1;
      }
      if (isAnnualComic(c)) {
        entry.annualCatalogCount += 1;
      } else {
        const parsed = parseIntegerIssueNumber(c.issueNumber);
        if (!Number.isNaN(parsed) && parsed > entry.highestIssue) {
          entry.highestIssue = parsed;
        }
      }
    }

    return Array.from(map.values()).sort((a, b) => {
      const pubCmp = a.publisher.localeCompare(b.publisher);
      if (pubCmp !== 0) return pubCmp;
      const nameCmp = a.seriesName.localeCompare(b.seriesName);
      if (nameCmp !== 0) return nameCmp;
      return a.volume.localeCompare(b.volume);
    });
  }, [localSeriesTotals, comics]);

  const availablePublishers = useMemo(() => {
    const pubSet = new Set<string>();
    for (const entry of mergedSeriesCatalog) {
      if (entry.publisher) pubSet.add(entry.publisher);
    }
    return Array.from(pubSet).sort((a, b) => a.localeCompare(b));
  }, [mergedSeriesCatalog]);

  // Default publisher selection when opening Series Totals tab
  useEffect(() => {
    if (activeTab !== 'series_totals') return;
    if (!selectedPublisher && availablePublishers.length > 0) {
      setSelectedPublisher(availablePublishers[0]);
    }
  }, [activeTab, selectedPublisher, availablePublishers]);

  const filteredSeriesEntries = useMemo(() => {
    const q = seriesSearch.trim().toLowerCase();
    return mergedSeriesCatalog.filter((entry) => {
      if (selectedPublisher && selectedPublisher !== '__all__' && entry.publisher !== selectedPublisher) {
        return false;
      }
      if (seriesStatusFilter === 'missing' && !entry.isMissing) return false;
      if (seriesStatusFilter === 'Ongoing' && (entry.isMissing || entry.status !== 'Ongoing')) return false;
      if (seriesStatusFilter === 'Completed' && (entry.isMissing || entry.status !== 'Completed')) return false;
      if (q) {
        const hay = `${entry.seriesName} ${entry.publisher} ${entry.volume}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [mergedSeriesCatalog, selectedPublisher, seriesStatusFilter, seriesSearch]);

  const seriesTabStats = useMemo(() => {
    let ongoing = 0;
    let completed = 0;
    let missing = 0;
    for (const e of mergedSeriesCatalog) {
      if (selectedPublisher && selectedPublisher !== '__all__' && e.publisher !== selectedPublisher) continue;
      if (e.isMissing) missing++;
      else if (e.status === 'Ongoing') ongoing++;
      else completed++;
    }
    return { total: ongoing + completed + missing, ongoing, completed, missing };
  }, [mergedSeriesCatalog, selectedPublisher]);

  const selectedSeriesEntry = useMemo(
    () => mergedSeriesCatalog.find((e) => e.key === selectedSeriesKey) || null,
    [mergedSeriesCatalog, selectedSeriesKey]
  );

  const loadEntryIntoEditor = useCallback((entry: MergedSeriesEntry) => {
    setIsAddingNewSeries(false);
    setSelectedSeriesKey(entry.key);
    setEditSeriesId(entry.id);
    setEditSeriesPublisher(entry.publisher);
    setEditSeriesName(entry.seriesName);
    setEditSeriesVolume(entry.volume);
    if (entry.regularIssueCount !== undefined) {
      setEditSeriesIssueCount(String(entry.regularIssueCount));
      setEditSeriesAnnualCount(String(entry.annualIssueCount ?? 0));
    } else if (entry.isMissing) {
      setEditSeriesIssueCount(String(Math.max(entry.highestIssue, Math.max(0, entry.catalogCount - entry.annualCatalogCount))));
      setEditSeriesAnnualCount(String(entry.annualCatalogCount));
    } else {
      const inferredAnnuals = Math.min(entry.issueCount, entry.annualCatalogCount);
      setEditSeriesAnnualCount(String(inferredAnnuals));
      setEditSeriesIssueCount(String(Math.max(0, entry.issueCount - inferredAnnuals)));
    }
    setEditSeriesStatus(entry.isMissing ? 'Ongoing' : entry.status);
    setEditSeriesOriginalKey(entry.isMissing ? null : entry.key);
    setEditSeriesOriginalName(entry.seriesName);
    setEditSeriesOriginalVolume(entry.volume);
    setAlsoUpdateMatchingComics(false);
  }, []);

  const startNewSeriesEntry = () => {
    setIsAddingNewSeries(true);
    setSelectedSeriesKey('');
    setEditSeriesId(undefined);
    setEditSeriesPublisher(
      selectedPublisher && selectedPublisher !== '__all__' ? selectedPublisher : availablePublishers[0] || ''
    );
    setEditSeriesName('');
    setEditSeriesVolume('1');
    setEditSeriesIssueCount('1');
    setEditSeriesAnnualCount('0');
    setEditSeriesStatus('Ongoing');
    setEditSeriesOriginalKey(null);
    setEditSeriesOriginalName('');
    setEditSeriesOriginalVolume('');
    setAlsoUpdateMatchingComics(false);
  };

  // --- Creators & Roles Derived Data ---
  const filteredCreators = useMemo(() => {
    const q = creatorSearch.trim().toLowerCase();
    if (!q) return creatorsList;
    return creatorsList.filter((c) => {
      const nameMatch = (c.fullName || '').toLowerCase().includes(q);
      const roleMatch = c.roles?.some((r) => (r.roleName || '').toLowerCase().includes(q));
      return nameMatch || roleMatch;
    });
  }, [creatorsList, creatorSearch]);

  const allCreatorNames = useMemo(() => {
    return Array.from(new Set(creatorsList.map((c) => c.fullName).filter(Boolean))).sort((a, b) =>
      a.localeCompare(b)
    );
  }, [creatorsList]);

  const roleUsageRows = useMemo(() => {
    const map = new Map<string, { roleName: string; usageCount: number; isBaseline: boolean; isInDb: boolean }>();
    const baselineSet = new Set(CREATOR_ROLES.map((r) => r.toLowerCase()));
    const dbSet = new Set(creatorTypes.map((r) => r.toLowerCase()));

    for (const r of CREATOR_ROLES) {
      map.set(r.toLowerCase(), {
        roleName: r,
        usageCount: 0,
        isBaseline: true,
        isInDb: dbSet.has(r.toLowerCase()),
      });
    }
    for (const r of creatorTypes) {
      const clean = String(r || '').trim();
      if (!clean) continue;
      if (!map.has(clean.toLowerCase())) {
        map.set(clean.toLowerCase(), {
          roleName: clean,
          usageCount: 0,
          isBaseline: baselineSet.has(clean.toLowerCase()),
          isInDb: true,
        });
      }
    }
    for (const c of comics) {
      if (!Array.isArray(c.creatorContributions)) continue;
      for (const cc of c.creatorContributions) {
        const clean = String(cc?.roleName || '').trim();
        if (!clean) continue;
        const k = clean.toLowerCase();
        const existing = map.get(k);
        if (existing) {
          existing.usageCount += 1;
        } else {
          map.set(k, {
            roleName: clean,
            usageCount: 1,
            isBaseline: false,
            isInDb: false,
          });
        }
      }
    }

    return Array.from(map.values()).sort((a, b) => {
      if (b.usageCount !== a.usageCount) return b.usageCount - a.usageCount;
      return a.roleName.localeCompare(b.roleName);
    });
  }, [creatorTypes, comics]);

  const backdropClose = useBackdropClose(onClose);

  if (!isOpen) return null;

  if (!isAdmin) {
    return (
      <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex justify-center items-center p-4">
        <div className="bg-white dark:bg-slate-900 p-6 rounded-2xl max-w-md w-full text-center space-y-3 border border-slate-200 dark:border-slate-800">
          <AlertTriangle className="w-10 h-10 text-rose-500 mx-auto" />
          <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">Access Denied</h3>
          <p className="text-xs text-slate-500">This portal requires Administrator credentials.</p>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 bg-slate-200 dark:bg-slate-800 rounded-lg text-xs font-bold cursor-pointer"
          >
            Close
          </button>
        </div>
      </div>
    );
  }

  const handleProposalAction = async (
    proposalId: string,
    action: 'approve' | 'reject' | 'veto' | 'rollback',
    notes?: string
  ) => {
    setBusyActionId(proposalId);
    setFeedbackMessage(null);
    try {
      const res = await adminProposalAction(proposalId, action, notes);
      setProposals((prev) =>
        prev.map((p) => (p.id === proposalId ? { ...p, ...res.proposal } : p))
      );
      setFeedbackMessage({
        type: 'success',
        text: `Proposal ${proposalId.slice(0, 8)} successfully ${action}d!`,
      });
    } catch (err: any) {
      setFeedbackMessage({ type: 'error', text: err.message || `Failed to ${action} proposal.` });
    } finally {
      setBusyActionId(null);
    }
  };

  const handleUpdateUser = async (
    uid: string,
    updates: { vipTier?: 'free' | 'collector' | 'archivist'; isBannedFromProposals?: boolean }
  ) => {
    setBusyActionId(uid);
    setFeedbackMessage(null);
    try {
      const res = await updateAdminUser(uid, updates);
      setUsers((prev) => prev.map((u) => (u.uid === uid ? { ...u, ...res.user } : u)));
      setFeedbackMessage({
        type: 'success',
        text: `User ${res.user.displayName || res.user.email || uid} updated successfully!`,
      });
    } catch (err: any) {
      setFeedbackMessage({ type: 'error', text: err.message || 'Failed to update user.' });
    } finally {
      setBusyActionId(null);
    }
  };

  const handleSaveSeriesEntry = async () => {
    const cleanPublisher = editSeriesPublisher.trim() || 'Unknown Publisher';
    const cleanSeriesName = editSeriesName.trim();
    const cleanVolume = editSeriesVolume.trim();
    const cleanRegularCount = Math.max(0, Math.floor(Number(editSeriesIssueCount) || 0));
    const cleanAnnualCount = Math.max(0, Math.floor(Number(editSeriesAnnualCount) || 0));
    const cleanTotalCount = cleanRegularCount + cleanAnnualCount;

    if (!cleanSeriesName) {
      setFeedbackMessage({ type: 'error', text: 'Series name is required.' });
      return;
    }

    setIsSavingSeries(true);
    setFeedbackMessage(null);
    try {
      const shouldUsePut =
        Boolean(editSeriesOriginalKey) ||
        (alsoUpdateMatchingComics &&
          Boolean(editSeriesOriginalName) &&
          editSeriesOriginalName.toLowerCase() !== cleanSeriesName.toLowerCase());

      let savedRow: SeriesIssueTotal;
      let comicsUpdated = 0;

      if (shouldUsePut) {
        const res = await updateSeriesTotal(editSeriesId ?? 'by-key', {
          publisher: cleanPublisher,
          seriesName: cleanSeriesName,
          volume: cleanVolume,
          issueCount: cleanTotalCount,
          regularIssueCount: cleanRegularCount,
          annualIssueCount: cleanAnnualCount,
          status: editSeriesStatus,
          originalSeriesName: editSeriesOriginalName || undefined,
          originalVolume: editSeriesOriginalVolume,
          updateMatchingComics: alsoUpdateMatchingComics,
        });
        savedRow = res?.seriesTotal || {
          id: editSeriesId,
          publisher: cleanPublisher,
          seriesName: cleanSeriesName,
          volume: cleanVolume,
          issueCount: cleanTotalCount,
          regularIssueCount: cleanRegularCount,
          annualIssueCount: cleanAnnualCount,
          status: editSeriesStatus,
          updatedAt: new Date().toISOString(),
        };
        comicsUpdated = Number(res?.comicsUpdated || 0);
      } else {
        const payload: SeriesIssueTotal = {
          id: editSeriesId,
          publisher: cleanPublisher,
          seriesName: cleanSeriesName,
          volume: cleanVolume,
          issueCount: cleanTotalCount,
          regularIssueCount: cleanRegularCount,
          annualIssueCount: cleanAnnualCount,
          status: editSeriesStatus,
          updatedAt: new Date().toISOString(),
        };
        const res = await saveSeriesTotals([payload]);
        savedRow = res?.seriesTotals?.[0] || payload;
      }

      const newKey = makeSeriesKey(savedRow.seriesName, savedRow.volume || '');
      const origKey =
        editSeriesOriginalKey ||
        (editSeriesOriginalName ? makeSeriesKey(editSeriesOriginalName, editSeriesOriginalVolume) : null);

      if (origKey && origKey !== newKey && editSeriesOriginalName) {
        await deleteLocalSeriesTotal({
          seriesName: editSeriesOriginalName,
          volume: editSeriesOriginalVolume,
        });
      }

      const nextTotals = localSeriesTotals.filter((item) => {
        const itemKey = makeSeriesKey(item.seriesName, item.volume || '');
        return itemKey !== newKey && (!origKey || itemKey !== origKey);
      });
      nextTotals.push(savedRow);
      nextTotals.sort((a, b) => a.seriesName.localeCompare(b.seriesName));

      setLocalSeriesTotals(nextTotals);
      void saveLocalSeriesTotals([savedRow], false);
      onSeriesTotalsChanged?.(nextTotals);

      if (comicsUpdated > 0) {
        await onCollectionMetadataMutated?.();
      }

      setIsAddingNewSeries(false);
      setSelectedPublisher(cleanPublisher);
      setSelectedSeriesKey(newKey);
      setEditSeriesId(savedRow.id);
      setEditSeriesOriginalKey(newKey);
      setEditSeriesOriginalName(savedRow.seriesName);
      setEditSeriesOriginalVolume(savedRow.volume || '');
      setAlsoUpdateMatchingComics(false);
      setFeedbackMessage({
        type: 'success',
        text: `Saved "${cleanSeriesName}" (${
          cleanAnnualCount > 0
            ? `${cleanRegularCount} regular + ${cleanAnnualCount} annual${cleanAnnualCount === 1 ? '' : 's'} = ${cleanTotalCount} total`
            : `${cleanTotalCount} issues`
        }, ${editSeriesStatus})${
          comicsUpdated > 0 ? ` and updated ${comicsUpdated} comic${comicsUpdated === 1 ? '' : 's'}` : ''
        }.`,
      });
    } catch (err: any) {
      setFeedbackMessage({ type: 'error', text: err.message || 'Failed to save series total.' });
    } finally {
      setIsSavingSeries(false);
    }
  };

  const handleDeleteSeriesEntry = async () => {
    if (!editSeriesName.trim()) return;
    if (!window.confirm(`Delete series total entry for "${editSeriesName}"?`)) return;

    setIsSavingSeries(true);
    setFeedbackMessage(null);
    try {
      await deleteSeriesTotal(editSeriesId ?? 'by-key', {
        seriesName: editSeriesName.trim(),
        volume: editSeriesVolume.trim(),
      });
      await deleteLocalSeriesTotal({
        seriesName: editSeriesName.trim(),
        volume: editSeriesVolume.trim(),
      });

      const targetKey = makeSeriesKey(editSeriesName, editSeriesVolume);
      const nextTotals = localSeriesTotals.filter(
        (item) => makeSeriesKey(item.seriesName, item.volume || '') !== targetKey
      );
      setLocalSeriesTotals(nextTotals);
      onSeriesTotalsChanged?.(nextTotals);
      setSelectedSeriesKey('');
      setEditSeriesId(undefined);
      setEditSeriesOriginalKey(null);
      setFeedbackMessage({
        type: 'success',
        text: `Deleted series total for "${editSeriesName}".`,
      });
    } catch (err: any) {
      setFeedbackMessage({ type: 'error', text: err.message || 'Failed to delete series total.' });
    } finally {
      setIsSavingSeries(false);
    }
  };

  const handleConfirmCreatorRename = async (fromName: string) => {
    const toName = renameCreatorTarget.trim();
    if (!toName) {
      setFeedbackMessage({ type: 'error', text: 'Target creator name cannot be empty.' });
      return;
    }
    setBusyActionId(`creator:${fromName}`);
    setFeedbackMessage(null);
    try {
      const res = await renameAdminCreator(fromName, toName);
      setRenamingCreator(null);
      setRenameCreatorTarget('');
      await loadCreators();
      await onCollectionMetadataMutated?.();
      setFeedbackMessage({
        type: 'success',
        text: `Renamed/merged "${fromName}" → "${toName}" (${res.comicsUpdated} comic${res.comicsUpdated === 1 ? '' : 's'} updated).`,
      });
    } catch (err: any) {
      setFeedbackMessage({ type: 'error', text: err.message || 'Failed to rename creator.' });
    } finally {
      setBusyActionId(null);
    }
  };

  const handleAddRoleType = async () => {
    const clean = newRoleTypeInput.trim();
    if (!clean) return;
    setBusyActionId('add-role-type');
    setFeedbackMessage(null);
    try {
      await addAdminCreatorType(clean);
      setNewRoleTypeInput('');
      await onCollectionMetadataMutated?.();
      setFeedbackMessage({
        type: 'success',
        text: `Added canonical creator role "${clean}".`,
      });
    } catch (err: any) {
      setFeedbackMessage({ type: 'error', text: err.message || 'Failed to add creator role type.' });
    } finally {
      setBusyActionId(null);
    }
  };

  const handleConfirmRoleRename = async (fromType: string) => {
    const toType = renameRoleTarget.trim();
    if (!toType) {
      setFeedbackMessage({ type: 'error', text: 'Target role name cannot be empty.' });
      return;
    }
    setBusyActionId(`role:${fromType}`);
    setFeedbackMessage(null);
    try {
      const res = await renameAdminCreatorType(fromType, toType);
      setRenamingRole(null);
      setRenameRoleTarget('');
      await onCollectionMetadataMutated?.();
      setFeedbackMessage({
        type: 'success',
        text: `Renamed/merged role "${fromType}" → "${toType}" (${res.comicsUpdated} comic${res.comicsUpdated === 1 ? '' : 's'} updated).`,
      });
    } catch (err: any) {
      setFeedbackMessage({ type: 'error', text: err.message || 'Failed to rename role type.' });
    } finally {
      setBusyActionId(null);
    }
  };

  const handleDeleteRoleType = async (typeName: string) => {
    if (!window.confirm(`Remove canonical role type "${typeName}"?`)) return;
    setBusyActionId(`role-del:${typeName}`);
    setFeedbackMessage(null);
    try {
      await deleteAdminCreatorType(typeName);
      await onCollectionMetadataMutated?.();
      setFeedbackMessage({
        type: 'success',
        text: `Removed role type "${typeName}".`,
      });
    } catch (err: any) {
      setFeedbackMessage({ type: 'error', text: err.message || 'Failed to delete role type.' });
    } finally {
      setBusyActionId(null);
    }
  };

  return (
    <div
      {...backdropClose}
      className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex justify-center items-center p-2 sm:p-4 overflow-y-auto"
    >
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 w-full max-w-5xl 2xl:max-w-6xl 4xl:max-w-7xl max-h-[92vh] rounded-2xl shadow-2xl flex flex-col overflow-hidden my-auto">

        {/* Header Bar */}
        <div className="flex items-center justify-between px-4 sm:px-6 py-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/80 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-indigo-500/10 text-indigo-500 border border-indigo-500/20">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2 leading-none">
                <span>Creator Admin Moderation Portal</span>
                <span className="text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-full bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800">
                  Super Admin
                </span>
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                Manage proposals, series issue totals, creators & roles, user VIP tiers, and audit logs.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {onOpenVotingModal && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenVotingModal();
                }}
                className="px-2.5 py-1.5 text-xs font-semibold rounded-lg bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800 flex items-center gap-1.5 transition-colors cursor-pointer"
                title="Switch to Community Voting Modal"
              >
                <Vote className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Voting Feed</span>
              </button>
            )}

            <button
              type="button"
              onClick={onClose}
              className="text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
              title="Close modal"
              aria-label="Close"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Tab Navigation */}
        <div className="px-4 sm:px-6 bg-slate-100/70 dark:bg-slate-800/40 border-b border-slate-200 dark:border-slate-800 flex items-center gap-2 overflow-x-auto scrollbar-none shrink-0">
          {([
            { id: 'proposals', label: 'Community Proposals', icon: Vote },
            { id: 'series_totals', label: 'Series Totals', icon: Layers },
            { id: 'publishers', label: 'Publishers', icon: Building2 },
            { id: 'creators_roles', label: 'Creators & Roles', icon: UserCog },
            { id: 'users', label: 'User Management', icon: Users },
            { id: 'audit', label: 'Audit Trail & Rollback', icon: FileText },
          ] as const).map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                data-testid={`admin-tab-${tab.id}`}
                onClick={() => {
                  setActiveTab(tab.id);
                  setFeedbackMessage(null);
                }}
                className={`py-2.5 px-3 border-b-2 text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                  isActive
                    ? 'border-indigo-600 text-indigo-600 dark:text-indigo-400'
                    : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {/* Feedback Alert Banner */}
        {feedbackMessage && (
          <div
            className={`px-4 sm:px-6 py-2 border-b text-xs flex items-center justify-between shrink-0 ${
              feedbackMessage.type === 'success'
                ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-200 border-emerald-200 dark:border-emerald-800'
                : 'bg-rose-50 dark:bg-rose-950/50 text-rose-800 dark:text-rose-200 border-rose-200 dark:border-rose-800'
            }`}
          >
            <span className="font-medium flex items-center gap-1.5">
              {feedbackMessage.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
              ) : (
                <AlertTriangle className="w-4 h-4 text-rose-500 shrink-0" />
              )}
              {feedbackMessage.text}
            </span>
            <button
              type="button"
              onClick={() => setFeedbackMessage(null)}
              className="text-xs font-bold opacity-75 hover:opacity-100 cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Main Tab Content */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6">

          {/* TAB: Publishers */}
          {activeTab === 'publishers' && (
            <AdminPublishersPanel
              publishers={publishers}
              comics={comics}
              seriesTotals={seriesTotals}
              initialPublisherName={initialPublisherName}
              onPublishersChanged={(next) => onPublishersChanged?.(next)}
              onFeedback={setFeedbackMessage}
            />
          )}

          {/* TAB 1: Proposals Moderation */}
          {activeTab === 'proposals' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <span className="text-xs text-slate-500 font-medium">Status:</span>
                  <select
                    value={proposalStatusFilter}
                    onChange={(e) => setProposalStatusFilter(e.target.value)}
                    className="text-xs px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-200"
                  >
                    <option value="all">All Statuses</option>
                    <option value="pending">Pending Active</option>
                    <option value="approved">Approved</option>
                    <option value="vetoed">Vetoed</option>
                    <option value="rejected">Rejected / Expired</option>
                    <option value="rolled_back">Rolled Back</option>
                  </select>
                  <button
                    type="button"
                    onClick={() => void loadProposals()}
                    className="p-1 rounded text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer"
                    aria-label="Refresh proposals"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${isProposalsLoading ? 'animate-spin' : ''}`} />
                  </button>
                </div>
                <span className="text-xs text-slate-400">
                  {proposals.length} proposal{proposals.length === 1 ? '' : 's'}
                </span>
              </div>

              {isProposalsLoading && proposals.length === 0 ? (
                <div className="py-16 text-center text-slate-400 text-xs">
                  <RefreshCw className="w-5 h-5 animate-spin mx-auto mb-2 text-indigo-500" />
                  Loading proposals...
                </div>
              ) : proposals.length === 0 ? (
                <div className="py-12 text-center text-slate-400 text-xs border border-dashed rounded-xl">
                  No proposals found matching this filter.
                </div>
              ) : (
                <div className="space-y-3">
                  {proposals.map((p) => {
                    const isBusy = busyActionId === p.id;
                    return (
                      <div
                        key={p.id}
                        className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/40 space-y-2.5"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded-full bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-300">
                              {p.proposalType}
                            </span>
                            <span className="text-xs font-bold text-slate-900 dark:text-slate-100">
                              {p.masterSnapshot?.title || p.proposedChanges?.fields?.title || 'Proposal'} #{p.masterSnapshot?.issueNumber || p.proposedChanges?.fields?.issueNumber || '1'}
                            </span>
                            <span className="text-xs text-slate-400">by {p.proposerDisplayName}</span>
                          </div>

                          <div className="flex items-center gap-2">
                            <span
                              className={`text-[10px] font-bold px-2 py-0.5 rounded-full capitalize ${
                                p.status === 'approved'
                                  ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                                  : p.status === 'vetoed'
                                  ? 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300'
                                  : p.status === 'rolled_back'
                                  ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                                  : 'bg-indigo-100 text-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-300'
                              }`}
                            >
                              {p.status}
                            </span>

                            <span className="text-xs font-semibold text-slate-500">
                              Net: <strong>{p.netVotes}</strong> (+{p.upvotesCount} / -{p.downvotesCount})
                            </span>
                          </div>
                        </div>

                        {p.reason && (
                          <p className="text-xs text-slate-600 dark:text-slate-300 italic">
                            &ldquo;{p.reason}&rdquo;
                          </p>
                        )}

                        <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-700/60">
                          {p.status === 'pending' && (
                            <>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => handleProposalAction(p.id, 'approve')}
                                className="px-3 py-1 rounded-lg text-xs font-bold bg-emerald-600 hover:bg-emerald-500 text-white transition-colors cursor-pointer"
                              >
                                {isBusy ? 'Processing...' : 'Instant Approve'}
                              </button>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => handleProposalAction(p.id, 'veto', 'Admin Veto via Portal')}
                                className="px-3 py-1 rounded-lg text-xs font-bold bg-rose-600 hover:bg-rose-500 text-white transition-colors cursor-pointer"
                              >
                                {isBusy ? 'Processing...' : 'Veto & Purge Staging'}
                              </button>
                            </>
                          )}

                          {p.status === 'approved' && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleProposalAction(p.id, 'rollback', 'Rolled back via Admin Portal')}
                              className="px-3 py-1 rounded-lg text-xs font-bold bg-amber-600 hover:bg-amber-500 text-white transition-colors cursor-pointer flex items-center gap-1"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                              <span>Rollback Changes</span>
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* TAB 2: Series Totals Management (Publisher -> Series) */}
          {activeTab === 'series_totals' && (
            <div className="space-y-4">
              {/* Step 1: Publisher Selector & Filters */}
              <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 space-y-3">
                <div className="flex flex-wrap items-end justify-between gap-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 flex-1 min-w-[260px]">
                    <div>
                      <label
                        htmlFor="admin-series-publisher-select"
                        className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1"
                      >
                        1. Select Publisher
                      </label>
                      <select
                        id="admin-series-publisher-select"
                        data-testid="admin-series-publisher-select"
                        value={selectedPublisher}
                        onChange={(e) => {
                          setSelectedPublisher(e.target.value);
                          setSelectedSeriesKey('');
                          setIsAddingNewSeries(false);
                        }}
                        className="w-full text-xs px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 font-semibold"
                      >
                        <option value="__all__">All Publishers ({availablePublishers.length})</option>
                        {availablePublishers.map((pub) => (
                          <option key={pub} value={pub}>
                            {pub}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label
                        htmlFor="admin-series-select"
                        className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1"
                      >
                        2. Select Series ({filteredSeriesEntries.length})
                      </label>
                      <select
                        id="admin-series-select"
                        data-testid="admin-series-select"
                        value={selectedSeriesKey}
                        onChange={(e) => {
                          const entry = mergedSeriesCatalog.find((item) => item.key === e.target.value);
                          if (entry) loadEntryIntoEditor(entry);
                          else setSelectedSeriesKey('');
                        }}
                        className="w-full text-xs px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 font-semibold"
                      >
                        <option value="">Choose a series to edit...</option>
                        {filteredSeriesEntries.map((entry) => (
                          <option key={entry.key} value={entry.key}>
                            {entry.seriesName}
                            {entry.volume ? ` (Vol. ${entry.volume})` : ''}
                            {' — '}
                            {entry.isMissing
                              ? 'Missing Total'
                              : entry.regularIssueCount !== undefined && (entry.annualIssueCount ?? 0) > 0
                              ? `${entry.regularIssueCount} reg + ${entry.annualIssueCount} ann (${entry.issueCount}) • ${entry.status}`
                              : `${entry.issueCount} issues • ${entry.status}`}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <button
                    type="button"
                    data-testid="admin-add-series-btn"
                    onClick={startNewSeriesEntry}
                    className="px-3.5 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold flex items-center gap-1.5 shadow-xs cursor-pointer shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add New Series</span>
                  </button>
                </div>

                {/* Status Filter Pills + Search */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200/70 dark:border-slate-700/60">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {([
                      { id: 'all', label: `All (${seriesTabStats.total})` },
                      { id: 'Ongoing', label: `Ongoing (${seriesTabStats.ongoing})` },
                      { id: 'Completed', label: `Completed (${seriesTabStats.completed})` },
                      { id: 'missing', label: `Missing Total (${seriesTabStats.missing})` },
                    ] as const).map((pill) => (
                      <button
                        key={pill.id}
                        type="button"
                        onClick={() => setSeriesStatusFilter(pill.id)}
                        className={`px-2.5 py-1 rounded-full text-[11px] font-bold transition-colors cursor-pointer ${
                          seriesStatusFilter === pill.id
                            ? pill.id === 'Ongoing'
                              ? 'bg-sky-600 text-white'
                              : pill.id === 'missing'
                                ? 'bg-amber-600 text-white'
                                : 'bg-indigo-600 text-white'
                            : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                        }`}
                      >
                        {pill.label}
                      </button>
                    ))}
                  </div>

                  <div className="relative min-w-[200px] flex-1 max-w-xs">
                    <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
                    <input
                      type="text"
                      value={seriesSearch}
                      onChange={(e) => setSeriesSearch(e.target.value)}
                      placeholder="Filter series names..."
                      className="w-full text-xs pl-8 pr-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100"
                    />
                  </div>
                </div>
              </div>

              {/* Step 2 & 3: Split List + Series Editor */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                {/* Series List */}
                <div className="lg:col-span-6 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden bg-white dark:bg-slate-900 max-h-[380px] overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredSeriesEntries.length === 0 ? (
                    <div className="p-8 text-center text-xs text-slate-400">
                      No series found matching the selected publisher and filters.
                    </div>
                  ) : (
                    filteredSeriesEntries.map((entry) => {
                      const isSelected = !isAddingNewSeries && selectedSeriesKey === entry.key;
                      return (
                        <button
                          key={entry.key}
                          type="button"
                          onClick={() => loadEntryIntoEditor(entry)}
                          className={`w-full text-left px-3.5 py-2.5 flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                            isSelected
                              ? 'bg-indigo-50 dark:bg-indigo-950/50'
                              : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                              {entry.seriesName}
                              {entry.volume ? <span className="text-slate-500 font-semibold"> (Vol. {entry.volume})</span> : null}
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-2 mt-0.5">
                              <span>{entry.publisher}</span>
                              {entry.catalogCount > 0 && (
                                <span className="text-indigo-600 dark:text-indigo-400 font-medium">
                                  {entry.ownedCount} owned / {entry.catalogCount} tracked
                                </span>
                              )}
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            {entry.isMissing ? (
                              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800">
                                Missing Total
                              </span>
                            ) : (
                              <>
                                <span className="text-xs font-extrabold text-slate-800 dark:text-slate-200">
                                  {entry.issueCount}
                                  {entry.regularIssueCount !== undefined && (entry.annualIssueCount ?? 0) > 0 && (
                                    <span className="text-[10px] font-semibold text-violet-600 dark:text-violet-400 ml-1">
                                      ({entry.regularIssueCount}+{entry.annualIssueCount}A)
                                    </span>
                                  )}
                                </span>
                                <span
                                  className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                                    entry.status === 'Ongoing'
                                      ? 'bg-sky-100 dark:bg-sky-950/60 text-sky-800 dark:text-sky-300'
                                      : 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300'
                                  }`}
                                >
                                  {entry.status}
                                </span>
                              </>
                            )}
                          </div>
                        </button>
                      );
                    })
                  )}
                </div>

                {/* Editor Panel */}
                <div className="lg:col-span-6 p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/40 space-y-4">
                  {!isAddingNewSeries && !selectedSeriesEntry ? (
                    <div className="h-full min-h-[240px] flex flex-col items-center justify-center text-center text-slate-400 space-y-2">
                      <Layers className="w-8 h-8 opacity-40" />
                      <p className="text-xs font-semibold">Select a publisher and series to update its printed issue total</p>
                      <p className="text-[11px] max-w-xs">
                        Or click <strong>Add New Series</strong> to register a new ongoing or completed run.
                      </p>
                    </div>
                  ) : (
                    <>
                      <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-200 dark:border-slate-700/70">
                        <div>
                          <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                            {isAddingNewSeries
                              ? 'Add New Series Total'
                              : selectedSeriesEntry?.isMissing
                                ? 'Set Missing Series Total'
                                : 'Update Series Total'}
                          </h3>
                          {selectedSeriesEntry && (
                            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                              {selectedSeriesEntry.ownedCount} owned • {selectedSeriesEntry.catalogCount} in catalog
                              {selectedSeriesEntry.highestIssue > 0 ? ` • Highest issue #${selectedSeriesEntry.highestIssue}` : ''}
                            </p>
                          )}
                        </div>
                        {editSeriesOriginalKey && (
                          <span
                            className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                              editSeriesStatus === 'Ongoing'
                                ? 'bg-sky-100 dark:bg-sky-950/60 text-sky-800 dark:text-sky-300'
                                : 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300'
                            }`}
                          >
                            {editSeriesStatus}
                          </span>
                        )}
                      </div>

                      <div className="space-y-3">
                        <div>
                          <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                            Publisher
                          </label>
                          <input
                            type="text"
                            list="admin-publisher-datalist"
                            value={editSeriesPublisher}
                            onChange={(e) => setEditSeriesPublisher(e.target.value)}
                            placeholder="e.g. Marvel Comics"
                            className="w-full text-xs px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                          />
                          <datalist id="admin-publisher-datalist">
                            {availablePublishers.map((p) => (
                              <option key={p} value={p} />
                            ))}
                          </datalist>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                          <div className="sm:col-span-2">
                            <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                              Series Name
                            </label>
                            <input
                              data-testid="admin-series-name-input"
                              type="text"
                              value={editSeriesName}
                              onChange={(e) => setEditSeriesName(e.target.value)}
                              placeholder="e.g. The Flash (Vol. 5) (2016 - 2023)"
                              className="w-full text-xs px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 font-semibold"
                            />
                          </div>

                          <div>
                            <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                              Volume
                            </label>
                            <input
                              data-testid="admin-series-volume-input"
                              type="text"
                              value={editSeriesVolume}
                              onChange={(e) => setEditSeriesVolume(e.target.value)}
                              placeholder="e.g. 1"
                              className="w-full text-xs px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                            />
                          </div>
                        </div>

                        {!isAddingNewSeries &&
                          editSeriesOriginalName &&
                          editSeriesName.trim() &&
                          editSeriesName.trim().toLowerCase() !== editSeriesOriginalName.trim().toLowerCase() &&
                          (selectedSeriesEntry?.catalogCount || 0) > 0 && (
                            <label className="flex items-start gap-2 p-2.5 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/70 text-[11px] text-amber-900 dark:text-amber-200 cursor-pointer">
                              <input
                                type="checkbox"
                                data-testid="admin-series-update-comics-checkbox"
                                checked={alsoUpdateMatchingComics}
                                onChange={(e) => setAlsoUpdateMatchingComics(e.target.checked)}
                                className="mt-0.5 rounded border-amber-400 text-amber-600"
                              />
                              <span>
                                Also update series name on{' '}
                                <strong>{selectedSeriesEntry?.catalogCount}</strong> matching comic
                                {selectedSeriesEntry?.catalogCount === 1 ? '' : 's'} in collection
                              </span>
                            </label>
                          )}

                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                          <div>
                            <label
                              htmlFor="admin-series-issue-count"
                              className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1"
                            >
                              Regular Issues
                            </label>
                            <div className="flex items-center gap-1.5">
                              <input
                                id="admin-series-issue-count"
                                data-testid="admin-series-issue-count"
                                type="number"
                                min={0}
                                value={editSeriesIssueCount}
                                onChange={(e) => setEditSeriesIssueCount(readSanitizedNumericInput(e))}
                                onBlur={() => setEditSeriesIssueCount((prev) => String(Math.max(0, Math.floor(Number(prev) || 0))))}
                                className="w-full text-xs px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 font-extrabold"
                              />
                              <button
                                type="button"
                                onClick={() => setEditSeriesIssueCount((prev) => String(Math.max(0, Math.floor(Number(prev) || 0)) + 1))}
                                className="px-2 py-2 rounded-lg bg-slate-200 dark:bg-slate-700 hover:bg-slate-300 dark:hover:bg-slate-600 text-xs font-bold text-slate-800 dark:text-slate-100 cursor-pointer shrink-0"
                                title="Increment regular issues by 1"
                              >
                                +1
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditSeriesIssueCount((prev) => String(Math.max(0, Math.floor(Number(prev) || 0)) + 5))}
                                className="px-2 py-2 rounded-lg bg-slate-200 dark:bg-slate-700 hover:bg-slate-300 dark:hover:bg-slate-600 text-xs font-bold text-slate-800 dark:text-slate-100 cursor-pointer shrink-0"
                                title="Increment regular issues by 5"
                              >
                                +5
                              </button>
                            </div>
                          </div>

                          <div>
                            <label
                              htmlFor="admin-series-annual-count"
                              className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1"
                            >
                              Annuals
                            </label>
                            <div className="flex items-center gap-1.5">
                              <input
                                id="admin-series-annual-count"
                                data-testid="admin-series-annual-count"
                                type="number"
                                min={0}
                                value={editSeriesAnnualCount}
                                onChange={(e) => setEditSeriesAnnualCount(readSanitizedNumericInput(e))}
                                onBlur={() => setEditSeriesAnnualCount((prev) => String(Math.max(0, Math.floor(Number(prev) || 0))))}
                                className="w-full text-xs px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 font-extrabold"
                              />
                              <button
                                type="button"
                                onClick={() => setEditSeriesAnnualCount((prev) => String(Math.max(0, Math.floor(Number(prev) || 0)) + 1))}
                                className="px-2 py-2 rounded-lg bg-slate-200 dark:bg-slate-700 hover:bg-slate-300 dark:hover:bg-slate-600 text-xs font-bold text-slate-800 dark:text-slate-100 cursor-pointer shrink-0"
                                title="Increment annuals by 1"
                              >
                                +1
                              </button>
                            </div>
                          </div>

                          <div>
                            <label
                              htmlFor="admin-series-status-select"
                              className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1"
                            >
                              Series Status
                            </label>
                            <select
                              id="admin-series-status-select"
                              data-testid="admin-series-status-select"
                              value={editSeriesStatus}
                              onChange={(e) => setEditSeriesStatus(e.target.value as SeriesStatus)}
                              className="w-full text-xs px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 font-semibold"
                            >
                              <option value="Ongoing">Ongoing</option>
                              <option value="Completed">Completed</option>
                            </select>
                          </div>
                        </div>

                        <div className="flex items-center justify-between text-[11px] px-3 py-2 rounded-lg bg-indigo-50/70 dark:bg-indigo-950/30 border border-indigo-200/70 dark:border-indigo-900/60 text-slate-700 dark:text-slate-300">
                          <span>
                            Combined Total Published:{' '}
                            <strong className="text-indigo-700 dark:text-indigo-300">
                              {Math.max(0, Number(editSeriesIssueCount) || 0) + Math.max(0, Number(editSeriesAnnualCount) || 0)}
                            </strong>
                            {' '}({Math.max(0, Number(editSeriesIssueCount) || 0)} regular
                            {Math.max(0, Number(editSeriesAnnualCount) || 0) > 0
                              ? ` + ${Math.max(0, Number(editSeriesAnnualCount) || 0)} annual${Math.max(0, Number(editSeriesAnnualCount) || 0) === 1 ? '' : 's'}`
                              : ''})
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center justify-between gap-2 pt-3 border-t border-slate-200 dark:border-slate-700/70">
                        <div>
                          {editSeriesOriginalKey && (
                            <button
                              type="button"
                              disabled={isSavingSeries}
                              onClick={() => void handleDeleteSeriesEntry()}
                              className="px-3 py-1.5 rounded-lg text-xs font-bold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/50 border border-rose-200 dark:border-rose-900/60 flex items-center gap-1 cursor-pointer disabled:opacity-50"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>Delete Entry</span>
                            </button>
                          )}
                        </div>

                        <button
                          type="button"
                          data-testid="admin-series-save-btn"
                          disabled={isSavingSeries || !editSeriesName.trim()}
                          onClick={() => void handleSaveSeriesEntry()}
                          className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-1.5 shadow-xs cursor-pointer disabled:opacity-50"
                        >
                          <Save className="w-3.5 h-3.5" />
                          <span>{isSavingSeries ? 'Saving...' : 'Save Series Total'}</span>
                        </button>
                      </div>
                    </>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* TAB 3: Creators & Roles Cleanup */}
          {activeTab === 'creators_roles' && (
            <div className="space-y-4">
              <div className="flex items-center gap-2 border-b border-slate-200 dark:border-slate-800 pb-2.5">
                <button
                  type="button"
                  onClick={() => setCreatorsSubTab('creators')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
                    creatorsSubTab === 'creators'
                      ? 'bg-indigo-600 text-white'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  <UserCog className="w-3.5 h-3.5" />
                  <span>Creators ({creatorsList.length})</span>
                </button>
                <button
                  type="button"
                  onClick={() => setCreatorsSubTab('roles')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
                    creatorsSubTab === 'roles'
                      ? 'bg-indigo-600 text-white'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  <Tag className="w-3.5 h-3.5" />
                  <span>Role Types ({roleUsageRows.length})</span>
                </button>
              </div>

              {creatorsSubTab === 'creators' ? (
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="relative flex-1 max-w-md">
                      <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                      <input
                        type="text"
                        placeholder="Search creators or roles..."
                        value={creatorSearch}
                        onChange={(e) => setCreatorSearch(e.target.value)}
                        className="w-full text-xs pl-8 pr-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => void loadCreators()}
                      className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                      aria-label="Refresh creators"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${isCreatorsLoading ? 'animate-spin' : ''}`} />
                    </button>
                  </div>

                  <datalist id="admin-creator-merge-datalist">
                    {allCreatorNames.map((name) => (
                      <option key={name} value={name} />
                    ))}
                  </datalist>

                  {isCreatorsLoading && creatorsList.length === 0 ? (
                    <div className="py-12 text-center text-xs text-slate-400">
                      <RefreshCw className="w-5 h-5 animate-spin mx-auto mb-2 text-indigo-500" />
                      Loading creators...
                    </div>
                  ) : filteredCreators.length === 0 ? (
                    <div className="py-10 text-center text-xs text-slate-400 border border-dashed rounded-xl">
                      No creators found.
                    </div>
                  ) : (
                    <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden bg-white dark:bg-slate-900 max-h-[420px] overflow-y-auto">
                      {filteredCreators.slice(0, 150).map((creator) => {
                        const isRenaming = renamingCreator === creator.fullName;
                        const isBusy = busyActionId === `creator:${creator.fullName}`;
                        return (
                          <div
                            key={`${creator.id || creator.fullName}`}
                            className="p-3 flex flex-wrap items-center justify-between gap-2 text-xs hover:bg-slate-50 dark:hover:bg-slate-800/40"
                          >
                            <div className="min-w-0 flex-1">
                              <div className="font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                                <span>{creator.fullName}</span>
                                <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400">
                                  {creator.issueCount} issue{creator.issueCount === 1 ? '' : 's'}
                                </span>
                              </div>
                              {Array.isArray(creator.roles) && creator.roles.length > 0 && (
                                <div className="flex flex-wrap gap-1 mt-1">
                                  {creator.roles.slice(0, 5).map((r, i) => (
                                    <span
                                      key={`${r.roleName}-${i}`}
                                      className="text-[10px] px-1.5 py-0.2 rounded bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 font-medium"
                                    >
                                      {r.roleName}
                                    </span>
                                  ))}
                                </div>
                              )}
                            </div>

                            {isRenaming ? (
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <input
                                  type="text"
                                  list="admin-creator-merge-datalist"
                                  value={renameCreatorTarget}
                                  onChange={(e) => setRenameCreatorTarget(e.target.value)}
                                  placeholder="New or existing name to merge..."
                                  className="text-xs px-2.5 py-1 rounded-lg border border-indigo-400 dark:border-indigo-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 min-w-[180px]"
                                />
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => void handleConfirmCreatorRename(creator.fullName)}
                                  className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-1 cursor-pointer disabled:opacity-50"
                                >
                                  <Check className="w-3 h-3" />
                                  <span>{isBusy ? 'Saving...' : 'Apply'}</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setRenamingCreator(null);
                                    setRenameCreatorTarget('');
                                  }}
                                  className="px-2 py-1 rounded-lg bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-xs font-semibold cursor-pointer"
                                >
                                  Cancel
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => {
                                  setRenamingCreator(creator.fullName);
                                  setRenameCreatorTarget(creator.fullName);
                                }}
                                className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-indigo-50 dark:hover:bg-indigo-950/60 text-slate-700 dark:text-slate-300 hover:text-indigo-700 dark:hover:text-indigo-300 border border-slate-200 dark:border-slate-700 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                              >
                                <Edit3 className="w-3 h-3" />
                                <span>Rename / Merge</span>
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              ) : (
                <div className="space-y-4">
                  {/* Add Canonical Role Type */}
                  <div className="flex flex-wrap items-center gap-2 p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/40">
                    <input
                      type="text"
                      value={newRoleTypeInput}
                      onChange={(e) => setNewRoleTypeInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') void handleAddRoleType();
                      }}
                      placeholder="New canonical role (e.g. Flatter, Logo Designer)..."
                      className="flex-1 min-w-[200px] text-xs px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                    />
                    <button
                      type="button"
                      disabled={!newRoleTypeInput.trim() || busyActionId === 'add-role-type'}
                      onClick={() => void handleAddRoleType()}
                      className="px-3.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Add Role Type</span>
                    </button>
                  </div>

                  <datalist id="admin-role-merge-datalist">
                    {roleUsageRows.map((r) => (
                      <option key={r.roleName} value={r.roleName} />
                    ))}
                  </datalist>

                  <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden bg-white dark:bg-slate-900 max-h-[380px] overflow-y-auto">
                    {roleUsageRows.map((row) => {
                      const isRenaming = renamingRole === row.roleName;
                      const isBusy =
                        busyActionId === `role:${row.roleName}` ||
                        busyActionId === `role-del:${row.roleName}`;
                      return (
                        <div
                          key={row.roleName}
                          className="p-3 flex flex-wrap items-center justify-between gap-2 text-xs hover:bg-slate-50 dark:hover:bg-slate-800/40"
                        >
                          <div className="flex items-center gap-2">
                            <span className="font-bold text-slate-900 dark:text-slate-100">{row.roleName}</span>
                            <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400">
                              {row.usageCount} credit{row.usageCount === 1 ? '' : 's'}
                            </span>
                            {row.isBaseline && (
                              <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300">
                                Built-in
                              </span>
                            )}
                          </div>

                          {isRenaming ? (
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <input
                                type="text"
                                list="admin-role-merge-datalist"
                                value={renameRoleTarget}
                                onChange={(e) => setRenameRoleTarget(e.target.value)}
                                placeholder="Target role name..."
                                className="text-xs px-2.5 py-1 rounded-lg border border-indigo-400 dark:border-indigo-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                              />
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => void handleConfirmRoleRename(row.roleName)}
                                className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                              >
                                Apply
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setRenamingRole(null);
                                  setRenameRoleTarget('');
                                }}
                                className="px-2 py-1 rounded-lg bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-xs font-semibold cursor-pointer"
                              >
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => {
                                  setRenamingRole(row.roleName);
                                  setRenameRoleTarget(row.roleName);
                                }}
                                className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-indigo-50 dark:hover:bg-indigo-950/60 text-slate-700 dark:text-slate-300 hover:text-indigo-700 dark:hover:text-indigo-300 border border-slate-200 dark:border-slate-700 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                              >
                                <Edit3 className="w-3 h-3" />
                                <span>Rename / Merge</span>
                              </button>
                              {!row.isBaseline && row.usageCount === 0 && row.isInDb && (
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => void handleDeleteRoleType(row.roleName)}
                                  className="p-1.5 rounded-lg text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/50 border border-rose-200 dark:border-rose-900/60 cursor-pointer disabled:opacity-50"
                                  title="Delete unused custom role"
                                  aria-label={`Delete role ${row.roleName}`}
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* TAB 4: User Management */}
          {activeTab === 'users' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-3">
                <div className="relative flex-1 max-w-md">
                  <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    placeholder="Search by email, name, or UID..."
                    value={userSearch}
                    onChange={(e) => setUserSearch(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') void loadUsers();
                    }}
                    className="w-full text-xs pl-8 pr-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => void loadUsers()}
                  className="px-3 py-1.5 text-xs font-bold rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white cursor-pointer"
                >
                  Search
                </button>
              </div>

              {isUsersLoading && users.length === 0 ? (
                <div className="py-16 text-center text-slate-400 text-xs">
                  <RefreshCw className="w-5 h-5 animate-spin mx-auto mb-2 text-indigo-500" />
                  Loading user accounts...
                </div>
              ) : users.length === 0 ? (
                <div className="py-12 text-center text-slate-400 text-xs border border-dashed rounded-xl">
                  No users found.
                </div>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden bg-white dark:bg-slate-900 text-xs">
                  {users.map((u) => {
                    const isBusy = busyActionId === u.uid;
                    return (
                      <div
                        key={u.uid}
                        className="p-3.5 flex flex-wrap items-center justify-between gap-3 hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors"
                      >
                        <div className="space-y-0.5">
                          <div className="flex items-center gap-2">
                            <span className="font-bold text-slate-900 dark:text-slate-100">
                              {u.displayName || 'Unnamed User'}
                            </span>
                            {u.role === 'admin' && (
                              <span className="text-[10px] font-black uppercase px-1.5 py-0.2 bg-rose-100 text-rose-800 rounded">
                                Admin
                              </span>
                            )}
                            {u.isBannedFromProposals && (
                              <span className="text-[10px] font-black uppercase px-1.5 py-0.2 bg-red-600 text-white rounded">
                                Proposal Banned
                              </span>
                            )}
                          </div>
                          <p className="text-slate-500 text-[11px] font-mono">{u.email || u.uid}</p>
                          <div className="flex items-center gap-2 text-[10px] text-slate-400">
                            <HardDrive className="w-3 h-3" />
                            <span>Storage Used: {(u.storageBytesUsed / (1024 * 1024)).toFixed(2)} MB</span>
                          </div>
                        </div>

                        {u.role !== 'admin' && (
                          <div className="flex items-center gap-2">
                            <div className="flex items-center gap-1">
                              <span className="text-[11px] text-slate-400">Tier:</span>
                              <select
                                disabled={isBusy}
                                value={u.vipTier}
                                onChange={(e) =>
                                  handleUpdateUser(u.uid, {
                                    vipTier: e.target.value as 'free' | 'collector' | 'archivist',
                                  })
                                }
                                className="text-xs px-2 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-200"
                              >
                                <option value="free">Free User</option>
                                <option value="collector">Collector (Tier 1)</option>
                                <option value="archivist">Archivist (Tier 2)</option>
                              </select>
                            </div>

                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() =>
                                handleUpdateUser(u.uid, {
                                  isBannedFromProposals: !u.isBannedFromProposals,
                                })
                              }
                              className={`px-2.5 py-1 rounded text-xs font-bold transition-colors cursor-pointer ${
                                u.isBannedFromProposals
                                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-300'
                                  : 'bg-rose-50 text-rose-700 border border-rose-300'
                              }`}
                            >
                              {u.isBannedFromProposals ? 'Unban Proposals' : 'Ban Proposals'}
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* TAB 5: Audit Trail */}
          {activeTab === 'audit' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <span className="text-xs text-slate-500 font-medium">Recent Moderation Actions (Live Stream)</span>
                <button
                  type="button"
                  onClick={() => void loadAuditLogs()}
                  className="p-1 rounded text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer"
                  aria-label="Refresh audit logs"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isLogsLoading ? 'animate-spin' : ''}`} />
                </button>
              </div>

              {isLogsLoading && auditLogs.length === 0 ? (
                <div className="py-16 text-center text-slate-400 text-xs">
                  <RefreshCw className="w-5 h-5 animate-spin mx-auto mb-2 text-indigo-500" />
                  Loading audit trail...
                </div>
              ) : auditLogs.length === 0 ? (
                <div className="py-12 text-center text-slate-400 text-xs border border-dashed rounded-xl">
                  No moderation logs recorded yet.
                </div>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden bg-white dark:bg-slate-900 text-xs">
                  {auditLogs.map((log) => {
                    const isExpanded = expandedLogId === log.id;
                    return (
                      <div key={log.id} className="p-3.5 space-y-2">
                        <div
                          className="flex items-center justify-between cursor-pointer select-none"
                          onClick={() => setExpandedLogId(isExpanded ? null : log.id)}
                        >
                          <div className="flex items-center gap-2">
                            {isExpanded ? (
                              <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
                            ) : (
                              <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
                            )}
                            <span className="font-bold text-slate-900 dark:text-slate-100 font-mono text-[11px]">
                              {log.action}
                            </span>
                            {log.proposalId && (
                              <span className="text-[10px] text-slate-400 font-mono">
                                proposal: {log.proposalId.slice(0, 10)}...
                              </span>
                            )}
                          </div>
                          <span className="text-[11px] text-slate-400">
                            {new Date(log.createdAt).toLocaleString()}
                          </span>
                        </div>

                        {isExpanded && (
                          <div className="p-2.5 rounded-lg bg-slate-950 text-slate-200 font-mono text-[11px] overflow-x-auto space-y-1">
                            <div>Actor ID: {log.actorId}</div>
                            {log.targetUserId && <div>Target User ID: {log.targetUserId}</div>}
                            <pre className="text-[10px] leading-tight text-emerald-400">
                              {JSON.stringify(log.details, null, 2)}
                            </pre>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

        </div>

        {/* Footer */}
        <div className="px-4 sm:px-6 py-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/80 flex items-center justify-between text-xs text-slate-500 shrink-0">
          <span>Logged in as Creator Super Admin</span>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-lg bg-slate-200 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 font-bold transition-colors cursor-pointer"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
