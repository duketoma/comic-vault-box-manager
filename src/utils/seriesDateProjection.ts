import { ComicBook } from '../types';
import { MONTH_NAMES, MonthName, getMonthIndex } from './dateUtils';
import {
  parseIntegerIssueNumber,
  isAnnualComic,
  isYearDesignatedAnnual,
  extractAnnualNumber,
} from './comicSortUtils';

export interface ProjectedIssueDate {
  publicationYear: number;
  publicationMonth?: MonthName;
  referenceComic?: ComicBook;
  isProjected: boolean;
}

/**
 * Projects the publication year and month for a target issue number in a series,
 * assuming a regular monthly release cadence (1 issue per month).
 * 
 * It anchors to the nearest existing series issue that has valid publication dates.
 */
export function projectSeriesIssueDate(
  targetIssueNumber: number,
  existingSeriesComics: ComicBook[]
): ProjectedIssueDate {
  // Filter for regular numbered comics (non-annuals) with valid year
  const candidates = existingSeriesComics.filter((c) => {
    if (isAnnualComic(c)) return false;
    const num = parseIntegerIssueNumber(c.issueNumber);
    if (isNaN(num)) return false;
    return typeof c.publicationYear === 'number' && c.publicationYear >= 1900 && c.publicationYear <= 2100;
  });

  if (candidates.length === 0) {
    // Fallback: any comic in the series with publicationYear
    const fallbackYearComic = existingSeriesComics.find(
      (c) => typeof c.publicationYear === 'number' && c.publicationYear >= 1900
    );
    return {
      publicationYear: fallbackYearComic?.publicationYear || new Date().getFullYear(),
      publicationMonth: undefined,
      isProjected: false,
    };
  }

  // Prefer candidates that have both year AND a valid month
  const withMonth = candidates.filter((c) => getMonthIndex(c.publicationMonth) > 0);
  const pool = withMonth.length > 0 ? withMonth : candidates;

  // Find candidate closest in issue number to targetIssueNumber
  let bestComic = pool[0];
  let bestDist = Math.abs(targetIssueNumber - parseIntegerIssueNumber(pool[0].issueNumber));

  for (let i = 1; i < pool.length; i++) {
    const dist = Math.abs(targetIssueNumber - parseIntegerIssueNumber(pool[i].issueNumber));
    if (dist < bestDist) {
      bestDist = dist;
      bestComic = pool[i];
    }
  }

  const refIssueNum = parseIntegerIssueNumber(bestComic.issueNumber);
  const refYear = bestComic.publicationYear;
  const refMonthIdx = getMonthIndex(bestComic.publicationMonth); // 1-12 or 0

  const issueDiff = targetIssueNumber - refIssueNum; // difference in months

  if (refMonthIdx > 0) {
    // 0-based month index (0 = January)
    const baseMonth0 = refMonthIdx - 1;
    const totalMonths = refYear * 12 + baseMonth0 + issueDiff;
    const projectedYear = Math.floor(totalMonths / 12);
    const projectedMonth0 = ((totalMonths % 12) + 12) % 12;
    const projectedMonth = MONTH_NAMES[projectedMonth0];

    return {
      publicationYear: projectedYear,
      publicationMonth: projectedMonth,
      referenceComic: bestComic,
      isProjected: true,
    };
  } else {
    // No month available on reference comic: assume mid-year (June / July) or calculate year offset
    const totalMonths = refYear * 12 + 6 + issueDiff;
    const projectedYear = Math.floor(totalMonths / 12);
    const projectedMonth0 = ((totalMonths % 12) + 12) % 12;
    const projectedMonth = MONTH_NAMES[projectedMonth0];

    return {
      publicationYear: projectedYear,
      publicationMonth: projectedMonth,
      referenceComic: bestComic,
      isProjected: true,
    };
  }
}

/**
 * Projects the publication year (and month if available) for a target Annual number in a series,
 * assuming a regular annual release cadence (1 Annual per year).
 *
 * Anchors to the nearest existing sequential Annual with a valid year; falls back to the
 * series' earliest dated issue year + (targetAnnualNumber - 1).
 */
export function projectSeriesAnnualDate(
  targetAnnualNumber: number,
  existingSeriesComics: ComicBook[]
): ProjectedIssueDate {
  const datedAnnuals = existingSeriesComics.filter((c) => {
    if (!isAnnualComic(c) || isYearDesignatedAnnual(c)) return false;
    const annNum = extractAnnualNumber(c);
    if (annNum === null || annNum <= 0) return false;
    return typeof c.publicationYear === 'number' && c.publicationYear >= 1900 && c.publicationYear <= 2100;
  });

  if (datedAnnuals.length > 0) {
    let bestAnnual = datedAnnuals[0];
    let bestDist = Math.abs(targetAnnualNumber - (extractAnnualNumber(bestAnnual) ?? 1));
    for (let i = 1; i < datedAnnuals.length; i++) {
      const dist = Math.abs(targetAnnualNumber - (extractAnnualNumber(datedAnnuals[i]) ?? 1));
      if (dist < bestDist) {
        bestDist = dist;
        bestAnnual = datedAnnuals[i];
      }
    }
    const refAnnualNum = extractAnnualNumber(bestAnnual) ?? 1;
    const yearDiff = targetAnnualNumber - refAnnualNum;
    const refMonthIdx = getMonthIndex(bestAnnual.publicationMonth);
    return {
      publicationYear: bestAnnual.publicationYear + yearDiff,
      publicationMonth: refMonthIdx > 0 ? MONTH_NAMES[refMonthIdx - 1] : undefined,
      referenceComic: bestAnnual,
      isProjected: true,
    };
  }

  // Fallback: anchor Annual #1 to the earliest dated comic in the series
  const datedSeriesComics = existingSeriesComics.filter(
    (c) => typeof c.publicationYear === 'number' && c.publicationYear >= 1900 && c.publicationYear <= 2100
  );
  if (datedSeriesComics.length > 0) {
    let earliest = datedSeriesComics[0];
    for (let i = 1; i < datedSeriesComics.length; i++) {
      if (datedSeriesComics[i].publicationYear < earliest.publicationYear) {
        earliest = datedSeriesComics[i];
      }
    }
    return {
      publicationYear: earliest.publicationYear + Math.max(0, targetAnnualNumber - 1),
      publicationMonth: undefined,
      referenceComic: earliest,
      isProjected: true,
    };
  }

  return {
    publicationYear: new Date().getFullYear(),
    publicationMonth: undefined,
    isProjected: false,
  };
}

/**
 * Builds a default Wishlist ComicBook object for a missing issue (or Annual) in a series.
 */
export function buildMissingWishlistComic(options: {
  seriesName: string;
  issueNumber: number | string;
  publisher?: string;
  volume?: string;
  title?: string;
  genre?: string;
  writer?: string;
  artist?: string;
  publicationYear?: number;
  publicationMonth?: string;
  isAnnual?: boolean;
}): ComicBook {
  const numStr = String(options.issueNumber).trim();
  const baseTitle = (
    options.title ||
    options.seriesName
      .replace(/\s*\(Vol\.\s*\d+\)/i, '')
      .replace(/\s*\(\d{4}(?:\s*-\s*\d{4})?\)/i, '')
  ).trim();

  const cleanTitle = options.isAnnual
    ? /\bannual\b/i.test(baseTitle)
      ? baseTitle
      : `${baseTitle || 'Untitled Comic'} Annual`
    : baseTitle;

  return {
    id: `c-wishlist-${Date.now()}-${options.isAnnual ? 'ann-' : ''}${numStr}-${Math.random().toString(36).substr(2, 6)}`,
    title: cleanTitle || 'Untitled Comic',
    seriesName: options.seriesName,
    issueNumber: numStr,
    volume: options.volume || undefined,
    publisher: options.publisher || 'Marvel Comics',
    publicationYear: options.publicationYear || new Date().getFullYear(),
    publicationMonth: options.publicationMonth || undefined,
    genre: options.genre || 'Superhero',
    writer: options.writer || '',
    artist: options.artist || '',
    format: 'Single Issue',
    sizeThickness: 1.0,
    currentBoxId: -1,
    readingStatus: 'Wishlist',
    copiesOwned: 0,
    readCount: 0,
    condition: 'Near Mint',
    coverImage: 'NoImage.webp',
    notes: options.isAnnual
      ? 'Auto-generated wishlist entry for missing series annual'
      : 'Auto-generated wishlist entry for missing series issue',
    tags: [],
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
}
