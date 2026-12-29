import React, { useMemo, useState, useEffect } from 'react';
import {
  ComicBook,
  PublisherProfile,
  SeriesIssueTotal,
  StorageBox,
} from '../types';
import {
  computePublisherAnalytics,
  findPublisherProfile,
  PublisherAnalytics,
  slugifyPublisher,
} from '../utils/publisherUtils';
import { getComicCoverUrl, handleImageError } from '../utils/imageUtils';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
} from 'recharts';
import {
  ArrowLeft,
  ArrowUpRight,
  BookOpen,
  Boxes,
  Building2,
  Calendar,
  DollarSign,
  Edit3,
  ExternalLink,
  Layers,
  MapPin,
  Palette,
  PenTool,
  Search,
  Sparkles,
  Trophy,
  X,
} from 'lucide-react';

interface PublisherShowcaseProps {
  comics: ComicBook[];
  boxes: StorageBox[];
  seriesTotals?: SeriesIssueTotal[];
  publisherProfiles?: PublisherProfile[];
  initialSelectedPublisher?: string | null;
  onClearInitialSelectedPublisher?: () => void;
  onViewPublisherInCatalog?: (publisherName: string, creatorName?: string) => void;
  onViewSeriesInCatalog?: (seriesName: string) => void;
  onOpenAdminPublishers?: (publisherName?: string) => void;
}

type DirectorySort = 'owned' | 'value' | 'readPct' | 'alpha';

function formatCurrency(val: number): string {
  const num = val != null && !Number.isNaN(Number(val)) ? Number(val) : 0;
  return num.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function getInitials(name: string): string {
  const parts = String(name || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[1][0]).toUpperCase();
}

const PublisherLogoPlaque: React.FC<{
  name: string;
  slug?: string;
  logoUrl?: string | null;
  accentColor?: string;
  size?: 'sm' | 'md' | 'lg';
}> = ({ name, slug, logoUrl, accentColor = '#6366F1', size = 'md' }) => {
  const localFallbackUrl = slug ? `/publisher-logos/${slug}.webp` : null;
  const [imgSrc, setImgSrc] = useState<string | null>(logoUrl || localFallbackUrl);
  const [triedLocalFallback, setTriedLocalFallback] = useState(false);

  useEffect(() => {
    setImgSrc(logoUrl || localFallbackUrl);
    setTriedLocalFallback(false);
  }, [logoUrl, localFallbackUrl]);

  const sizeClass =
    size === 'lg'
      ? 'w-32 h-20 sm:w-44 sm:h-24 p-3 rounded-2xl'
      : size === 'sm'
      ? 'w-16 h-10 p-1.5 rounded-lg'
      : 'w-28 h-16 p-2 rounded-xl';

  if (imgSrc) {
    return (
      <div
        className={`${sizeClass} bg-white/95 flex items-center justify-center shrink-0 shadow-sm ring-1 ring-slate-200/80 dark:ring-white/15`}
      >
        <img
          src={imgSrc}
          alt={`${name} logo`}
          loading="lazy"
          decoding="async"
          onError={() => {
            if (!triedLocalFallback && localFallbackUrl && imgSrc !== localFallbackUrl) {
              setTriedLocalFallback(true);
              setImgSrc(localFallbackUrl);
            } else {
              setImgSrc(null);
            }
          }}
          className="max-w-full max-h-full object-contain"
        />
      </div>
    );
  }

  return (
    <div
      className={`${sizeClass} flex items-center justify-center shrink-0 shadow-sm text-white font-black tracking-tight`}
      style={{ backgroundColor: accentColor }}
    >
      <span className={size === 'lg' ? 'text-2xl sm:text-3xl' : size === 'sm' ? 'text-xs' : 'text-lg'}>
        {getInitials(name)}
      </span>
    </div>
  );
};

export const PublisherShowcase: React.FC<PublisherShowcaseProps> = ({
  comics,
  boxes,
  seriesTotals = [],
  publisherProfiles = [],
  initialSelectedPublisher,
  onClearInitialSelectedPublisher,
  onViewPublisherInCatalog,
  onViewSeriesInCatalog,
  onOpenAdminPublishers,
}) => {
  const [selectedSlug, setSelectedSlug] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<DirectorySort>('owned');
  const [showAllCanonical, setShowAllCanonical] = useState(false);
  const [creatorTab, setCreatorTab] = useState<'artists_writers' | 'covers'>('artists_writers');

  const analytics = useMemo(
    () => computePublisherAnalytics(comics, boxes, seriesTotals, publisherProfiles),
    [comics, boxes, seriesTotals, publisherProfiles]
  );

  // Sync externally triggered publisher selection (e.g., Catalog Banner jump)
  useEffect(() => {
    if (!initialSelectedPublisher) return;
    const matchedProfile = findPublisherProfile(initialSelectedPublisher, publisherProfiles);
    const targetSlug = matchedProfile?.slug || slugifyPublisher(initialSelectedPublisher);
    const found = analytics.find(
      (p) => p.slug === targetSlug || p.name.toLowerCase() === initialSelectedPublisher.trim().toLowerCase()
    );
    if (found) {
      setSelectedSlug(found.slug);
    } else {
      setSelectedSlug(targetSlug);
    }
    onClearInitialSelectedPublisher?.();
  }, [initialSelectedPublisher, publisherProfiles, analytics, onClearInitialSelectedPublisher]);

  const filteredDirectory = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = analytics.filter((p) => {
      if (!showAllCanonical && p.ownedCount === 0) return false;
      if (q) {
        const hay = [
          p.name,
          p.profile?.blurb || '',
          ...(p.profile?.aliases || []),
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    list.sort((a, b) => {
      if (sortBy === 'value') return b.totalValue - a.totalValue || b.ownedCount - a.ownedCount;
      if (sortBy === 'readPct') return b.readPct - a.readPct || b.ownedCount - a.ownedCount;
      if (sortBy === 'alpha') return a.name.localeCompare(b.name);
      return b.ownedCount - a.ownedCount || a.name.localeCompare(b.name);
    });

    return list;
  }, [analytics, showAllCanonical, searchQuery, sortBy]);

  const selectedPub: PublisherAnalytics | null = useMemo(() => {
    if (!selectedSlug) return null;
    return analytics.find((p) => p.slug === selectedSlug) || null;
  }, [analytics, selectedSlug]);

  const ownedPublishersCount = useMemo(
    () => analytics.filter((p) => p.ownedCount > 0).length,
    [analytics]
  );

  // =========================================================================
  // DEEP-DIVE VIEW
  // =========================================================================
  if (selectedPub) {
    const accent = selectedPub.profile?.accentColor || '#6366F1';
    const logoUrl = selectedPub.profile?.logoUrl || null;
    const blurb = (selectedPub.profile?.blurb || '').trim();
    const maxFormatCount = Math.max(1, ...(selectedPub.formatBreakdown.map((f) => f.count)));
    const maxBoxCount = Math.max(1, ...(selectedPub.boxDistribution.map((b) => b.count)));

    return (
      <div className="space-y-6" data-testid="publisher-showcase-detail">
        {/* Hero Header Card */}
        <div
          className="relative overflow-hidden rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm p-5 sm:p-7"
          style={{ borderLeftWidth: '5px', borderLeftColor: accent }}
        >
          {/* Oversized subtle watermark */}
          {logoUrl && (
            <img
              src={logoUrl}
              alt=""
              aria-hidden="true"
              className="pointer-events-none select-none absolute -right-6 top-1/2 -translate-y-1/2 w-72 sm:w-96 max-h-64 object-contain opacity-[0.06] dark:opacity-[0.08]"
            />
          )}

          <div className="relative z-10 space-y-5">
            {/* Top Navigation Row */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => setSelectedSlug(null)}
                className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>All Publishers</span>
              </button>

              <div className="flex items-center gap-2 flex-wrap">
                {onOpenAdminPublishers && (
                  <button
                    type="button"
                    onClick={() => onOpenAdminPublishers(selectedPub.name)}
                    className="inline-flex items-center gap-1.5 text-xs font-bold px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors cursor-pointer"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    <span>Edit in Admin Portal</span>
                  </button>
                )}
                {onViewPublisherInCatalog && (
                  <button
                    type="button"
                    data-testid="publisher-browse-catalog-btn"
                    onClick={() => onViewPublisherInCatalog(selectedPub.name)}
                    className="inline-flex items-center gap-1.5 text-xs font-bold px-3.5 py-1.5 rounded-lg text-white shadow-xs transition-all hover:opacity-95 active:scale-95 cursor-pointer"
                    style={{ backgroundColor: accent }}
                  >
                    <BookOpen className="w-3.5 h-3.5" />
                    <span>Browse in Catalog</span>
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>

            {/* Identity + Blurb */}
            <div className="flex flex-col sm:flex-row sm:items-center gap-5">
              <PublisherLogoPlaque
                name={selectedPub.name}
                slug={selectedPub.slug}
                logoUrl={logoUrl}
                accentColor={accent}
                size="lg"
              />
              <div className="min-w-0 flex-1 space-y-2.5">
                <div className="flex flex-wrap items-center gap-2.5">
                  <h2 className="text-2xl sm:text-3xl font-black tracking-tight text-slate-900 dark:text-white">
                    {selectedPub.name}
                  </h2>
                  {selectedPub.profile?.foundedYear && (
                    <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
                      <Calendar className="w-3 h-3" />
                      Est. {selectedPub.profile.foundedYear}
                    </span>
                  )}
                  {selectedPub.profile?.headquarters && (
                    <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
                      <MapPin className="w-3 h-3" />
                      {selectedPub.profile.headquarters}
                    </span>
                  )}
                  {selectedPub.profile?.websiteUrl && (
                    <a
                      href={selectedPub.profile.websiteUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800 hover:underline"
                    >
                      <ExternalLink className="w-3 h-3" />
                      Website
                    </a>
                  )}
                </div>

                {blurb ? (
                  <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed max-w-3xl">
                    {blurb}
                  </p>
                ) : (
                  <p className="text-xs italic text-slate-400 dark:text-slate-500">
                    No editorial blurb has been written for {selectedPub.name} yet. Admins can add one in the Admin Portal → Publishers tab.
                  </p>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Relationship KPI Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 sm:gap-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 shadow-xs">
            <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              <Layers className="w-3.5 h-3.5 text-indigo-500" />
              <span>Owned Issues</span>
            </div>
            <p className="text-2xl font-black text-slate-900 dark:text-white mt-1.5">
              {selectedPub.ownedCount.toLocaleString()}
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
              {selectedPub.collectionSharePct}% of vault
              {selectedPub.wishlistCount > 0 ? ` • ${selectedPub.wishlistCount} wishlist` : ''}
            </p>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 shadow-xs">
            <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              <BookOpen className="w-3.5 h-3.5 text-emerald-500" />
              <span>Reading Progress</span>
            </div>
            <p className="text-2xl font-black text-slate-900 dark:text-white mt-1.5">
              {selectedPub.readPct}%
            </p>
            <div className="w-full h-1.5 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden mt-1.5">
              <div
                className="h-full rounded-full transition-all"
                style={{ width: `${selectedPub.readPct}%`, backgroundColor: accent }}
              />
            </div>
            <p className="text-[10px] text-slate-500 dark:text-slate-400 mt-1">
              {selectedPub.readCount} read • {selectedPub.readingCount} reading • {selectedPub.unreadCount} unread
            </p>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 shadow-xs">
            <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              <Trophy className="w-3.5 h-3.5 text-amber-500" />
              <span>Series Collected</span>
            </div>
            <p className="text-2xl font-black text-slate-900 dark:text-white mt-1.5">
              {selectedPub.seriesCount}
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
              {selectedPub.completedRunsCount} complete run{selectedPub.completedRunsCount === 1 ? '' : 's'}
            </p>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 shadow-xs">
            <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              <DollarSign className="w-3.5 h-3.5 text-emerald-600" />
              <span>Est. Value</span>
            </div>
            <p className="text-2xl font-black text-slate-900 dark:text-white mt-1.5">
              ${formatCurrency(selectedPub.totalValue)}
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
              Avg ${formatCurrency(selectedPub.avgValue)} ({selectedPub.valuedCount} priced)
            </p>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 shadow-xs col-span-2 lg:col-span-1">
            <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              <Calendar className="w-3.5 h-3.5 text-violet-500" />
              <span>Era Span</span>
            </div>
            <p className="text-2xl font-black text-slate-900 dark:text-white mt-1.5">
              {selectedPub.earliestYear && selectedPub.latestYear
                ? selectedPub.earliestYear === selectedPub.latestYear
                  ? `${selectedPub.earliestYear}`
                  : `${selectedPub.earliestYear}–${selectedPub.latestYear}`
                : '—'}
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
              {selectedPub.eraBreakdown.length} decade{selectedPub.eraBreakdown.length === 1 ? '' : 's'} represented
            </p>
          </div>
        </div>

        {/* Most Collected Series */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-xs space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-amber-500" />
                <span>Most Collected Series</span>
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Your deepest {selectedPub.name} runs ranked by owned issues.
              </p>
            </div>
            <span className="text-xs font-semibold text-slate-400">
              Showing {Math.min(8, selectedPub.topSeries.length)} of {selectedPub.seriesCount}
            </span>
          </div>

          {selectedPub.topSeries.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-400 border border-dashed border-slate-200 dark:border-slate-800 rounded-xl">
              No owned issues from {selectedPub.name} in your collection yet.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
              {selectedPub.topSeries.slice(0, 8).map((series) => (
                <button
                  key={series.seriesName}
                  type="button"
                  onClick={() => onViewSeriesInCatalog?.(series.seriesName)}
                  className="group text-left bg-slate-50 dark:bg-slate-800/60 hover:bg-white dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700/80 rounded-xl p-3 flex gap-3 transition-all hover:shadow-md cursor-pointer"
                >
                  <div className="w-12 h-18 rounded-lg overflow-hidden bg-slate-200 dark:bg-slate-700 shrink-0 border border-slate-200 dark:border-slate-600">
                    <img
                      src={getComicCoverUrl(series.sampleCoverImage || undefined)}
                      alt={series.seriesName}
                      loading="lazy"
                      decoding="async"
                      onError={handleImageError}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                    />
                  </div>
                  <div className="min-w-0 flex-1 flex flex-col justify-between">
                    <div>
                      <h4 className="text-xs font-bold text-slate-900 dark:text-slate-100 line-clamp-2 group-hover:text-indigo-600 dark:group-hover:text-indigo-400 transition-colors">
                        {series.seriesName}
                      </h4>
                      <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 mt-0.5">
                        {series.ownedCount} owned
                        {series.totalIssues > 0 ? ` / ${series.totalIssues}` : ''}
                      </p>
                    </div>
                    <div className="space-y-1 mt-2">
                      {series.totalIssues > 0 ? (
                        <>
                          <div className="flex items-center justify-between text-[10px] font-bold">
                            <span className={series.isComplete ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-500 dark:text-slate-400'}>
                              {series.isComplete ? '100% Complete' : `${series.completionPct}% Run`}
                            </span>
                            <span className="text-slate-400">{series.readPct}% read</span>
                          </div>
                          <div className="w-full h-1.5 bg-slate-200 dark:bg-slate-700 rounded-full overflow-hidden">
                            <div
                              className="h-full rounded-full"
                              style={{
                                width: `${series.completionPct}%`,
                                backgroundColor: series.isComplete ? '#10B981' : accent,
                              }}
                            />
                          </div>
                        </>
                      ) : (
                        <div className="text-[10px] text-slate-400 font-semibold">
                          {series.readPct}% read
                        </div>
                      )}
                    </div>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Featured Creators */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-xs space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Palette className="w-4 h-4 text-violet-500" />
                <span>Featured Creators for {selectedPub.name}</span>
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Click any creator to filter your Catalog to their {selectedPub.name} issues.
              </p>
            </div>
            <div className="flex items-center bg-slate-100 dark:bg-slate-800 p-1 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-bold">
              <button
                type="button"
                onClick={() => setCreatorTab('artists_writers')}
                className={`px-3 py-1 rounded-md transition-colors cursor-pointer ${
                  creatorTab === 'artists_writers'
                    ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                Artists & Writers
              </button>
              <button
                type="button"
                onClick={() => setCreatorTab('covers')}
                className={`px-3 py-1 rounded-md transition-colors cursor-pointer ${
                  creatorTab === 'covers'
                    ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                Cover Artists ({selectedPub.topCoverArtists.length})
              </button>
            </div>
          </div>

          {creatorTab === 'artists_writers' ? (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              {/* Top Pencillers / Artists */}
              <div className="space-y-2.5">
                <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                  <Palette className="w-3.5 h-3.5 text-pink-500" />
                  <span>Featured Pencillers / Artists</span>
                </h4>
                {selectedPub.topArtists.length === 0 ? (
                  <p className="text-xs text-slate-400 py-4">No artist credits recorded yet.</p>
                ) : (
                  <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                    {selectedPub.topArtists.slice(0, 6).map((creator, idx) => (
                      <button
                        key={creator.name}
                        type="button"
                        onClick={() => onViewPublisherInCatalog?.(selectedPub.name, creator.name)}
                        className="w-full px-3.5 py-2.5 bg-slate-50/60 dark:bg-slate-800/40 hover:bg-indigo-50/60 dark:hover:bg-indigo-950/40 flex items-center justify-between gap-3 text-left transition-colors cursor-pointer"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className="w-5 h-5 rounded-full bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200 text-[10px] font-black flex items-center justify-center shrink-0">
                            {idx + 1}
                          </span>
                          <div className="min-w-0">
                            <div className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                              {creator.name}
                            </div>
                            {creator.topSeries && (
                              <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                                Top: {creator.topSeries}
                              </div>
                            )}
                          </div>
                        </div>
                        <span className="text-[11px] font-black px-2 py-0.5 rounded-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 shrink-0">
                          {creator.issueCount} {creator.issueCount === 1 ? 'issue' : 'issues'}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Top Writers */}
              <div className="space-y-2.5">
                <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                  <PenTool className="w-3.5 h-3.5 text-indigo-500" />
                  <span>Featured Writers</span>
                </h4>
                {selectedPub.topWriters.length === 0 ? (
                  <p className="text-xs text-slate-400 py-4">No writer credits recorded yet.</p>
                ) : (
                  <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                    {selectedPub.topWriters.slice(0, 6).map((creator, idx) => (
                      <button
                        key={creator.name}
                        type="button"
                        onClick={() => onViewPublisherInCatalog?.(selectedPub.name, creator.name)}
                        className="w-full px-3.5 py-2.5 bg-slate-50/60 dark:bg-slate-800/40 hover:bg-indigo-50/60 dark:hover:bg-indigo-950/40 flex items-center justify-between gap-3 text-left transition-colors cursor-pointer"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className="w-5 h-5 rounded-full bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200 text-[10px] font-black flex items-center justify-center shrink-0">
                            {idx + 1}
                          </span>
                          <div className="min-w-0">
                            <div className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                              {creator.name}
                            </div>
                            {creator.topSeries && (
                              <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                                Top: {creator.topSeries}
                              </div>
                            )}
                          </div>
                        </div>
                        <span className="text-[11px] font-black px-2 py-0.5 rounded-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 shrink-0">
                          {creator.issueCount} {creator.issueCount === 1 ? 'issue' : 'issues'}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div>
              {selectedPub.topCoverArtists.length === 0 ? (
                <p className="text-xs text-slate-400 py-4">No cover artist credits recorded yet.</p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                  {selectedPub.topCoverArtists.map((creator, idx) => (
                    <button
                      key={creator.name}
                      type="button"
                      onClick={() => onViewPublisherInCatalog?.(selectedPub.name, creator.name)}
                      className="px-3.5 py-2.5 bg-slate-50 dark:bg-slate-800/50 hover:bg-indigo-50/60 dark:hover:bg-indigo-950/40 border border-slate-200 dark:border-slate-700 rounded-xl flex items-center justify-between gap-2 text-left transition-colors cursor-pointer"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="text-[10px] font-black text-slate-400">#{idx + 1}</span>
                        <span className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                          {creator.name}
                        </span>
                      </div>
                      <span className="text-[11px] font-black text-slate-600 dark:text-slate-300 shrink-0">
                        {creator.issueCount}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Insights Row: Era Chart + Format/Box Footprint + Top Key Issues */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          {/* Era / Decade Chart */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-xs space-y-3">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              Publication Era Distribution
            </h3>
            {selectedPub.eraBreakdown.length === 0 ? (
              <p className="text-xs text-slate-400 py-10 text-center">No publication years recorded.</p>
            ) : (
              <div className="h-56 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={selectedPub.eraBreakdown} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
                    <XAxis dataKey="decade" tick={{ fontSize: 11 }} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#0f172a',
                        borderColor: '#334155',
                        borderRadius: '0.75rem',
                        fontSize: '12px',
                        color: '#f8fafc',
                      }}
                    />
                    <Bar dataKey="count" name="Issues" fill={accent} radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>

          {/* Formats & Storage Box Footprint */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-xs space-y-5">
            <div className="space-y-2.5">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                <Layers className="w-4 h-4 text-indigo-500" />
                <span>Formats</span>
              </h3>
              {selectedPub.formatBreakdown.length === 0 ? (
                <p className="text-xs text-slate-400">No formats recorded.</p>
              ) : (
                <div className="space-y-2">
                  {selectedPub.formatBreakdown.slice(0, 4).map((item) => (
                    <div key={item.format} className="space-y-1">
                      <div className="flex justify-between text-[11px] font-semibold">
                        <span className="text-slate-700 dark:text-slate-300 truncate">{item.format}</span>
                        <span className="text-slate-500 dark:text-slate-400">{item.count}</span>
                      </div>
                      <div className="w-full h-1.5 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                        <div
                          className="h-full rounded-full"
                          style={{
                            width: `${Math.max(4, Math.round((item.count / maxFormatCount) * 100))}%`,
                            backgroundColor: accent,
                          }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="space-y-2.5 pt-3 border-t border-slate-100 dark:border-slate-800">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                <Boxes className="w-4 h-4 text-emerald-500" />
                <span>Storage Box Footprint</span>
              </h3>
              {selectedPub.boxDistribution.length === 0 ? (
                <p className="text-xs text-slate-400">No box assignments yet.</p>
              ) : (
                <div className="space-y-2">
                  {selectedPub.boxDistribution.slice(0, 4).map((box) => (
                    <div key={box.boxId} className="space-y-1">
                      <div className="flex justify-between text-[11px] font-semibold">
                        <span className="text-slate-700 dark:text-slate-300 truncate">{box.boxName}</span>
                        <span className="text-slate-500 dark:text-slate-400">{box.count}</span>
                      </div>
                      <div className="w-full h-1.5 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                        <div
                          className="h-full rounded-full bg-emerald-500"
                          style={{
                            width: `${Math.max(4, Math.round((box.count / maxBoxCount) * 100))}%`,
                          }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Top Key / Highest Value Issues */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-xs space-y-3">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
              <DollarSign className="w-4 h-4 text-amber-500" />
              <span>Highest-Value Issues</span>
            </h3>
            {selectedPub.topValuedComics.length === 0 ? (
              <p className="text-xs text-slate-400 py-8 text-center">No valued issues from this publisher yet.</p>
            ) : (
              <div className="space-y-2.5">
                {selectedPub.topValuedComics.map((comic) => {
                  const val =
                    comic.estimatedValue != null && !Number.isNaN(Number(comic.estimatedValue))
                      ? Number(comic.estimatedValue)
                      : 0;
                  return (
                    <div
                      key={comic.id}
                      className="flex items-center gap-2.5 p-2 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-700/70"
                    >
                      <img
                        src={getComicCoverUrl(comic.coverImageOverride || comic.coverImage)}
                        alt={comic.title}
                        loading="lazy"
                        decoding="async"
                        onError={handleImageError}
                        referrerPolicy="no-referrer"
                        className="w-9 h-13 object-cover rounded shrink-0 border border-slate-200 dark:border-slate-600"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                          {comic.fullTitle || `${comic.title} #${comic.issueNumber}`}
                        </div>
                        <div className="text-[10px] text-slate-500 dark:text-slate-400">
                          {comic.condition || 'Unrated'}
                          {comic.publicationYear ? ` • ${comic.publicationYear}` : ''}
                        </div>
                      </div>
                      <span className="text-xs font-black text-emerald-700 dark:text-emerald-400 shrink-0">
                        ${formatCurrency(val)}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  // =========================================================================
  // DIRECTORY VIEW
  // =========================================================================
  return (
    <div className="space-y-5" data-testid="publisher-showcase-directory">
      {/* Toolbar */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-xs space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <span className="p-1.5 rounded-lg bg-indigo-100 dark:bg-indigo-950/70 text-indigo-700 dark:text-indigo-300">
                <Building2 className="w-4 h-4" />
              </span>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                Publisher Showcase & Vault Insights
              </h3>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Explore editorial histories paired with your personal collection stats across {ownedPublishersCount} collected publisher{ownedPublishersCount === 1 ? '' : 's'}.
            </p>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={() => setShowAllCanonical(false)}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition-colors cursor-pointer ${
                !showAllCanonical
                  ? 'bg-slate-900 dark:bg-indigo-600 text-white border-transparent'
                  : 'bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
              }`}
            >
              My Publishers ({ownedPublishersCount})
            </button>
            <button
              type="button"
              onClick={() => setShowAllCanonical(true)}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition-colors cursor-pointer ${
                showAllCanonical
                  ? 'bg-slate-900 dark:bg-indigo-600 text-white border-transparent'
                  : 'bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
              }`}
            >
              All Canonical ({analytics.length})
            </button>
            {onOpenAdminPublishers && (
              <button
                type="button"
                onClick={() => onOpenAdminPublishers()}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-bold border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
              >
                <Edit3 className="w-3.5 h-3.5" />
                <span>Manage</span>
              </button>
            )}
          </div>
        </div>

        <div className="flex flex-col sm:flex-row gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search publishers..."
              className="w-full pl-9 pr-9 py-2 text-xs rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                aria-label="Clear search"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as DirectorySort)}
            aria-label="Sort Publishers By"
            className="px-3 py-2 text-xs font-bold rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 cursor-pointer"
          >
            <option value="owned">Sort: Most Collected</option>
            <option value="value">Sort: Highest Value</option>
            <option value="readPct">Sort: Highest Read %</option>
            <option value="alpha">Sort: Alphabetical (A–Z)</option>
          </select>
        </div>
      </div>

      {/* Directory Grid */}
      {filteredDirectory.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 border border-dashed border-slate-300 dark:border-slate-700 rounded-2xl p-12 text-center space-y-2">
          <Building2 className="w-8 h-8 mx-auto text-slate-400" />
          <p className="text-sm font-bold text-slate-700 dark:text-slate-200">No publishers match your filter</p>
          <p className="text-xs text-slate-400">
            Try clearing the search query or switching to &ldquo;All Canonical&rdquo;.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredDirectory.map((pub) => {
            const accent = pub.profile?.accentColor || '#6366F1';
            const blurb = (pub.profile?.blurb || '').trim();
            return (
              <button
                key={pub.slug}
                type="button"
                data-testid={`publisher-card-${pub.slug}`}
                onClick={() => setSelectedSlug(pub.slug)}
                className="group relative text-left bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden shadow-xs hover:shadow-md hover:border-slate-300 dark:hover:border-slate-700 transition-all cursor-pointer flex flex-col"
              >
                <div className="h-1.5 w-full" style={{ backgroundColor: accent }} />
                <div className="p-5 flex-1 flex flex-col gap-3.5">
                  <div className="flex items-start gap-3.5">
                    <PublisherLogoPlaque
                      name={pub.name}
                      slug={pub.slug}
                      logoUrl={pub.profile?.logoUrl}
                      accentColor={accent}
                      size="md"
                    />
                    <div className="min-w-0 flex-1">
                      <h4 className="text-base font-black text-slate-900 dark:text-white group-hover:text-indigo-600 dark:group-hover:text-indigo-400 transition-colors truncate">
                        {pub.name}
                      </h4>
                      <div className="flex flex-wrap items-center gap-1.5 mt-1 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                        {pub.profile?.foundedYear && <span>Est. {pub.profile.foundedYear}</span>}
                        {pub.profile?.foundedYear && pub.ownedCount > 0 && <span>•</span>}
                        <span>{pub.seriesCount} series</span>
                      </div>
                    </div>
                  </div>

                  {blurb ? (
                    <p className="text-xs text-slate-600 dark:text-slate-400 line-clamp-2 leading-relaxed">
                      {blurb}
                    </p>
                  ) : (
                    <p className="text-xs italic text-slate-400 dark:text-slate-500">
                      Canonical blurb not yet added.
                    </p>
                  )}

                  <div className="mt-auto pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-bold text-slate-900 dark:text-slate-100">
                        {pub.ownedCount.toLocaleString()} owned
                      </span>
                      <span className="font-bold text-emerald-700 dark:text-emerald-400">
                        ${formatCurrency(pub.totalValue)}
                      </span>
                    </div>
                    <div className="space-y-1">
                      <div className="flex justify-between text-[10px] font-bold text-slate-500 dark:text-slate-400">
                        <span>{pub.readPct}% read</span>
                        <span>{pub.collectionSharePct}% of vault</span>
                      </div>
                      <div className="w-full h-1.5 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                        <div
                          className="h-full rounded-full transition-all"
                          style={{ width: `${pub.readPct}%`, backgroundColor: accent }}
                        />
                      </div>
                    </div>
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};
