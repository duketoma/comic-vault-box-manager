import React, { useMemo, useState, useEffect, useRef } from 'react';
import {
  Building2,
  Plus,
  Search,
  Save,
  Trash2,
  Upload,
  X,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
} from 'lucide-react';
import { ComicBook, PublisherProfile, SeriesIssueTotal } from '../types';
import { findPublisherProfile, slugifyPublisher } from '../utils/publisherUtils';
import {
  deletePublisherProfile,
  savePublisherProfile,
  uploadPublisherLogo,
} from '../services/postgresService';

const ACCENT_PRESETS = [
  '#ED1D24', // Marvel Red
  '#0476F2', // DC Blue
  '#1E293B', // Dark Horse Slate
  '#2563EB', // Image Blue
  '#EA580C', // Malibu Orange
  '#7C3AED', // Amalgam Violet
  '#16A34A', // Apple Green
  '#D97706', // Continuity Amber
];

interface AdminPublishersPanelProps {
  publishers: PublisherProfile[];
  comics: ComicBook[];
  seriesTotals: SeriesIssueTotal[];
  initialPublisherName?: string | null;
  onPublishersChanged: (next: PublisherProfile[]) => void;
  onFeedback: (msg: { type: 'success' | 'error'; text: string } | null) => void;
}

interface MergedPublisherEntry {
  slug: string;
  name: string;
  profile: PublisherProfile | null;
  comicCount: number;
  isSaved: boolean;
  hasLogo: boolean;
  hasBlurb: boolean;
}

export const AdminPublishersPanel: React.FC<AdminPublishersPanelProps> = ({
  publishers,
  comics,
  seriesTotals,
  initialPublisherName,
  onPublishersChanged,
  onFeedback,
}) => {
  const [search, setSearch] = useState('');
  const [filterMode, setFilterMode] = useState<'all' | 'missing_logo' | 'missing_blurb'>('all');
  const [selectedSlug, setSelectedSlug] = useState<string>('');
  const [isAddingNew, setIsAddingNew] = useState(false);

  // Editor fields
  const [editSlug, setEditSlug] = useState('');
  const [editName, setEditName] = useState('');
  const [editAliases, setEditAliases] = useState('');
  const [editAccent, setEditAccent] = useState('#6366F1');
  const [editFoundedYear, setEditFoundedYear] = useState('');
  const [editHeadquarters, setEditHeadquarters] = useState('');
  const [editWebsiteUrl, setEditWebsiteUrl] = useState('');
  const [editBlurb, setEditBlurb] = useState('');
  const [editLogoUrl, setEditLogoUrl] = useState<string | null>(null);
  const [logoStats, setLogoStats] = useState<{ width: number; height: number; sizeBytes: number } | null>(null);

  const [isSaving, setIsSaving] = useState(false);
  const [isUploadingLogo, setIsUploadingLogo] = useState(false);
  const [isDragOver, setIsDragOver] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const mergedEntries = useMemo<MergedPublisherEntry[]>(() => {
    const map = new Map<string, MergedPublisherEntry>();

    for (const p of publishers) {
      if (!p || !p.slug || !p.name) continue;
      map.set(p.slug, {
        slug: p.slug,
        name: p.name,
        profile: p,
        comicCount: 0,
        isSaved: true,
        hasLogo: Boolean(p.logoUrl && p.logoUrl.trim()),
        hasBlurb: Boolean(p.blurb && p.blurb.trim()),
      });
    }

    for (const c of comics) {
      const raw = (c?.publisher || '').trim();
      if (!raw) continue;
      const matched = findPublisherProfile(raw, publishers);
      const slug = matched?.slug || slugifyPublisher(raw);
      let entry = map.get(slug);
      if (!entry) {
        entry = {
          slug,
          name: matched?.name || raw,
          profile: matched,
          comicCount: 0,
          isSaved: Boolean(matched),
          hasLogo: Boolean(matched?.logoUrl),
          hasBlurb: Boolean(matched?.blurb && matched.blurb.trim()),
        };
        map.set(slug, entry);
      }
      if (c.readingStatus !== 'Wishlist') {
        entry.comicCount += 1;
      }
    }

    for (const st of seriesTotals) {
      const raw = (st?.publisher || '').trim();
      if (!raw) continue;
      const matched = findPublisherProfile(raw, publishers);
      const slug = matched?.slug || slugifyPublisher(raw);
      if (!map.has(slug)) {
        map.set(slug, {
          slug,
          name: matched?.name || raw,
          profile: matched,
          comicCount: 0,
          isSaved: Boolean(matched),
          hasLogo: Boolean(matched?.logoUrl),
          hasBlurb: Boolean(matched?.blurb && matched.blurb.trim()),
        });
      }
    }

    return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name));
  }, [publishers, comics, seriesTotals]);

  const loadEntryIntoEditor = (entry: MergedPublisherEntry) => {
    setIsAddingNew(false);
    setSelectedSlug(entry.slug);
    setEditSlug(entry.slug);
    setEditName(entry.profile?.name || entry.name);
    setEditAliases(Array.isArray(entry.profile?.aliases) ? entry.profile!.aliases!.join(', ') : '');
    setEditAccent(entry.profile?.accentColor || '#6366F1');
    setEditFoundedYear(entry.profile?.foundedYear != null ? String(entry.profile.foundedYear) : '');
    setEditHeadquarters(entry.profile?.headquarters || '');
    setEditWebsiteUrl(entry.profile?.websiteUrl || '');
    setEditBlurb(entry.profile?.blurb || '');
    setEditLogoUrl(entry.profile?.logoUrl || null);
    setLogoStats(null);
  };

  // Pre-select requested publisher or first entry
  useEffect(() => {
    if (initialPublisherName) {
      const matched = findPublisherProfile(initialPublisherName, publishers);
      const targetSlug = matched?.slug || slugifyPublisher(initialPublisherName);
      const entry = mergedEntries.find((e) => e.slug === targetSlug);
      if (entry) {
        loadEntryIntoEditor(entry);
        return;
      }
    }
    if (!selectedSlug && !isAddingNew && mergedEntries.length > 0) {
      loadEntryIntoEditor(mergedEntries[0]);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialPublisherName, mergedEntries.length]);

  const filteredEntries = useMemo(() => {
    const q = search.trim().toLowerCase();
    return mergedEntries.filter((e) => {
      if (filterMode === 'missing_logo' && e.hasLogo) return false;
      if (filterMode === 'missing_blurb' && e.hasBlurb) return false;
      if (q) {
        const hay = `${e.name} ${e.slug} ${(e.profile?.aliases || []).join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [mergedEntries, search, filterMode]);

  const startNewPublisher = () => {
    setIsAddingNew(true);
    setSelectedSlug('');
    setEditSlug('');
    setEditName('');
    setEditAliases('');
    setEditAccent('#6366F1');
    setEditFoundedYear('');
    setEditHeadquarters('');
    setEditWebsiteUrl('');
    setEditBlurb('');
    setEditLogoUrl(null);
    setLogoStats(null);
    onFeedback(null);
  };

  const handleSave = async () => {
    const cleanName = editName.trim();
    if (!cleanName) {
      onFeedback({ type: 'error', text: 'Publisher name is required.' });
      return;
    }
    const cleanSlug = slugifyPublisher(editSlug.trim() || cleanName);
    const aliases = editAliases
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const foundedYear = editFoundedYear.trim() && Number.isFinite(Number(editFoundedYear))
      ? Math.round(Number(editFoundedYear))
      : null;

    setIsSaving(true);
    onFeedback(null);
    try {
      const saved = await savePublisherProfile(cleanSlug, {
        slug: cleanSlug,
        name: cleanName,
        aliases,
        accentColor: editAccent.trim() || '#6366F1',
        foundedYear,
        headquarters: editHeadquarters.trim() || null,
        websiteUrl: editWebsiteUrl.trim() || null,
        blurb: editBlurb,
        logoUrl: editLogoUrl,
      });

      const next = publishers.filter((p) => p.slug !== saved.slug);
      next.push(saved);
      next.sort((a, b) => a.name.localeCompare(b.name));
      onPublishersChanged(next);

      setIsAddingNew(false);
      setSelectedSlug(saved.slug);
      setEditSlug(saved.slug);
      setEditLogoUrl(saved.logoUrl || null);
      onFeedback({ type: 'success', text: `Saved publisher profile "${saved.name}".` });
    } catch (err: any) {
      onFeedback({ type: 'error', text: err.message || 'Failed to save publisher profile.' });
    } finally {
      setIsSaving(false);
    }
  };

  const handleDelete = async () => {
    const targetSlug = editSlug.trim();
    if (!targetSlug || isAddingNew) return;
    if (!window.confirm(`Delete canonical publisher profile "${editName}"? Comics will keep their publisher text.`)) {
      return;
    }
    setIsSaving(true);
    onFeedback(null);
    try {
      await deletePublisherProfile(targetSlug);
      const next = publishers.filter((p) => p.slug !== targetSlug);
      onPublishersChanged(next);
      setSelectedSlug('');
      startNewPublisher();
      onFeedback({ type: 'success', text: `Deleted publisher "${editName}".` });
    } catch (err: any) {
      onFeedback({ type: 'error', text: err.message || 'Failed to delete publisher.' });
    } finally {
      setIsSaving(false);
    }
  };

  const processLogoFile = async (file: File) => {
    const cleanName = editName.trim();
    const targetSlug = slugifyPublisher(editSlug.trim() || cleanName);
    if (!targetSlug || targetSlug === 'unknown-publisher') {
      onFeedback({ type: 'error', text: 'Enter a publisher name before uploading a logo.' });
      return;
    }

    setIsUploadingLogo(true);
    onFeedback(null);
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Failed to read image file.'));
        reader.readAsDataURL(file);
      });

      const res = await uploadPublisherLogo(targetSlug, dataUrl, cleanName || targetSlug);
      setEditLogoUrl(res.logoUrl);
      setLogoStats({ width: res.width, height: res.height, sizeBytes: res.sizeBytes });

      // Update parent cache immediately if profile already exists
      const existingIdx = publishers.findIndex((p) => p.slug === targetSlug);
      if (existingIdx >= 0) {
        const next = [...publishers];
        next[existingIdx] = { ...next[existingIdx], logoUrl: res.logoUrl };
        onPublishersChanged(next);
      }

      onFeedback({
        type: 'success',
        text: `Uploaded & normalized logo (${res.width}×${res.height}, ${(res.sizeBytes / 1024).toFixed(1)} KB WebP).`,
      });
    } catch (err: any) {
      onFeedback({ type: 'error', text: err.message || 'Failed to upload logo.' });
    } finally {
      setIsUploadingLogo(false);
    }
  };

  const selectedIsSaved = publishers.some((p) => p.slug === editSlug);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 min-h-[480px]" data-testid="admin-publishers-panel">
      {/* Left Pane: Publisher Directory */}
      <div className="lg:col-span-4 flex flex-col gap-3 border border-slate-200 dark:border-slate-800 rounded-xl p-3 bg-slate-50/70 dark:bg-slate-800/30 max-h-[600px]">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
            <Building2 className="w-3.5 h-3.5 text-indigo-500" />
            <span>Publishers ({mergedEntries.length})</span>
          </h3>
          <button
            type="button"
            onClick={startNewPublisher}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-[11px] font-bold cursor-pointer"
          >
            <Plus className="w-3 h-3" />
            <span>New</span>
          </button>
        </div>

        <div className="relative">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter publishers..."
            className="w-full pl-8 pr-7 py-1.5 text-xs rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100"
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch('')}
              className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
              aria-label="Clear filter"
            >
              <X className="w-3 h-3" />
            </button>
          )}
        </div>

        <div className="flex items-center gap-1 flex-wrap text-[10px] font-bold">
          {([
            { id: 'all', label: 'All' },
            { id: 'missing_logo', label: 'No Logo' },
            { id: 'missing_blurb', label: 'No Blurb' },
          ] as const).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setFilterMode(f.id)}
              className={`px-2 py-0.5 rounded-full border cursor-pointer transition-colors ${
                filterMode === f.id
                  ? 'bg-slate-900 dark:bg-indigo-600 text-white border-transparent'
                  : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        <div className="flex-1 overflow-y-auto space-y-1 pr-1">
          {filteredEntries.map((entry) => {
            const isSelected = !isAddingNew && selectedSlug === entry.slug;
            return (
              <button
                key={entry.slug}
                type="button"
                data-testid={`admin-publisher-row-${entry.slug}`}
                onClick={() => loadEntryIntoEditor(entry)}
                className={`w-full text-left p-2 rounded-lg border flex items-center gap-2.5 transition-all cursor-pointer ${
                  isSelected
                    ? 'bg-indigo-50 dark:bg-indigo-950/60 border-indigo-400 dark:border-indigo-700'
                    : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                }`}
              >
                {entry.profile?.logoUrl ? (
                  <div className="w-10 h-7 bg-white rounded p-0.5 ring-1 ring-slate-200 flex items-center justify-center shrink-0">
                    <img
                      src={entry.profile.logoUrl}
                      alt=""
                      className="max-w-full max-h-full object-contain"
                    />
                  </div>
                ) : (
                  <div
                    className="w-10 h-7 rounded text-white text-[10px] font-black flex items-center justify-center shrink-0"
                    style={{ backgroundColor: entry.profile?.accentColor || '#64748b' }}
                  >
                    {entry.name.slice(0, 2).toUpperCase()}
                  </div>
                )}
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                    {entry.name}
                  </div>
                  <div className="text-[10px] text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                    <span>{entry.comicCount} owned</span>
                    {!entry.hasLogo && <span className="text-amber-600 dark:text-amber-400">• No Logo</span>}
                    {!entry.hasBlurb && <span className="text-rose-600 dark:text-rose-400">• No Blurb</span>}
                  </div>
                </div>
                {entry.hasLogo && entry.hasBlurb ? (
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                ) : (
                  <AlertCircle className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Right Pane: Editor */}
      <div className="lg:col-span-8 space-y-5 border border-slate-200 dark:border-slate-800 rounded-xl p-4 sm:p-5 bg-white dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
          <div>
            <h3 className="text-sm font-black text-slate-900 dark:text-white">
              {isAddingNew ? 'Add Canonical Publisher' : `Edit Publisher: ${editName || editSlug}`}
            </h3>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Logos are auto-trimmed and converted to WebP without upscaling small retro marks.
            </p>
          </div>
          <div className="flex items-center gap-2">
            {selectedIsSaved && !isAddingNew && (
              <button
                type="button"
                onClick={() => void handleDelete()}
                disabled={isSaving}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800 text-xs font-bold hover:bg-rose-100 cursor-pointer disabled:opacity-50"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Delete</span>
              </button>
            )}
            <button
              type="button"
              data-testid="admin-publisher-save-btn"
              onClick={() => void handleSave()}
              disabled={isSaving || isUploadingLogo}
              className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold shadow-xs cursor-pointer disabled:opacity-50"
            >
              {isSaving ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
              <span>Save Publisher</span>
            </button>
          </div>
        </div>

        {/* Logo Upload + Light/Dark Plaque Previews */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragOver(true);
          }}
          onDragLeave={() => setIsDragOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setIsDragOver(false);
            const file = e.dataTransfer.files?.[0];
            if (file) void processLogoFile(file);
          }}
          className={`rounded-xl border-2 border-dashed p-4 transition-colors ${
            isDragOver
              ? 'border-indigo-500 bg-indigo-50/40 dark:bg-indigo-950/30'
              : 'border-slate-200 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-800/30'
          }`}
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              {/* Light Plaque Preview */}
              <div className="space-y-1 text-center">
                <div className="w-28 h-16 bg-slate-100 rounded-xl p-2 flex items-center justify-center border border-slate-200">
                  <div className="w-full h-full bg-white rounded-lg p-1.5 shadow-2xs flex items-center justify-center">
                    {editLogoUrl ? (
                      <img src={editLogoUrl} alt="" className="max-w-full max-h-full object-contain" />
                    ) : (
                      <span className="text-[10px] text-slate-400 font-bold">No Logo</span>
                    )}
                  </div>
                </div>
                <span className="text-[9px] font-bold uppercase text-slate-400">Light Mode</span>
              </div>

              {/* Dark Plaque Preview */}
              <div className="space-y-1 text-center">
                <div className="w-28 h-16 bg-slate-900 rounded-xl p-2 flex items-center justify-center border border-slate-700">
                  <div className="w-full h-full bg-white/95 rounded-lg p-1.5 shadow-2xs flex items-center justify-center">
                    {editLogoUrl ? (
                      <img src={editLogoUrl} alt="" className="max-w-full max-h-full object-contain" />
                    ) : (
                      <span className="text-[10px] text-slate-400 font-bold">No Logo</span>
                    )}
                  </div>
                </div>
                <span className="text-[9px] font-bold uppercase text-slate-400">Dark Mode</span>
              </div>
            </div>

            <div className="space-y-2 flex-1 sm:text-right">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp,image/svg+xml"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) void processLogoFile(file);
                  e.target.value = '';
                }}
              />
              <div className="flex flex-wrap sm:justify-end gap-2">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={isUploadingLogo}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-600 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50 cursor-pointer disabled:opacity-50"
                >
                  {isUploadingLogo ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
                  <span>{isUploadingLogo ? 'Normalizing...' : 'Upload Logo'}</span>
                </button>
                {editLogoUrl && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditLogoUrl(null);
                      setLogoStats(null);
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-bold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                    <span>Clear Logo</span>
                  </button>
                )}
              </div>
              <p className="text-[10px] text-slate-400">
                {logoStats
                  ? `Optimized: ${logoStats.width}×${logoStats.height} • ${(logoStats.sizeBytes / 1024).toFixed(1)} KB WebP`
                  : 'Drag & drop PNG, JPG, WebP, or SVG here'}
              </p>
            </div>
          </div>
        </div>

        {/* Identity Fields */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-xs">
          <div className="space-y-1">
            <label className="font-bold text-slate-700 dark:text-slate-300">Canonical Display Name *</label>
            <input
              type="text"
              value={editName}
              onChange={(e) => {
                setEditName(e.target.value);
                if (isAddingNew) setEditSlug(slugifyPublisher(e.target.value));
              }}
              placeholder="e.g. Marvel Comics"
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
            />
          </div>
          <div className="space-y-1">
            <label className="font-bold text-slate-700 dark:text-slate-300">Slug (ID)</label>
            <input
              type="text"
              value={editSlug}
              onChange={(e) => setEditSlug(slugifyPublisher(e.target.value))}
              readOnly={!isAddingNew && selectedIsSaved}
              placeholder="marvel-comics"
              className={`w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 font-mono text-[11px] ${
                !isAddingNew && selectedIsSaved
                  ? 'bg-slate-100 dark:bg-slate-800/50 text-slate-500'
                  : 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100'
              }`}
            />
          </div>

          <div className="space-y-1 sm:col-span-2">
            <label className="font-bold text-slate-700 dark:text-slate-300">
              Matching Aliases <span className="font-normal text-slate-400">(comma-separated)</span>
            </label>
            <input
              type="text"
              value={editAliases}
              onChange={(e) => setEditAliases(e.target.value)}
              placeholder="e.g. Marvel, Marvel Entertainment, Timely Comics"
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
            />
          </div>

          <div className="space-y-1">
            <label className="font-bold text-slate-700 dark:text-slate-300">Brand Accent Color</label>
            <div className="flex items-center gap-2">
              <input
                type="color"
                value={editAccent}
                onChange={(e) => setEditAccent(e.target.value)}
                className="w-9 h-9 rounded-lg border border-slate-200 dark:border-slate-700 cursor-pointer bg-transparent"
              />
              <input
                type="text"
                value={editAccent}
                onChange={(e) => setEditAccent(e.target.value)}
                className="w-24 px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono text-[11px] text-slate-900 dark:text-slate-100"
              />
              <div className="flex items-center gap-1 flex-wrap">
                {ACCENT_PRESETS.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    onClick={() => setEditAccent(hex)}
                    className="w-5 h-5 rounded-full border border-white/60 shadow-2xs cursor-pointer transition-transform hover:scale-110"
                    style={{ backgroundColor: hex }}
                    title={hex}
                    aria-label={`Set color ${hex}`}
                  />
                ))}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div className="space-y-1">
              <label className="font-bold text-slate-700 dark:text-slate-300">Founded Year</label>
              <input
                type="number"
                value={editFoundedYear}
                onChange={(e) => setEditFoundedYear(e.target.value)}
                placeholder="1939"
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
              />
            </div>
            <div className="space-y-1">
              <label className="font-bold text-slate-700 dark:text-slate-300">Headquarters</label>
              <input
                type="text"
                value={editHeadquarters}
                onChange={(e) => setEditHeadquarters(e.target.value)}
                placeholder="New York, NY"
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
              />
            </div>
          </div>

          <div className="space-y-1 sm:col-span-2">
            <label className="font-bold text-slate-700 dark:text-slate-300">Website URL</label>
            <input
              type="url"
              value={editWebsiteUrl}
              onChange={(e) => setEditWebsiteUrl(e.target.value)}
              placeholder="https://..."
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
            />
          </div>
        </div>

        {/* Editorial Blurb */}
        <div className="space-y-1.5 text-xs">
          <div className="flex items-center justify-between">
            <label className="font-bold text-slate-700 dark:text-slate-300">Canonical Editorial Blurb</label>
            <span className="text-[10px] text-slate-400">{editBlurb.length} / 10,000 chars</span>
          </div>
          <textarea
            data-testid="admin-publisher-blurb-input"
            value={editBlurb}
            onChange={(e) => setEditBlurb(e.target.value)}
            rows={4}
            maxLength={10000}
            placeholder="Write a concise historical blurb displayed in the Catalog publisher banner and Publisher Showcase..."
            className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 leading-relaxed focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
          />
        </div>
      </div>
    </div>
  );
};
