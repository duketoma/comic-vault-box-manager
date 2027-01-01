import type { SyntheticEvent } from 'react';
const noImageAsset =
  typeof import.meta !== 'undefined' && import.meta?.url
    ? new URL('../../assets/NoImage.webp', import.meta.url).href
    : '/assets/NoImage.webp';
import { buildApiUrl } from '../services/apiConfig';
import { isAnnualComic, extractAnnualNumber, parseIssueNumber, isYearDesignatedAnnual, parseVolumeNumber } from './comicSortUtils';
import type { ComicBook } from '../types';

// Utility functions for comic cover images, Google Drive image links, and NoImage.webp placeholder

/** Stored sentinel for comics with no linked cover yet. */
export const DEFAULT_COVER_IMAGE = 'NoImage.webp';

/** Bundled local fallback shown until a Google Drive placeholder is available. */
export const DEFAULT_NO_IMAGE_PLACEHOLDER = noImageAsset;

let globalDriveNoImageUrl: string | null = null;

export function setDriveNoImageUrl(url: string | null) {
  globalDriveNoImageUrl = url;
}

export function getDriveNoImageUrl(): string {
  return globalDriveNoImageUrl || DEFAULT_NO_IMAGE_PLACEHOLDER;
}

export function handleImageError(e: SyntheticEvent<HTMLImageElement, Event>) {
  const img = e.currentTarget;
  const currentSrc = img.src;
  const fallback = getDriveNoImageUrl();

  // If already at fallback, already attempted proxy, or invalid/data/blob URL, fall back to default
  if (
    !currentSrc ||
    currentSrc === fallback ||
    img.dataset.proxyRetried === 'true' ||
    currentSrc.startsWith('data:') ||
    currentSrc.startsWith('blob:') ||
    currentSrc.includes('/api/proxy-image')
  ) {
    img.onerror = null;
    if (img.src !== fallback) {
      img.src = fallback;
    }
    return;
  }

  // Attempt 1 retry via server proxy
  img.dataset.proxyRetried = 'true';
  img.src = buildApiUrl(`/api/proxy-image?url=${encodeURIComponent(currentSrc)}`);
}

/**
 * Extracts Google Drive File ID from various share link formats or raw ID strings
 */
export function extractDriveFileId(urlOrId: string): string | null {
  if (!urlOrId || !urlOrId.trim()) return null;
  const clean = urlOrId.trim();
  const driveMatch =
    clean.match(/\/file\/d\/([a-zA-Z0-9_-]+)/) ||
    clean.match(/\/d\/([a-zA-Z0-9_-]+)/) ||
    clean.match(/[?&]id=([a-zA-Z0-9_-]+)/);

  if (driveMatch && driveMatch[1]) {
    return driveMatch[1];
  }

  // Raw file ID
  if (/^[a-zA-Z0-9_-]{15,}$/.test(clean)) {
    return clean;
  }

  return null;
}

/**
 * Parses Google Drive share link or file ID into a direct displayable image URL
 */
export function formatDriveImageUrl(urlOrId: string, customFallback?: string): string {
  const fallback = customFallback || getDriveNoImageUrl();
  if (!urlOrId || !urlOrId.trim()) return fallback;
  const clean = urlOrId.trim();

  if (clean === DEFAULT_COVER_IMAGE || clean.toLowerCase().includes('noimage')) {
    return fallback;
  }

  if (clean.includes('lh3.googleusercontent.com')) {
    if (clean.includes('=s1000')) {
      return clean.replace('=s1000', '=s800');
    }
    if (!clean.includes('=s')) {
      return `${clean}=s800`;
    }
    return clean;
  }

  const fileId = extractDriveFileId(clean);
  if (fileId) {
    return `https://lh3.googleusercontent.com/d/${fileId}=s800`;
  }

  return clean;
}

/**
 * Safe image resolver that falls back to NoImage.webp placeholder if missing
 */
export function getComicCoverUrl(coverUrlOrComic?: string | { coverImage?: string; coverImageFull?: string } | null, customFallback?: string): string {
  const fallback = customFallback || getDriveNoImageUrl();
  const rawUrl = typeof coverUrlOrComic === 'object' && coverUrlOrComic !== null
    ? (coverUrlOrComic.coverImage || coverUrlOrComic.coverImageFull)
    : coverUrlOrComic;

  if (!rawUrl || typeof rawUrl !== 'string' || !rawUrl.trim() || rawUrl === DEFAULT_COVER_IMAGE || rawUrl.toLowerCase().includes('noimage')) {
    return fallback;
  }
  return formatDriveImageUrl(rawUrl, fallback);
}

export type CoverImageStatusFilter = 'all' | 'none' | 'front' | 'full';

/**
 * Returns true when a cover URL string points to a real image (not empty or NoImage placeholder).
 */
export function hasRealCoverUrl(url?: string | null): boolean {
  if (!url || typeof url !== 'string') return false;
  const clean = url.trim();
  if (!clean) return false;
  const lower = clean.toLowerCase();
  return clean !== DEFAULT_COVER_IMAGE && !lower.includes('noimage');
}

/**
 * Checks whether a comic matches the selected cover image status filter.
 * - 'all': every comic
 * - 'none': neither a real front cover nor a real full/wraparound cover
 * - 'front': has a real front cover (including comics that also have wraparound art)
 * - 'full': has a real full/wraparound cover
 */
export function matchesCoverImageStatus(
  comic: Partial<ComicBook> | null | undefined,
  status: CoverImageStatusFilter
): boolean {
  if (status === 'all') return true;
  if (!comic) return status === 'none';
  const hasFront = hasRealCoverUrl(comic.coverImage);
  const hasFull = hasRealCoverUrl(comic.coverImageFull);
  if (status === 'none') return !hasFront && !hasFull;
  if (status === 'front') return hasFront;
  if (status === 'full') return hasFull;
  return true;
}

/**
 * Checks if a comic book already has a valid, non-placeholder cover image linked.
 * Explicitly makes an exception for NoImage.webp and placeholder images, treating them as unlinked.
 */
export function isComicAlreadyLinked(coverUrl?: string, driveNoImageUrlOrId?: string): boolean {
  if (!coverUrl || !coverUrl.trim()) {
    return false;
  }

  const clean = coverUrl.trim();
  const lower = clean.toLowerCase();

  // If it's NoImage.webp or contains 'noimage' or is the default SVG placeholder, it's NOT linked
  if (
    clean === DEFAULT_COVER_IMAGE ||
    lower.includes('noimage') ||
    clean === DEFAULT_NO_IMAGE_PLACEHOLDER
  ) {
    return false;
  }

  // Check against global Drive NoImage URL if set
  const globalNoImage = getDriveNoImageUrl();
  if (globalNoImage && globalNoImage !== DEFAULT_NO_IMAGE_PLACEHOLDER) {
    if (clean === globalNoImage || clean.includes(globalNoImage)) {
      return false;
    }
    const cleanId = extractDriveFileId(clean);
    const globalNoImageId = extractDriveFileId(globalNoImage);
    if (cleanId && globalNoImageId && cleanId === globalNoImageId) {
      return false;
    }
  }

  // Check against explicitly passed Drive NoImage URL or ID (e.g. from syncResult)
  if (driveNoImageUrlOrId && driveNoImageUrlOrId.trim()) {
    const noImageClean = driveNoImageUrlOrId.trim();
    if (clean === noImageClean || clean.includes(noImageClean)) {
      return false;
    }
    const cleanId = extractDriveFileId(clean);
    const noImageId = extractDriveFileId(noImageClean);
    if (cleanId && noImageId && cleanId === noImageId) {
      return false;
    }
  }

  // The comic already has a valid cover image linked!
  return true;
}

/**
 * Checks if a comic book already has a full cover image linked to a specific Drive file ID or matching filename.
 */
export function isComicFullCoverLinked(coverImageFullUrl?: string, driveFileId?: string, driveFileName?: string): boolean {
  if (!coverImageFullUrl) return false;
  if (driveFileId && coverImageFullUrl.includes(driveFileId)) return true;
  if (driveFileName && coverImageFullUrl.toLowerCase() === driveFileName.toLowerCase()) return true;
  const currentId = extractDriveFileId(coverImageFullUrl);
  return currentId !== null && driveFileId !== undefined && currentId === driveFileId;
}

/**
 * Normalization helper (converts punctuation to spaces and collapses whitespace, strips quotes/apostrophes)
 */
function normalizeText(str: string): string {
  return String(str || '')
    .toLowerCase()
    .replace(/['’`"]/g, '')
    .replace(/[_\-#:;?!*<>|.,/\\\(\)\[\]–—]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function denseText(str: string): string {
  return String(str || '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

function levenshteinDistance(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;

  const row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let prev = i;
    for (let j = 1; j <= b.length; j++) {
      const val = a[i - 1] === b[j - 1] ? row[j - 1] : Math.min(row[j - 1], prev, row[j]) + 1;
      row[j - 1] = prev;
      prev = val;
    }
    row[b.length] = prev;
  }
  return row[b.length];
}

function stripYear(str: string): string {
  return String(str || '')
    .replace(/\s*[\(\[]?\b(19\d\d|20\d\d)(?:\s*[-–]\s*(?:19\d\d|20\d\d|present))?\b[\)\]]?/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function buildIssueRegex(issueStr: string): RegExp | null {
  const clean = String(issueStr || '').replace(/^#/, '').trim();
  if (!clean) return null;

  // Handle fractional issues like "1/2", "1/4", "3/4" matching "1 2", "1-2", "1_2", or "1/2"
  if (clean.includes('/')) {
    const parts = clean.split('/');
    if (parts.length === 2) {
      const [num, den] = parts.map((p) => p.trim());
      return new RegExp(`(?<![0-9a-zA-Z])#?0*${num}[\\s\\-_/]+0*${den}(?![0-9a-zA-Z])`, 'i');
    }
  }

  const numMatch = clean.match(/^(-?\d+)(.*)$/);
  if (numMatch) {
    const isNegative = numMatch[1].startsWith('-');
    const digits = isNegative ? numMatch[1].slice(1) : numMatch[1];
    const suffix = numMatch[2].trim();
    // Strictly distinguish negative issues (e.g. #-1 Flashback) from positive issues (#1)
    const signPrefix = isNegative ? '-\\s*' : '';
    const lookbehind = isNegative ? '(?<![0-9a-zA-Z])' : '(?<![0-9a-zA-Z-])';
    if (!suffix) {
      if (digits === '0') {
        return new RegExp(`${lookbehind}#?${signPrefix}0+(?![0-9a-zA-Z])`, 'i');
      }
      const val = parseInt(digits, 10);
      return new RegExp(`${lookbehind}#?${signPrefix}0*${val}(?![0-9a-zA-Z])`, 'i');
    } else {
      const escapedSuffix = suffix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const val = parseInt(digits, 10);
      return new RegExp(`${lookbehind}#?${signPrefix}0*${val}[\\s\\-_.]*${escapedSuffix}(?![0-9a-zA-Z])`, 'i');
    }
  }

  const escaped = clean.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(?<![0-9a-zA-Z])#?${escaped}(?![0-9a-zA-Z])`, 'i');
}

export interface ParsedFullCoverFileName {
  isStrictFullCover: boolean;
  hasFullWord: boolean;
  title?: string;
  isAnnual?: boolean;
  issueOrYear?: string;
  normalizedFileNameForMatch?: string;
}

/**
 * Checks if any standalone word 'Full' is present in the filename (case-insensitive).
 * Used to strictly exclude 'Full' files from standard front cover matching.
 */
export function hasFullCoverWord(fileName: string): boolean {
  if (!fileName) return false;
  const baseName = fileName.replace(/\.[^/.]+$/, '').trim();
  return /\bfull\b/i.test(baseName);
}

/**
 * Strictly parses a full cover filename according to rules:
 * 1. Regular: <Title> Full #<Issue> or <Title> Full <Issue>
 *    Full MUST be immediately after the title and before the issue number.
 * 2. Annuals: <Title> Annual Full <Year or Issue>
 *    Full MUST be immediately after the title and the word "Annual", and before the year or issue number.
 */
export function parseStrictFullCoverFileName(fileName: string): ParsedFullCoverFileName {
  if (!fileName) return { isStrictFullCover: false, hasFullWord: false };
  const extMatch = fileName.match(/(\.[^/.]+)$/);
  const ext = extMatch ? extMatch[1] : '';
  const baseName = fileName.replace(/\.[^/.]+$/, '').trim();
  const hasFull = /\bfull\b/i.test(baseName);

  // Rule 1: Annual Full
  // e.g. "X-Man Annual Full '96", "Alpha Flight Annual Full #2", "Spider-Man Annual Full 1998"
  const annualMatch = baseName.match(/^(.+?)\s+Annual\s+Full(?:\s+(?:#\s*)?(['’]?\d+.*))?$/i);
  if (annualMatch) {
    const title = annualMatch[1].trim();
    const issueYear = (annualMatch[2] || '').trim();
    return {
      isStrictFullCover: true,
      hasFullWord: true,
      title,
      isAnnual: true,
      issueOrYear: issueYear,
      normalizedFileNameForMatch: `${title} Annual ${issueYear}${ext}`.trim(),
    };
  }

  // Rule 2: Regular Issue Full with optional variant/edition suffix
  // e.g. "Comic Title Full #1", "Action Comics Full #1 (50th Anniversary...)", "Bravura Full #1 2"
  const regularMatch = baseName.match(/^(.+?)\s+Full\s+(?:#\s*)?(-?\d+[a-zA-Z0-9.-]*(?:[\s\-_/]+\d+)?)(?:\s+(.*))?$/i);
  if (regularMatch) {
    const title = regularMatch[1].trim();
    const issue = regularMatch[2].trim();
    const extra = (regularMatch[3] || '').trim();
    return {
      isStrictFullCover: true,
      hasFullWord: true,
      title,
      isAnnual: false,
      issueOrYear: issue,
      normalizedFileNameForMatch: `${title} #${issue}${extra ? ' ' + extra : ''}${ext}`,
    };
  }

  // Rule 3: Trailing Full on unnumbered / standalone / omnibus / book-and-record sets
  // e.g. "Uncanny X-Men Omnibus Vol. 5 HC Full", "Power Records The Amazing Spider-Man... Full"
  const trailingFullMatch = baseName.match(/^(.+?)\s+Full$/i);
  if (trailingFullMatch) {
    const candidateTitle = trailingFullMatch[1].trim();
    // If candidateTitle ends with an issue number (e.g. "#16 Full"), 'Full' was placed after the issue number, which is a format error.
    const endsWithIssue = /(?:#\s*\d+[a-zA-Z0-9.-]*|\bissue\s*\d+[a-zA-Z0-9.-]*)\s*$/i.test(candidateTitle);
    if (!endsWithIssue) {
      return {
        isStrictFullCover: true,
        hasFullWord: true,
        title: candidateTitle,
        isAnnual: false,
        issueOrYear: '',
        normalizedFileNameForMatch: `${candidateTitle}${ext}`,
      };
    }
  }

  return {
    isStrictFullCover: false,
    hasFullWord: hasFull,
  };
}

/**
 * Matches a strictly parsed full cover file against a comic book.
 */
export function doesFullCoverMatchComic(
  parsedFullCover: ParsedFullCoverFileName,
  comic: {
    title: string;
    issueNumber: string | number;
    volume?: string | number;
    seriesName?: string;
    fullTitle?: string;
    publicationYear?: number;
  }
): boolean {
  if (!parsedFullCover.isStrictFullCover || !parsedFullCover.title) {
    return false;
  }

  const comicBookPartial: Partial<ComicBook> = {
    ...comic,
    issueNumber: String(comic.issueNumber ?? ''),
    volume: comic.volume !== undefined ? String(comic.volume) : undefined,
  };

  // If normalizedFileNameForMatch is available, evaluate with scoreFileNameMatch
  if (parsedFullCover.normalizedFileNameForMatch) {
    const score = scoreFileNameMatch(parsedFullCover.normalizedFileNameForMatch, comicBookPartial);
    return score >= 70;
  }

  const normParsedTitle = normalizeText(parsedFullCover.title);
  const normTitle = normalizeText(comic.title || '');
  const normSeries = normalizeText(comic.seriesName || '').replace(/\(.*?\)/g, '').trim();

  // Strip "Annual" and year from comic title to compare series root
  const comicBaseTitle = normTitle.replace(/\bannual.*$/i, '').trim();
  const comicSeriesBase = normSeries.replace(/\bannual.*$/i, '').trim();

  // Exact series/title match (prevents X-Men from matching Uncanny X-Men)
  const exactSeriesMatch =
    comicBaseTitle === normParsedTitle ||
    comicSeriesBase === normParsedTitle ||
    normTitle === normParsedTitle;

  if (!exactSeriesMatch) {
    return false;
  }

  // If Annual
  if (parsedFullCover.isAnnual) {
    const isComicAnnual = isAnnualComic(comicBookPartial);
    if (!isComicAnnual) return false;

    const rawIssueYear = parsedFullCover.issueOrYear.replace(/^[#'’`]/, '').trim();
    const cleanIssue = String(comic.issueNumber || '').replace(/^[#'’`]/, '').trim();

    if (cleanIssue && cleanIssue.toLowerCase() === rawIssueYear.toLowerCase()) {
      return true;
    }

    if (comic.publicationYear) {
      const yearStr = String(comic.publicationYear);
      if (yearStr === rawIssueYear || yearStr.endsWith(rawIssueYear)) {
        return true;
      }
    }

    if (normTitle.includes(rawIssueYear)) {
      return true;
    }

    return false;
  }

  // Regular Issue
  const rawIssue = parsedFullCover.issueOrYear.replace(/^[#]/, '').trim();
  const cleanIssue = String(comic.issueNumber || '').replace(/^[#]/, '').trim();

  if (cleanIssue.toLowerCase() === rawIssue.toLowerCase()) {
    return true;
  }
  const cleanIssueNum = parseInt(cleanIssue, 10);
  const rawIssueNum = parseInt(rawIssue, 10);
  if (!isNaN(cleanIssueNum) && !isNaN(rawIssueNum) && cleanIssueNum === rawIssueNum) {
    return true;
  }

  return false;
}

/**
 * Scores a strictly parsed full cover file against a comic book (0-100).
 */
export function scoreFullCoverMatch(
  parsedFullCover: ParsedFullCoverFileName,
  comic: Partial<ComicBook>
): number {
  if (!parsedFullCover.isStrictFullCover || !parsedFullCover.title) {
    return 0;
  }
  if (parsedFullCover.normalizedFileNameForMatch) {
    return scoreFileNameMatch(parsedFullCover.normalizedFileNameForMatch, comic);
  }
  return doesFullCoverMatchComic(parsedFullCover, comic as any) ? 80 : 0;
}

/**
 * Checks whether a filename indicates an Annual publication.
 */
export function isAnnualFileName(fileName: string): boolean {
  if (!fileName) return false;
  const baseName = fileName.replace(/\.[^/.]+$/, '').trim();
  return /\bannual\b/i.test(baseName);
}

/**
 * Common cover variant and edition descriptors that can appear in filenames
 * (e.g. "Cover A", "Variant", "Foil", "Direct Edition", "Newsstand", "Cvr").
 */
const COVER_VARIANT_DESCRIPTORS_REGEX =
  /\b(cover\s*[a-z0-9]?|cvr\s*[a-z0-9]?|variant\s*(?:cover)?|foil|direct\s*(?:edition)?|newsstand|(?:\d+(?:st|nd|rd|th)\s*)?print(?:ing)?|facsimile|sketch|incentive|virgin|wraparound|trifold)\b/gi;

/**
 * Computes a precision match score (0 to 100) between a Google Drive filename and a comic book.
 * 
 * Score breakdown:
 * - 0: Ineligible mismatch (Annual discrepancy, issue mismatch, full cover mismatch, year conflict, or distinct subseries)
 * - 100: Exact title & exact issue number match
 * - 95: Exact title match ignoring leading article ("The") or punctuation dense-match
 * - 90: Exact title match with volume/year disambiguation matching comic
 * - 85: Exact title match after stripping cover variant descriptors (e.g. Cover A, Variant, Cvr)
 * - 80: Year-designated annual match
 * 
 * Returns score >= 70 for high-confidence matches, or 0 for mismatches.
 */
export function scoreFileNameMatch(
  driveFileName: string,
  comic: Partial<ComicBook>
): number {
  if (!driveFileName || !comic) return 0;

  // 1. Strict Full Cover Check
  if (hasFullCoverWord(driveFileName)) {
    return 0;
  }

  // 2. Strict Annual Consistency: Annual files MUST NOT match baseline issues, and vice-versa
  const fileIsAnnual = isAnnualFileName(driveFileName);
  const comicIsAnnual = isAnnualComic(comic);
  if (fileIsAnnual !== comicIsAnnual) {
    return 0;
  }

  // 3. Strip file extension and normalize "X of Y"
  let baseFileName = driveFileName.replace(/\.[^/.]+$/, '').trim();
  if (!baseFileName) return 0;
  baseFileName = baseFileName.replace(/\b(\d+)\s+of\s+\d+\b/gi, '$1');

  // 4. Year conflict check: if file contains a 4-digit year and comic has a known year
  const comicTitleText = `${comic.title || ''} ${comic.fullTitle || ''} ${comic.seriesName || ''}`;
  const fileYearMatches = Array.from(baseFileName.matchAll(/\b(19\d\d|20\d\d)\b/g));
  for (const match of fileYearMatches) {
    const yearStr = match[1];
    // If the 4-digit number is part of the comic's title or series name (e.g. "2099", "1984"), do not treat it as a publication year filter
    if (comicTitleText.includes(yearStr)) {
      continue;
    }
    const fileYear = parseInt(yearStr, 10);
    let comicYear = comic.publicationYear ? Number(comic.publicationYear) : undefined;
    if (!comicYear && comic.seriesName) {
      const seriesYearMatch = String(comic.seriesName).match(/\b(19\d\d|20\d\d)\b/);
      if (seriesYearMatch && !comic.title?.includes(seriesYearMatch[1])) {
        comicYear = parseInt(seriesYearMatch[1], 10);
      }
    }
    if (comicYear && Math.abs(comicYear - fileYear) > 1) {
      return 0;
    }
  }

  // 4b. Volume conflict check: if file specifies a volume and comic has a known volume, they MUST match
  let fileVolume: number | null = null;
  const fileVolMatch = baseFileName.match(/\b(?:vol|volume|v)\.?\s*(\d+)\b/i);
  if (fileVolMatch) {
    fileVolume = parseInt(fileVolMatch[1], 10);
  }

  let comicVolume: number | null = parseVolumeNumber(comic.volume);
  if (comicVolume === null && comic.seriesName) {
    const sVolMatch = String(comic.seriesName).match(/\b(?:vol|volume|v)\.?\s*(\d+)\b/i);
    if (sVolMatch) {
      comicVolume = parseInt(sVolMatch[1], 10);
    }
  }

  // If the volume number in the filename is part of the comic's title or series name (e.g. "Uncanny X-Men Omnibus Vol. 5 HC"),
  // it is part of the title/series identity, not a conflicting comicVolume!
  const titleMentionsFileVolume = fileVolume !== null && (
    new RegExp(`\\b(?:vol|volume|v)\\.?\\s*0*${fileVolume}\\b`, 'i').test(comic.title || '') ||
    new RegExp(`\\b(?:vol|volume|v)\\.?\\s*0*${fileVolume}\\b`, 'i').test(comic.seriesName || '') ||
    new RegExp(`\\b(?:vol|volume|v)\\.?\\s*0*${fileVolume}\\b`, 'i').test(comic.fullTitle || '')
  );

  if (!titleMentionsFileVolume && fileVolume !== null && comicVolume !== null && fileVolume !== comicVolume) {
    return 0; // Ineligible mismatch: comic belongs to a different volume
  }

  // Base filename with volume designation stripped, so that volume numbers (e.g. "Vol. 2")
  // are never falsely matched as comic issue numbers (e.g. Issue #2)
  const baseFileNameNoVolume = baseFileName.replace(/(?:[\(\[]\s*)?\b(?:vol|volume|v)\.?\s*\d+\b(?:\s*[\)\]])?/gi, ' ');

  // 5. Issue Number Matching
  let issueMatched = false;
  let isYearDesignatedMatch = false;

  if (comicIsAnnual) {
    const isYearAnnual = isYearDesignatedAnnual(comic);

    if (isYearAnnual) {
      // For year-designated annuals (e.g. Generation X Annual '97, X-Men Annual '95):
      // The year functions as the issue designation.
      let annualYear: string | null = null;
      if (comic.publicationYear) {
        annualYear = String(comic.publicationYear);
      }
      const titleYearMatch = `${comic.title || ''} ${comic.fullTitle || ''}`.match(/\bannual\s*['’`]?(\d{2,4})\b/i) ||
        `${comic.title || ''} ${comic.fullTitle || ''}`.match(/\b(?:19|20)(\d{2})\s*annual\b/i);
      if (titleYearMatch) {
        const y = titleYearMatch[1];
        if (!annualYear) {
          annualYear = y.length === 2 ? (parseInt(y, 10) < 50 ? `20${y}` : `19${y}`) : y;
        }
      }
      const rawIssue = String(comic.issueNumber || '').trim();
      if (!annualYear && /^['’`]?\d{2,4}$/.test(rawIssue)) {
        const y = rawIssue.replace(/['’`]/g, '');
        annualYear = y.length === 2 ? (parseInt(y, 10) < 50 ? `20${y}` : `19${y}`) : y;
      }

      if (annualYear) {
        const shortY = annualYear.slice(-2);
        const shortRegex = new RegExp(`(?:['’\`]|\\b)${shortY}\\b`);
        const fullRegex = new RegExp(`\\b${annualYear}\\b`);
        if (shortRegex.test(baseFileName) || fullRegex.test(baseFileName)) {
          issueMatched = true;
          isYearDesignatedMatch = true;
        }
      } else {
        const fileYearMatch = baseFileName.match(/(?:['’`]|\\b)(\d{2,4})\b/);
        if (fileYearMatch && `${comic.title || ''} ${comic.fullTitle || ''}`.includes(fileYearMatch[1])) {
          issueMatched = true;
          isYearDesignatedMatch = true;
        }
      }
    } else {
      // For sequentially numbered Annuals (e.g. Fantastic Four Annual #20):
      const annNum = extractAnnualNumber(comic);
      if (annNum !== null) {
        const annRegex = buildIssueRegex(String(annNum));
        if (annRegex && annRegex.test(baseFileName)) {
          issueMatched = true;
        }
      } else {
        const parsed = parseIssueNumber(comic.issueNumber);
        if (parsed.major > 0) {
          const annRegex = buildIssueRegex(String(parsed.major));
          if (annRegex && annRegex.test(baseFileName)) {
            issueMatched = true;
          }
        }
      }
    }
  } else {
    // For regular issues:
    const cleanIssueNumber = String(comic.issueNumber ?? '').replace(/^#/, '').trim();
    if (cleanIssueNumber) {
      const issueRegex = buildIssueRegex(cleanIssueNumber);
      if (!issueRegex || !issueRegex.test(baseFileNameNoVolume)) {
        // Fallback for unnumbered / standalone / omnibus / book-and-record sets where DB has issue_number = '1':
        // If file contains NO explicit '#<num>' and cleanIssueNumber === '1', allow issueMatched = true
        const hasExplicitOtherIssue = /(?:#\s*\d+|\bissue\s*\d+)/i.test(baseFileNameNoVolume);
        if (cleanIssueNumber === '1' && !hasExplicitOtherIssue) {
          issueMatched = true;
        } else {
          return 0;
        }
      } else {
        issueMatched = true;
      }
    } else {
      issueMatched = true;
    }
  }

  if (!issueMatched) {
    return 0;
  }

  // 6. Title Extraction from File Name
  let fileTitleRaw = baseFileName;
  let fileTitleNoVolRaw = baseFileNameNoVolume;

  // Strip issue number from fileTitleRaw and fileTitleNoVolRaw to isolate the title portion
  if (comicIsAnnual) {
    if (!isYearDesignatedAnnual(comic)) {
      const parsed = parseIssueNumber(comic.issueNumber);
      const annNum = extractAnnualNumber(comic) ?? (parsed.major > 0 ? parsed.major : null);
      if (annNum !== null) {
        const annRegex = buildIssueRegex(String(annNum));
        if (annRegex) {
          fileTitleRaw = fileTitleRaw.replace(annRegex, ' ');
          fileTitleNoVolRaw = fileTitleNoVolRaw.replace(annRegex, ' ');
        }
      }
    }
  } else {
    const cleanIssueNumber = String(comic.issueNumber ?? '').replace(/^#/, '').trim();
    if (cleanIssueNumber) {
      const issueRegex = buildIssueRegex(cleanIssueNumber);
      if (issueRegex) {
        fileTitleRaw = fileTitleRaw.replace(issueRegex, ' ');
        fileTitleNoVolRaw = fileTitleNoVolRaw.replace(issueRegex, ' ');
      }
    }
  }

  const normFileTitle = normalizeText(fileTitleRaw);
  const normFileTitleNoVariant = normalizeText(fileTitleRaw.replace(COVER_VARIANT_DESCRIPTORS_REGEX, ' '));
  const normFileTitleNoYear = normalizeText(stripYear(normFileTitleNoVariant));
  const denseFile = denseText(normFileTitleNoVariant);

  const normFileTitleNoVol = normalizeText(fileTitleNoVolRaw);
  const normFileTitleNoVolNoVariant = normalizeText(fileTitleNoVolRaw.replace(COVER_VARIANT_DESCRIPTORS_REGEX, ' '));
  const normFileTitleNoVolNoYear = normalizeText(stripYear(normFileTitleNoVolNoVariant));
  const denseFileNoVol = denseText(normFileTitleNoVolNoVariant);

  // 7. Candidate Titles from Comic
  const candidateTitles = new Set<string>();

  const addCandidate = (val?: string) => {
    if (!val) return;
    const n = normalizeText(val);
    const s = normalizeText(stripYear(val));
    if (n) candidateTitles.add(n);
    if (s) candidateTitles.add(s);
  };

  addCandidate(comic.title);
  addCandidate(comic.seriesName);
  if (comic.fullTitle) {
    addCandidate(comic.fullTitle.replace(/#\s*\S+.*$/, ''));
    // Also candidate with just the issue number removed (e.g. "Wetworks #2 Variant..." -> "Wetworks Variant...")
    addCandidate(comic.fullTitle.replace(/#\s*(-?\d+[a-zA-Z0-9.-]*)\s*/, ' '));
    // Also complete fullTitle
    addCandidate(comic.fullTitle);
  }

  // For Annuals: ensure both "Title Annual" and "Title" (if Annual is in format/series) are available
  if (comicIsAnnual) {
    if (comic.title && !/\bannual\b/i.test(comic.title)) {
      addCandidate(`${comic.title} Annual`);
    }
    if (comic.seriesName && !/\bannual\b/i.test(comic.seriesName)) {
      addCandidate(`${comic.seriesName} Annual`);
    }
    if (comic.title && /\bannual\b/i.test(comic.title)) {
      addCandidate(comic.title.replace(/\bannual\b/gi, ' '));
    }
    if (isYearDesignatedAnnual(comic) && comic.title) {
      addCandidate(comic.title.replace(/['’`]?\d{2,4}\b/g, ' '));
    }
  }

  // Add volume variations if volume is known
  const cleanVol = comic.volume ? String(comic.volume).replace(/[^0-9]/g, '') : '';
  if (cleanVol && comic.title) {
    addCandidate(`${comic.title} v${cleanVol}`);
    addCandidate(`${comic.title} vol ${cleanVol}`);
    addCandidate(`${comic.title} volume ${cleanVol}`);
  }

  // 8. Title Scoring
  let bestScore = 0;

  for (const cand of candidateTitles) {
    if (!cand) continue;
    const denseCand = denseText(cand);

    const noTheCand = cand.replace(/^the\s+/, '');
    const noTheFile = normFileTitle.replace(/^the\s+/, '');
    const noTheFileNoVariant = normFileTitleNoVariant.replace(/^the\s+/, '');
    const noTheFileNoYear = normFileTitleNoYear.replace(/^the\s+/, '');

    const noTheFileNoVol = normFileTitleNoVol.replace(/^the\s+/, '');
    const noTheFileNoVolNoVariant = normFileTitleNoVolNoVariant.replace(/^the\s+/, '');
    const noTheFileNoVolNoYear = normFileTitleNoVolNoYear.replace(/^the\s+/, '');

    // Tier 1: Exact Match (Score 100)
    if (
      normFileTitle === cand ||
      normFileTitleNoVariant === cand ||
      normFileTitleNoVol === cand ||
      normFileTitleNoVolNoVariant === cand
    ) {
      bestScore = Math.max(bestScore, 100);
      break;
    }

    // Tier 2: Exact Match ignoring leading "The" (Score 95)
    if (
      noTheFile === noTheCand ||
      noTheFileNoVariant === noTheCand ||
      noTheFileNoVol === noTheCand ||
      noTheFileNoVolNoVariant === noTheCand
    ) {
      bestScore = Math.max(bestScore, 95);
      continue;
    }

    // Tier 3: Dense text match for hyphenated / punctuated titles (Score 95)
    // e.g. "G.I. Joe" vs "GI Joe", "Spider-Man" vs "Spider Man"
    if ((denseFile === denseCand || denseFileNoVol === denseCand) && denseCand.length >= 3) {
      bestScore = Math.max(bestScore, 95);
      continue;
    }

    // Tier 4: Exact Match with Volume / Publication Year in filename (Score 90)
    if (
      normFileTitleNoYear === cand ||
      noTheFileNoYear === noTheCand ||
      normFileTitleNoVolNoYear === cand ||
      noTheFileNoVolNoYear === noTheCand
    ) {
      bestScore = Math.max(bestScore, 90);
      continue;
    }

    // Tier 5: Year-designated Annual Match (Score 80)
    if (comicIsAnnual && isYearDesignatedMatch) {
      const candNoAnnual = cand.replace(/\bannual\b/gi, '').replace(/\b(?:19|20)?\d{2}\b/g, '').trim();
      const fileNoAnnual = normFileTitleNoYear.replace(/\bannual\b/gi, '').replace(/\b(?:19|20)?\d{2}\b/g, '').trim();
      if (
        candNoAnnual && fileNoAnnual &&
        (candNoAnnual === fileNoAnnual || candNoAnnual.replace(/^the\s+/, '') === fileNoAnnual.replace(/^the\s+/, ''))
      ) {
        bestScore = Math.max(bestScore, 80);
        continue;
      }
    }

    // Tier 6: Fuzzy Match for minor typos (e.g. "Wolvering" vs "Wolverine") (Score 85)
    const candLen = noTheCand.length;
    const targetsToCompare = [noTheFileNoVariant, noTheFileNoVolNoVariant].filter(Boolean);
    for (const fileTarget of targetsToCompare) {
      const fileLen = fileTarget.length;
      if (candLen >= 6 && fileLen >= 6) {
        const dist = levenshteinDistance(fileTarget, noTheCand);
        const maxL = Math.max(candLen, fileLen);
        if (dist <= 1 || (maxL >= 10 && dist <= 2)) {
          if (dist / maxL <= 0.20) {
            bestScore = Math.max(bestScore, 85);
            break;
          }
        }
      }
    }
  }

  return bestScore;
}

/**
 * Matches a Google Drive file name against a comic book's title, issue number, and volume.
 * Requires a high-confidence match (score >= 70) with strict Annual and title alignment.
 */
export function doesFileNameMatchComic(
  driveFileName: string,
  comicTitle: string,
  issueNumber: string | number,
  volume?: string | number,
  seriesName?: string,
  fullTitle?: string,
  publicationYear?: number,
  comicObj?: Partial<ComicBook>
): boolean {
  const comic: Partial<ComicBook> = comicObj || {
    title: comicTitle,
    issueNumber: String(issueNumber ?? ''),
    volume: volume !== undefined ? String(volume) : undefined,
    seriesName,
    fullTitle,
    publicationYear: publicationYear ? Number(publicationYear) : undefined,
  };

  const score = scoreFileNameMatch(driveFileName, comic);
  return score >= 70;
}

/**
 * Evaluates candidate comics for a Google Drive file name and returns
 * the best matching comic book, scoring exact matches first and strictly rejecting
 * mismatches (such as Annuals vs baseline issues or unrelated sub-series).
 */
export function findBestMatchingComic(
  driveFileName: string,
  candidateComics: ComicBook[],
  assignedSet?: Set<string>,
  minScore: number = 70
): ComicBook | null {
  if (!driveFileName || !candidateComics || candidateComics.length === 0) return null;

  let bestComic: ComicBook | null = null;
  let bestScore = 0;
  let bestIsUnassigned = false;

  for (const comic of candidateComics) {
    const score = scoreFileNameMatch(driveFileName, comic);
    if (score < minScore) continue;

    const isUnassigned = assignedSet ? !assignedSet.has(comic.id) : true;

    // 1. Higher score always wins
    // 2. If scores are equal, unassigned comic wins over assigned comic
    if (
      score > bestScore ||
      (score === bestScore && isUnassigned && !bestIsUnassigned)
    ) {
      bestScore = score;
      bestComic = comic;
      bestIsUnassigned = isUnassigned;
    }
  }

  return bestComic;
}

/**
 * Compresses base64 data URL images using Canvas to prevent localStorage QuotaExceeded
 * and Firestore 1MB document limit errors. Resizes large images to maxDimension (e.g. 800px) and quality (e.g. 0.75).
 */
export function compressBase64Image(dataUrl: string, maxDimension = 800, quality = 0.75): Promise<string> {
  return new Promise((resolve) => {
    if (!dataUrl || typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image')) {
      resolve(dataUrl || '');
      return;
    }

    // If it's already reasonably small (under 250KB string length), resolve immediately
    if (dataUrl.length < 250000) {
      resolve(dataUrl);
      return;
    }

    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      let { width, height } = img;
      if (width > maxDimension || height > maxDimension) {
        if (width > height) {
          height = Math.round((height * maxDimension) / width);
          width = maxDimension;
        } else {
          width = Math.round((width * maxDimension) / height);
          height = maxDimension;
        }
      }

      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(dataUrl);
        return;
      }

      ctx.drawImage(img, 0, 0, width, height);
      const compressed = canvas.toDataURL('image/jpeg', quality);
      resolve(compressed);
    };

    img.onerror = () => {
      resolve(dataUrl);
    };

    img.src = dataUrl;
  });
}
