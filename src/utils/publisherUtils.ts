import { ComicBook, PublisherProfile, SeriesIssueTotal, StorageBox } from '../types';
import { isArtRole, isWritingRole, splitCreatorNames } from './creatorParser';
import { buildSeriesTotalsMap, lookupSeriesTotal } from './seriesUtils';

const PUBLISHER_SUFFIX_RE = /\s+(comics|entertainment|publications|publishing|press|graphics|studios?)$/i;

/**
 * Converts a publisher name into a stable URL-safe slug.
 * e.g. "Dark Horse Comics" -> "dark-horse-comics"
 */
export function slugifyPublisher(name: string | null | undefined): string {
  const cleaned = String(name || '')
    .trim()
    .toLowerCase()
    .replace(/['’"`]/g, '')
    .replace(/[^a-z0-9\s-]/g, ' ')
    .replace(/[\s_-]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return cleaned || 'unknown-publisher';
}

function stripPublisherSuffix(value: string): string {
  return value.trim().toLowerCase().replace(PUBLISHER_SUFFIX_RE, '').trim();
}

/**
 * Resolves a raw publisher string against canonical PublisherProfile records.
 * Matching order:
 * 1. Exact case-insensitive match on name
 * 2. Exact case-insensitive match on aliases
 * 3. Exact slug match
 * 4. Normalized base name match (stripping trailing "Comics"/"Entertainment"/etc.)
 */
export function findPublisherProfile(
  publisherName: string | null | undefined,
  profiles: PublisherProfile[] = []
): PublisherProfile | null {
  if (!publisherName || !Array.isArray(profiles) || profiles.length === 0) {
    return null;
  }
  const raw = String(publisherName).trim();
  if (!raw) return null;
  const lower = raw.toLowerCase();
  const slug = slugifyPublisher(raw);

  // 1. Exact name match
  for (const p of profiles) {
    if ((p.name || '').trim().toLowerCase() === lower) {
      return p;
    }
  }

  // 2. Exact alias match
  for (const p of profiles) {
    if (Array.isArray(p.aliases)) {
      for (const alias of p.aliases) {
        if ((alias || '').trim().toLowerCase() === lower) {
          return p;
        }
      }
    }
  }

  // 3. Slug match
  for (const p of profiles) {
    if ((p.slug || '').trim().toLowerCase() === slug) {
      return p;
    }
  }

  // 4. Normalized base match (e.g., "Marvel" matches "Marvel Comics")
  const rawBase = stripPublisherSuffix(raw);
  if (rawBase.length >= 2) {
    for (const p of profiles) {
      const nameBase = stripPublisherSuffix(p.name || '');
      if (nameBase && nameBase === rawBase) {
        return p;
      }
      if (Array.isArray(p.aliases)) {
        for (const alias of p.aliases) {
          const aliasBase = stripPublisherSuffix(alias || '');
          if (aliasBase && aliasBase === rawBase) {
            return p;
          }
        }
      }
    }
  }

  return null;
}

export interface PublisherSeriesStat {
  seriesName: string;
  ownedCount: number;
  readCount: number;
  readPct: number;
  totalIssues: number;
  completionPct: number;
  isComplete: boolean;
  sampleCoverImage: string | null;
}

export interface PublisherCreatorStat {
  name: string;
  issueCount: number;
  topSeries: string;
}

export interface PublisherEraBucket {
  decade: string;
  count: number;
}

export interface PublisherFormatBucket {
  format: string;
  count: number;
}

export interface PublisherBoxBucket {
  boxId: number;
  boxName: string;
  count: number;
}

export interface PublisherAnalytics {
  slug: string;
  name: string;
  profile: PublisherProfile | null;
  ownedCount: number;
  wishlistCount: number;
  readCount: number;
  readingCount: number;
  unreadCount: number;
  readPct: number;
  collectionSharePct: number;
  totalValue: number;
  valuedCount: number;
  avgValue: number;
  topValuedComics: ComicBook[];
  seriesCount: number;
  completedRunsCount: number;
  topSeries: PublisherSeriesStat[];
  topArtists: PublisherCreatorStat[];
  topWriters: PublisherCreatorStat[];
  topCoverArtists: PublisherCreatorStat[];
  eraBreakdown: PublisherEraBucket[];
  formatBreakdown: PublisherFormatBucket[];
  boxDistribution: PublisherBoxBucket[];
  earliestYear: number | null;
  latestYear: number | null;
}

interface SeriesAccumulator {
  seriesName: string;
  volume?: string;
  title: string;
  ownedCount: number;
  readCount: number;
  sampleCoverImage: string | null;
}

interface CreatorAccumulator {
  name: string;
  comicIds: Set<string>;
  seriesCounts: Map<string, number>;
}

interface PublisherAccumulator {
  slug: string;
  name: string;
  profile: PublisherProfile | null;
  ownedCount: number;
  wishlistCount: number;
  readCount: number;
  readingCount: number;
  unreadCount: number;
  totalValue: number;
  valuedCount: number;
  valuedComics: { comic: ComicBook; value: number }[];
  seriesMap: Map<string, SeriesAccumulator>;
  artistMap: Map<string, CreatorAccumulator>;
  writerMap: Map<string, CreatorAccumulator>;
  coverArtistMap: Map<string, CreatorAccumulator>;
  decadeMap: Map<number, number>;
  formatMap: Map<string, number>;
  boxMap: Map<number, number>;
  earliestYear: number | null;
  latestYear: number | null;
}

function isUsableCoverImage(url?: string | null): boolean {
  if (!url || typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (!trimmed) return false;
  const lower = trimmed.toLowerCase();
  if (lower.includes('noimage')) return false;
  if (trimmed.includes('1h-E8ndmQeDajXJaZKqRW9JU9PjXZH0jX')) return false;
  return true;
}

function recordCreator(
  map: Map<string, CreatorAccumulator>,
  rawName: string,
  comicId: string,
  seriesName: string
): void {
  const key = rawName.trim().toLowerCase();
  if (!key) return;
  let acc = map.get(key);
  if (!acc) {
    acc = {
      name: rawName.trim(),
      comicIds: new Set<string>(),
      seriesCounts: new Map<string, number>(),
    };
    map.set(key, acc);
  }
  if (!acc.comicIds.has(comicId)) {
    acc.comicIds.add(comicId);
    if (seriesName) {
      acc.seriesCounts.set(seriesName, (acc.seriesCounts.get(seriesName) || 0) + 1);
    }
  }
}

function finalizeCreators(map: Map<string, CreatorAccumulator>, limit = 10): PublisherCreatorStat[] {
  const rows: PublisherCreatorStat[] = [];
  for (const acc of map.values()) {
    let topSeries = '';
    let maxSeriesCount = 0;
    for (const [sName, cnt] of acc.seriesCounts.entries()) {
      if (cnt > maxSeriesCount) {
        maxSeriesCount = cnt;
        topSeries = sName;
      }
    }
    rows.push({
      name: acc.name,
      issueCount: acc.comicIds.size,
      topSeries,
    });
  }
  rows.sort((a, b) => b.issueCount - a.issueCount || a.name.localeCompare(b.name));
  return rows.slice(0, limit);
}

/**
 * Single-pass collection aggregator producing publisher-centric analytics.
 * Respects GEMINI.md Rules 3 & 4 (defensive null/NaN guards & single pass over comics).
 */
export function computePublisherAnalytics(
  comics: ComicBook[] = [],
  boxes: StorageBox[] = [],
  seriesTotals: SeriesIssueTotal[] = [],
  profiles: PublisherProfile[] = []
): PublisherAnalytics[] {
  const pubMap = new Map<string, PublisherAccumulator>();
  const boxNameMap = new Map<number, string>();

  for (const b of boxes) {
    if (b && typeof b.id === 'number') {
      boxNameMap.set(b.id, b.name || `Box #${b.id}`);
    }
  }

  const getOrCreatePub = (rawName: string, profile: PublisherProfile | null): PublisherAccumulator => {
    const slug = profile?.slug || slugifyPublisher(rawName);
    let acc = pubMap.get(slug);
    if (!acc) {
      acc = {
        slug,
        name: profile?.name || rawName,
        profile,
        ownedCount: 0,
        wishlistCount: 0,
        readCount: 0,
        readingCount: 0,
        unreadCount: 0,
        totalValue: 0,
        valuedCount: 0,
        valuedComics: [],
        seriesMap: new Map(),
        artistMap: new Map(),
        writerMap: new Map(),
        coverArtistMap: new Map(),
        decadeMap: new Map(),
        formatMap: new Map(),
        boxMap: new Map(),
        earliestYear: null,
        latestYear: null,
      };
      pubMap.set(slug, acc);
    }
    return acc;
  };

  // Seed canonical profiles first so 0-owned publishers are still represented
  for (const p of profiles) {
    if (p && p.slug && p.name) {
      getOrCreatePub(p.name, p);
    }
  }

  let totalOwnedVault = 0;

  for (let i = 0; i < comics.length; i++) {
    const c = comics[i];
    if (!c) continue;

    const rawPublisher = (c.publisher || '').trim() || 'Unknown Publisher';
    const profile = findPublisherProfile(rawPublisher, profiles);
    const acc = getOrCreatePub(rawPublisher, profile);

    if (c.readingStatus === 'Wishlist') {
      acc.wishlistCount++;
      continue;
    }

    totalOwnedVault++;
    acc.ownedCount++;

    if (c.readingStatus === 'Read') acc.readCount++;
    else if (c.readingStatus === 'Reading') acc.readingCount++;
    else acc.unreadCount++;

    // Valuation (guarded per GEMINI.md Rule 3)
    const estVal = c.estimatedValue != null && !Number.isNaN(Number(c.estimatedValue))
      ? Number(c.estimatedValue)
      : NaN;
    if (Number.isFinite(estVal) && estVal > 0) {
      acc.totalValue += estVal;
      acc.valuedCount++;
      acc.valuedComics.push({ comic: c, value: estVal });
    }

    // Series tracking
    const displaySeriesName = (c.seriesName || c.title || 'Untitled Series').trim();
    const sKey = displaySeriesName.toLowerCase();
    let sAcc = acc.seriesMap.get(sKey);
    if (!sAcc) {
      sAcc = {
        seriesName: displaySeriesName,
        volume: c.volume,
        title: (c.title || displaySeriesName).trim(),
        ownedCount: 0,
        readCount: 0,
        sampleCoverImage: null,
      };
      acc.seriesMap.set(sKey, sAcc);
    }
    sAcc.ownedCount++;
    if (c.readingStatus === 'Read') sAcc.readCount++;
    if (!sAcc.sampleCoverImage) {
      const effectiveCover = c.coverImageOverride || c.coverImage || c.masterCoverImage || null;
      if (isUsableCoverImage(effectiveCover)) {
        sAcc.sampleCoverImage = effectiveCover;
      }
    }

    // Creators tracking
    const comicId = c.id || `${sKey}-${i}`;
    if (c.artist) {
      for (const name of splitCreatorNames(c.artist)) {
        recordCreator(acc.artistMap, name, comicId, displaySeriesName);
      }
    }
    if (c.writer) {
      for (const name of splitCreatorNames(c.writer)) {
        recordCreator(acc.writerMap, name, comicId, displaySeriesName);
      }
    }
    if (c.coverArtist) {
      for (const name of splitCreatorNames(c.coverArtist)) {
        recordCreator(acc.coverArtistMap, name, comicId, displaySeriesName);
      }
    }
    if (Array.isArray(c.creatorContributions)) {
      for (const contrib of c.creatorContributions) {
        if (!contrib || !contrib.creatorName) continue;
        const role = String(contrib.roleName || '');
        const names = splitCreatorNames(contrib.creatorName);
        if (role.toLowerCase().includes('cover')) {
          for (const name of names) {
            recordCreator(acc.coverArtistMap, name, comicId, displaySeriesName);
          }
        }
        if (isArtRole(role)) {
          for (const name of names) {
            recordCreator(acc.artistMap, name, comicId, displaySeriesName);
          }
        }
        if (isWritingRole(role)) {
          for (const name of names) {
            recordCreator(acc.writerMap, name, comicId, displaySeriesName);
          }
        }
      }
    }

    // Year & Decade tracking
    const yearNum = c.publicationYear != null && !Number.isNaN(Number(c.publicationYear))
      ? Number(c.publicationYear)
      : NaN;
    if (Number.isFinite(yearNum) && yearNum >= 1900 && yearNum <= 2100) {
      const decade = Math.floor(yearNum / 10) * 10;
      acc.decadeMap.set(decade, (acc.decadeMap.get(decade) || 0) + 1);
      if (acc.earliestYear === null || yearNum < acc.earliestYear) acc.earliestYear = yearNum;
      if (acc.latestYear === null || yearNum > acc.latestYear) acc.latestYear = yearNum;
    }

    // Format tracking
    const fmt = (c.format || 'Unknown').trim();
    acc.formatMap.set(fmt, (acc.formatMap.get(fmt) || 0) + 1);

    // Box distribution
    const boxId = c.currentBoxId != null && !Number.isNaN(Number(c.currentBoxId))
      ? Number(c.currentBoxId)
      : 0;
    if (boxId >= 0) {
      acc.boxMap.set(boxId, (acc.boxMap.get(boxId) || 0) + 1);
    }
  }

  const totalsMap = buildSeriesTotalsMap(seriesTotals);
  const results: PublisherAnalytics[] = [];

  for (const acc of pubMap.values()) {
    const readPct = acc.ownedCount > 0 ? Math.round((acc.readCount / acc.ownedCount) * 100) : 0;
    const collectionSharePct = totalOwnedVault > 0
      ? Math.round((acc.ownedCount / totalOwnedVault) * 1000) / 10
      : 0;
    const avgValue = acc.valuedCount > 0 ? acc.totalValue / acc.valuedCount : 0;

    // Top valued comics
    acc.valuedComics.sort((a, b) => b.value - a.value);
    const topValuedComics = acc.valuedComics.slice(0, 5).map((v) => v.comic);

    // Series stats
    let completedRunsCount = 0;
    const seriesList: PublisherSeriesStat[] = [];
    for (const sAcc of acc.seriesMap.values()) {
      const totalInfo = lookupSeriesTotal(totalsMap, sAcc.seriesName, sAcc.volume, sAcc.title);
      const totalIssues = totalInfo?.issueCount ? Number(totalInfo.issueCount) : 0;
      const completionPct = totalIssues > 0
        ? Math.min(100, Math.round((sAcc.ownedCount / totalIssues) * 100))
        : 0;
      const isComplete = totalIssues > 0 && sAcc.ownedCount >= totalIssues;
      if (isComplete) completedRunsCount++;

      seriesList.push({
        seriesName: sAcc.seriesName,
        ownedCount: sAcc.ownedCount,
        readCount: sAcc.readCount,
        readPct: sAcc.ownedCount > 0 ? Math.round((sAcc.readCount / sAcc.ownedCount) * 100) : 0,
        totalIssues,
        completionPct,
        isComplete,
        sampleCoverImage: sAcc.sampleCoverImage,
      });
    }
    seriesList.sort((a, b) => b.ownedCount - a.ownedCount || a.seriesName.localeCompare(b.seriesName));

    // Era breakdown
    const eraBreakdown: PublisherEraBucket[] = Array.from(acc.decadeMap.entries())
      .sort((a, b) => a[0] - b[0])
      .map(([decade, count]) => ({ decade: `${decade}s`, count }));

    // Format breakdown
    const formatBreakdown: PublisherFormatBucket[] = Array.from(acc.formatMap.entries())
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .map(([format, count]) => ({ format, count }));

    // Box distribution
    const boxDistribution: PublisherBoxBucket[] = Array.from(acc.boxMap.entries())
      .sort((a, b) => b[1] - a[1] || a[0] - b[0])
      .map(([boxId, count]) => ({
        boxId,
        boxName: boxNameMap.get(boxId) || (boxId === 0 ? 'Box #0: Unallocated / Staging Queue' : `Box #${boxId}`),
        count,
      }));

    results.push({
      slug: acc.slug,
      name: acc.name,
      profile: acc.profile,
      ownedCount: acc.ownedCount,
      wishlistCount: acc.wishlistCount,
      readCount: acc.readCount,
      readingCount: acc.readingCount,
      unreadCount: acc.unreadCount,
      readPct,
      collectionSharePct,
      totalValue: Math.round(acc.totalValue * 100) / 100,
      valuedCount: acc.valuedCount,
      avgValue: Math.round(avgValue * 100) / 100,
      topValuedComics,
      seriesCount: seriesList.length,
      completedRunsCount,
      topSeries: seriesList,
      topArtists: finalizeCreators(acc.artistMap, 10),
      topWriters: finalizeCreators(acc.writerMap, 10),
      topCoverArtists: finalizeCreators(acc.coverArtistMap, 10),
      eraBreakdown,
      formatBreakdown,
      boxDistribution,
      earliestYear: acc.earliestYear,
      latestYear: acc.latestYear,
    });
  }

  results.sort((a, b) => b.ownedCount - a.ownedCount || a.name.localeCompare(b.name));
  return results;
}
