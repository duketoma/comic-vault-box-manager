import { ComicBook, ComicCondition, ReadingStatus, SeriesIssueTotal } from '../types';
import { formatComicFullTitle } from './comicSortUtils';

export interface MasterSeriesSummary {
  seriesName: string;
  publisher: string;
  volume?: string;
  totalIssueCount: number;
  masterComicCount: number;
  sampleCoverImage?: string;
}

export interface UserOwnershipInput {
  readingStatus: ReadingStatus;
  currentBoxId: number;
  copiesOwned: number;
  condition: ComicCondition;
  purchasePrice?: number;
  estimatedValue?: number;
  valueSource?: string;
  notes?: string;
  tags?: string[];
  coverImageOverride?: string | null;
}

function isUsableCover(url?: string | null): boolean {
  const s = (url || '').trim().toLowerCase();
  return Boolean(s && s !== 'noimage.webp' && s !== 'noimage.png' && !s.includes('noimage'));
}

/**
 * Normalizes a comic series name or title for matching:
 * - lowercases
 * - removes parenthetical year ranges / volume markers (e.g. "(1963 - 1998)", "(2018)", "(Vol. 1)")
 * - strips leading "the "
 * - collapses punctuation and whitespace to single spaces
 */
export function normalizeSeriesKey(value?: string | null): string {
  let s = (value || '').trim().toLowerCase();
  if (!s) return '';
  s = s.replace(/\((?:\s*(?:vol\.?\s*\d+|\d{4}(?:\s*[-–—]\s*(?:\d{4}|present))?)\s*)\)/gi, ' ');
  s = s.replace(/[^\w\s]+/g, ' ');
  s = s.replace(/\s+/g, ' ').trim();
  s = s.replace(/^the\s+/, '');
  return s;
}

/**
 * Extracts a clean display title from a canonical seriesName by removing trailing year ranges.
 */
export function extractBaseSeriesTitle(seriesName?: string | null): string {
  const raw = (seriesName || '').trim();
  if (!raw) return '';
  return raw
    .replace(/\s*\((?:\s*\d{4}(?:\s*[-–—]\s*(?:\d{4}|present))?\s*)\)\s*$/i, '')
    .trim();
}

/**
 * Normalizes an issue number string:
 * - trims and strips leading "#"
 * - lowercases
 * - strips leading zeros from purely numeric issues ("001" -> "1")
 */
export function normalizeIssueNumber(value?: string | null): string {
  const raw = String(value ?? '').trim().replace(/^#+\s*/, '').toLowerCase();
  if (!raw) return '';
  if (/^\d+$/.test(raw)) {
    return String(parseInt(raw, 10));
  }
  return raw;
}

function parseIssueSortValue(issueNumber?: string | null): number {
  const norm = normalizeIssueNumber(issueNumber);
  const match = norm.match(/^(-?\d+(?:\.\d+)?)/);
  return match ? parseFloat(match[1]) : Number.POSITIVE_INFINITY;
}

/**
 * Builds a deduplicated index of Master Catalog series combining `master_comics` and `series_issue_totals`.
 * Keeps distinct `seriesName` runs (e.g., "(1963 - 1998)" vs "(1999 - 2013)") separately selectable.
 */
export function buildMasterSeriesIndex(
  masterComics: ComicBook[] = [],
  seriesTotals: SeriesIssueTotal[] = []
): MasterSeriesSummary[] {
  const byExactSeries = new Map<string, MasterSeriesSummary>();

  const getOrCreate = (
    rawSeriesName: string,
    publisher?: string,
    volume?: string
  ): MasterSeriesSummary => {
    const cleanName = rawSeriesName.trim();
    const key = cleanName.toLowerCase();
    let entry = byExactSeries.get(key);
    if (!entry) {
      entry = {
        seriesName: cleanName,
        publisher: (publisher || '').trim() || 'Unknown Publisher',
        volume: (volume || '').trim() || undefined,
        totalIssueCount: 0,
        masterComicCount: 0,
      };
      byExactSeries.set(key, entry);
    } else {
      if (entry.publisher === 'Unknown Publisher' && publisher && publisher.trim()) {
        entry.publisher = publisher.trim();
      }
      if (!entry.volume && volume && volume.trim()) {
        entry.volume = volume.trim();
      }
    }
    return entry;
  };

  for (const st of seriesTotals) {
    const name = (st?.seriesName || '').trim();
    if (!name) continue;
    const entry = getOrCreate(name, st.publisher, st.volume);
    const count = Number(st.issueCount);
    if (Number.isFinite(count) && count > entry.totalIssueCount) {
      entry.totalIssueCount = count;
    }
  }

  for (const c of masterComics) {
    const name = (c?.seriesName || c?.title || '').trim();
    if (!name) continue;
    const entry = getOrCreate(name, c.publisher, c.volume);
    entry.masterComicCount += 1;
    if (!entry.sampleCoverImage && isUsableCover(c.coverImage)) {
      entry.sampleCoverImage = c.coverImage;
    }
  }

  const results = Array.from(byExactSeries.values()).map((entry) => ({
    ...entry,
    totalIssueCount: Math.max(entry.totalIssueCount, entry.masterComicCount),
  }));

  return results.sort((a, b) => a.seriesName.localeCompare(b.seriesName));
}

/**
 * Finds exact and similar Master Catalog series matching user input (seriesName or title).
 */
export function findMasterSeriesMatches(
  inputSeriesOrTitle: string | null | undefined,
  seriesIndex: MasterSeriesSummary[] = []
): { exactMatch: MasterSeriesSummary | null; similarMatches: MasterSeriesSummary[] } {
  const trimmed = (inputSeriesOrTitle || '').trim();
  if (trimmed.length < 2 || seriesIndex.length === 0) {
    return { exactMatch: null, similarMatches: [] };
  }

  const lowerInput = trimmed.toLowerCase();
  const normInput = normalizeSeriesKey(trimmed);

  let exactMatch: MasterSeriesSummary | null = null;
  const normalizedExact: MasterSeriesSummary[] = [];
  const partialMatches: MasterSeriesSummary[] = [];

  for (const s of seriesIndex) {
    const sLower = (s.seriesName || '').toLowerCase();
    const sNorm = normalizeSeriesKey(s.seriesName);

    if (sLower === lowerInput) {
      exactMatch = s;
      continue;
    }

    if (normInput && sNorm === normInput) {
      normalizedExact.push(s);
      continue;
    }

    if (normInput.length >= 3 && sNorm && (sNorm.includes(normInput) || normInput.includes(sNorm))) {
      partialMatches.push(s);
    }
  }

  if (!exactMatch && normalizedExact.length === 1) {
    exactMatch = normalizedExact[0];
  }

  const similarPool = exactMatch
    ? [...normalizedExact.filter((s) => s !== exactMatch), ...partialMatches]
    : [...normalizedExact, ...partialMatches];

  const rankedSimilar = similarPool
    .sort((a, b) => {
      const aNorm = normalizeSeriesKey(a.seriesName);
      const bNorm = normalizeSeriesKey(b.seriesName);
      const aExact = aNorm === normInput ? 0 : 1;
      const bExact = bNorm === normInput ? 0 : 1;
      if (aExact !== bExact) return aExact - bExact;
      const aPrefix = aNorm.startsWith(normInput) ? 0 : 1;
      const bPrefix = bNorm.startsWith(normInput) ? 0 : 1;
      if (aPrefix !== bPrefix) return aPrefix - bPrefix;
      return b.totalIssueCount - a.totalIssueCount;
    })
    .slice(0, 5);

  return { exactMatch, similarMatches: rankedSimilar };
}

/**
 * Finds canonical Master Catalog comics matching the typed series/title + issue #.
 */
export function findMasterComicMatches(
  query: {
    seriesName?: string;
    title?: string;
    issueNumber?: string;
    volume?: string;
    publisher?: string;
  },
  masterComics: ComicBook[] = []
): { exactMatch: ComicBook | null; candidateMatches: ComicBook[] } {
  const normIssue = normalizeIssueNumber(query.issueNumber);
  const rawSeries = (query.seriesName || '').trim();
  const rawTitle = (query.title || '').trim();
  const targetSeriesKey = normalizeSeriesKey(rawSeries || rawTitle);
  const targetTitleKey = normalizeSeriesKey(rawTitle || rawSeries);

  if (!normIssue || (!targetSeriesKey && !targetTitleKey) || masterComics.length === 0) {
    return { exactMatch: null, candidateMatches: [] };
  }

  const rawSeriesLower = rawSeries.toLowerCase();
  const rawTitleLower = rawTitle.toLowerCase();
  const rawVolLower = (query.volume || '').trim().toLowerCase();
  const rawPubLower = (query.publisher || '').trim().toLowerCase();

  const scored: Array<{ comic: ComicBook; score: number }> = [];

  for (const c of masterComics) {
    if (!c || !c.id) continue;
    if (normalizeIssueNumber(c.issueNumber) !== normIssue) continue;

    const cSeriesLower = (c.seriesName || '').trim().toLowerCase();
    const cTitleLower = (c.title || '').trim().toLowerCase();
    const cSeriesKey = normalizeSeriesKey(c.seriesName || c.title);
    const cTitleKey = normalizeSeriesKey(c.title);

    const keyMatch =
      (targetSeriesKey && (cSeriesKey === targetSeriesKey || cTitleKey === targetSeriesKey)) ||
      (targetTitleKey && (cSeriesKey === targetTitleKey || cTitleKey === targetTitleKey));

    if (!keyMatch) continue;

    let score = 1;
    if (rawSeriesLower && cSeriesLower && cSeriesLower === rawSeriesLower) score += 4;
    if (rawVolLower && (c.volume || '').trim().toLowerCase() === rawVolLower) score += 3;
    if (rawPubLower && (c.publisher || '').trim().toLowerCase() === rawPubLower) score += 2;
    if (rawTitleLower && cTitleLower && cTitleLower === rawTitleLower) score += 2;

    scored.push({ comic: c, score });
  }

  if (scored.length === 0) {
    return { exactMatch: null, candidateMatches: [] };
  }

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return (a.comic.publicationYear || 0) - (b.comic.publicationYear || 0);
  });

  const candidates = scored.slice(0, 6).map((s) => s.comic);
  let exactMatch: ComicBook | null = null;

  if (scored.length === 1) {
    exactMatch = scored[0].comic;
  } else if (scored[0].score > scored[1].score && (rawSeriesLower || rawVolLower)) {
    exactMatch = scored[0].comic;
  }

  return { exactMatch, candidateMatches: candidates };
}

/**
 * Returns comics from `masterComics` belonging to the specified series, sorted by issue order.
 */
export function getMasterIssuesForSeries(
  seriesName: string | null | undefined,
  masterComics: ComicBook[] = []
): ComicBook[] {
  const raw = (seriesName || '').trim();
  if (!raw || masterComics.length === 0) return [];
  const lower = raw.toLowerCase();
  const norm = normalizeSeriesKey(raw);

  const exactMatches = masterComics.filter(
    (c) => (c.seriesName || '').trim().toLowerCase() === lower
  );
  const pool =
    exactMatches.length > 0
      ? exactMatches
      : masterComics.filter(
          (c) => norm && normalizeSeriesKey(c.seriesName || c.title) === norm
        );

  return [...pool].sort((a, b) => {
    const numDiff = parseIssueSortValue(a.issueNumber) - parseIssueSortValue(b.issueNumber);
    if (numDiff !== 0) return numDiff;
    return String(a.issueNumber || '').localeCompare(String(b.issueNumber || ''));
  });
}

/**
 * Builds a user-owned collection entry linked to a canonical Master Catalog comic.
 * Enforces Rule 13 (Box -1 / 0 copies for Wishlist; Box >= 0 / >= 1 copy for Owned).
 */
export function buildUserComicFromMaster(
  masterComic: ComicBook,
  ownership: UserOwnershipInput
): ComicBook {
  const isWishlist = ownership.readingStatus === 'Wishlist';
  const rawBox = Number(ownership.currentBoxId);
  const finalBoxId = isWishlist
    ? -1
    : Number.isFinite(rawBox) && rawBox >= 0
      ? rawBox
      : 0;
  const finalCopies = isWishlist ? 0 : Math.max(1, Number(ownership.copiesOwned) || 1);

  const masterCoverImage = masterComic.masterCoverImage || masterComic.coverImage || 'NoImage.webp';
  const masterCoverImageFull =
    masterComic.masterCoverImageFull || masterComic.coverImageFull || undefined;
  const cleanOverride =
    ownership.coverImageOverride &&
    isUsableCover(ownership.coverImageOverride) &&
    ownership.coverImageOverride !== masterCoverImage
      ? ownership.coverImageOverride.trim()
      : undefined;

  const nowIso = new Date().toISOString();
  const hasEstimatedValue =
    ownership.estimatedValue != null &&
    !Number.isNaN(Number(ownership.estimatedValue)) &&
    Number.isFinite(Number(ownership.estimatedValue));

  const finalEstimatedValue = hasEstimatedValue
    ? Number(ownership.estimatedValue)
    : masterComic.estimatedValue;

  return {
    id: masterComic.id,
    masterComicId: masterComic.id,
    // Canonical bibliographic metadata copied verbatim from master
    title: masterComic.title,
    issueNumber: masterComic.issueNumber,
    volume: masterComic.volume,
    seriesName: masterComic.seriesName,
    fullTitle:
      masterComic.fullTitle ||
      formatComicFullTitle({
        title: masterComic.title,
        issueNumber: masterComic.issueNumber,
        seriesName: masterComic.seriesName,
      }),
    publisher: masterComic.publisher,
    publicationYear: masterComic.publicationYear,
    publicationMonth: masterComic.publicationMonth,
    publicationDate: masterComic.publicationDate,
    genre: masterComic.genre || '',
    writer: masterComic.writer || '',
    artist: masterComic.artist || '',
    coverArtist: masterComic.coverArtist,
    creatorContributions: Array.isArray(masterComic.creatorContributions)
      ? [...masterComic.creatorContributions]
      : [],
    characterAppearances: Array.isArray(masterComic.characterAppearances)
      ? [...masterComic.characterAppearances]
      : [],
    format: masterComic.format || 'Single Issue',
    sizeThickness:
      masterComic.sizeThickness != null && Number.isFinite(Number(masterComic.sizeThickness))
        ? Number(masterComic.sizeThickness)
        : 1.0,
    event: masterComic.event,
    // Two-tier covers
    masterCoverImage,
    masterCoverImageFull,
    coverImageOverride: cleanOverride,
    coverImage: cleanOverride || masterCoverImage || 'NoImage.webp',
    coverImageFull: masterCoverImageFull,
    // User ownership fields
    currentBoxId: finalBoxId,
    readingStatus: ownership.readingStatus,
    readCount: ownership.readingStatus === 'Read' ? 1 : 0,
    copiesOwned: finalCopies,
    condition: ownership.condition,
    purchasePrice:
      ownership.purchasePrice != null && Number.isFinite(Number(ownership.purchasePrice))
        ? Number(ownership.purchasePrice)
        : undefined,
    estimatedValue: finalEstimatedValue,
    valueUpdatedAt: hasEstimatedValue ? nowIso : masterComic.valueUpdatedAt,
    valueSource: hasEstimatedValue
      ? ownership.valueSource || 'Manual'
      : masterComic.valueSource,
    notes: ownership.notes?.trim() || undefined,
    tags: Array.isArray(ownership.tags) ? ownership.tags.filter(Boolean) : [],
    inCollection: true,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
}
