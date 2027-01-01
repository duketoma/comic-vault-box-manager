import { ComicBook, SeriesIssueTotal, SeriesStatus } from '../types';
import {
  isAnnualComic,
  isYearDesignatedAnnual,
  extractAnnualNumber,
  parseIntegerIssueNumber,
} from './comicSortUtils';

export interface SeriesCompletionEntry {
  title: string;
  seriesName: string;
  publisher: string;
  volume?: string;
  seriesStatus?: SeriesStatus;
  knownTotalIssues: number;
  knownRegularIssues?: number;
  knownAnnualIssues?: number;
  totalIssues: number;
  effectiveTotalIssues: number;
  hasKnownTotal: boolean;
  owned: number;
  ownedCount: number;
  wishlist: number;
  wishlistCount: number;
  annualCount: number;
  ownedAnnualCount: number;
  wishlistAnnualCount: number;
  yearDesignatedAnnualCount: number;
  specialIssueCount: number;
  ownedSpecialIssueCount: number;
  wishlistSpecialIssueCount: number;
  regularTotalIssues: number;
  sequentialAnnualTotal: number;
  readCount: number;
  unreadCount: number;
  readingCount: number;
  totalValue: number;
  pct: number;
  collectionPct: number;
  remaining: number;
  remainingIssues: number;
  isComplete: boolean;
  isRunComplete: boolean;
  readPct: number;
  is100PercentRead: boolean;
  comics: ComicBook[];
  ownedIssueNumbers: number[];
  wishlistIssueNumbers: number[];
  missingIssueNumbers: number[];
  ownedAnnualNumbers: number[];
  wishlistAnnualNumbers: number[];
  missingAnnualNumbers: number[];
}

export function buildSeriesTotalsMap(seriesTotals: SeriesIssueTotal[] = []): Map<string, SeriesIssueTotal> {
  const map = new Map<string, SeriesIssueTotal>();
  for (const st of seriesTotals) {
    const cleanName = st.seriesName?.trim().toLowerCase();
    if (!cleanName) continue;
    const cleanVol = String(st.volume ?? '').trim().toLowerCase();
    if (cleanVol) {
      map.set(`${cleanName}||${cleanVol}`, st);
    }
    if (!map.has(cleanName)) {
      map.set(cleanName, st);
    }
  }
  return map;
}

export function lookupSeriesTotal(
  totalsMap: Map<string, SeriesIssueTotal>,
  seriesName?: string,
  volume?: string,
  title?: string
): SeriesIssueTotal | undefined {
  const sName = seriesName?.trim().toLowerCase();
  const vol = String(volume ?? '').trim().toLowerCase();
  const t = title?.trim().toLowerCase();

  if (sName && vol) {
    const exact = totalsMap.get(`${sName}||${vol}`);
    if (exact) return exact;
  }
  if (t && vol) {
    const exactByTitle = totalsMap.get(`${t}||${vol}`);
    if (exactByTitle) return exactByTitle;
  }
  if (sName) {
    const bySeries = totalsMap.get(sName);
    if (bySeries) return bySeries;
  }
  if (t) {
    const byTitle = totalsMap.get(t);
    if (byTitle) return byTitle;
  }
  return undefined;
}

export function computeSeriesCompletionMap(
  comics: ComicBook[] = [],
  seriesTotals: SeriesIssueTotal[] = []
): Map<string, SeriesCompletionEntry> {
  const totalsMap = buildSeriesTotalsMap(seriesTotals);
  const map = new Map<string, SeriesCompletionEntry>();

  for (const c of comics) {
    const sName = c.seriesName?.trim();
    const t = c.title?.trim() || 'Untitled Comic';
    const displaySeriesName = sName || t;
    const sKey = displaySeriesName.toLowerCase();
    if (!sKey) continue;

    let entry = map.get(sKey);
    if (!entry) {
      const totalInfo = lookupSeriesTotal(totalsMap, sName, c.volume, t);
      const hasExplicitReg =
        totalInfo?.regularIssueCount !== undefined && totalInfo?.regularIssueCount !== null;
      const hasExplicitAnn =
        totalInfo?.annualIssueCount !== undefined && totalInfo?.annualIssueCount !== null;
      const explicitReg = hasExplicitReg ? Math.max(0, Number(totalInfo!.regularIssueCount) || 0) : undefined;
      const explicitAnn = hasExplicitAnn ? Math.max(0, Number(totalInfo!.annualIssueCount) || 0) : undefined;
      const knownTotal =
        (totalInfo?.issueCount && totalInfo.issueCount > 0
          ? totalInfo.issueCount
          : hasExplicitReg || hasExplicitAnn
          ? (explicitReg ?? 0) + (explicitAnn ?? 0)
          : 0) || 0;

      entry = {
        title: t,
        seriesName: displaySeriesName,
        publisher: totalInfo?.publisher || c.publisher || 'Unknown',
        volume: totalInfo?.volume || c.volume,
        seriesStatus: totalInfo?.status || 'Completed',
        knownTotalIssues: knownTotal,
        knownRegularIssues: explicitReg,
        knownAnnualIssues: explicitAnn,
        totalIssues: knownTotal,
        effectiveTotalIssues: knownTotal,
        hasKnownTotal: knownTotal > 0,
        owned: 0,
        ownedCount: 0,
        wishlist: 0,
        wishlistCount: 0,
        annualCount: 0,
        ownedAnnualCount: 0,
        wishlistAnnualCount: 0,
        yearDesignatedAnnualCount: 0,
        specialIssueCount: 0,
        ownedSpecialIssueCount: 0,
        wishlistSpecialIssueCount: 0,
        regularTotalIssues: 0,
        sequentialAnnualTotal: 0,
        readCount: 0,
        unreadCount: 0,
        readingCount: 0,
        totalValue: 0,
        pct: 0,
        collectionPct: 0,
        remaining: 0,
        remainingIssues: 0,
        isComplete: false,
        isRunComplete: false,
        readPct: 0,
        is100PercentRead: false,
        comics: [],
        ownedIssueNumbers: [],
        wishlistIssueNumbers: [],
        missingIssueNumbers: [],
        ownedAnnualNumbers: [],
        wishlistAnnualNumbers: [],
        missingAnnualNumbers: [],
      };
      map.set(sKey, entry);
    }

    entry.comics.push(c);

    const num = parseIntegerIssueNumber(c.issueNumber);
    const isAnnual = isAnnualComic(c);

    const isSpecialNonPositive = !isAnnual && !isNaN(num) && num <= 0;

    if (c.readingStatus === 'Wishlist') {
      entry.wishlist += 1;
      entry.wishlistCount += 1;
      if (isAnnual) {
        entry.annualCount += 1;
        entry.wishlistAnnualCount += 1;
        if (isYearDesignatedAnnual(c)) {
          entry.yearDesignatedAnnualCount += 1;
        } else {
          const annNum = extractAnnualNumber(c);
          if (annNum !== null && annNum > 0 && !entry.wishlistAnnualNumbers.includes(annNum)) {
            entry.wishlistAnnualNumbers.push(annNum);
          }
        }
      } else if (isSpecialNonPositive) {
        entry.specialIssueCount += 1;
        entry.wishlistSpecialIssueCount += 1;
      } else if (!isNaN(num) && !entry.wishlistIssueNumbers.includes(num)) {
        entry.wishlistIssueNumbers.push(num);
      }
    } else {
      entry.owned += 1;
      entry.ownedCount += 1;
      entry.totalValue += c.estimatedValue || 0;
      if (c.readingStatus === 'Read') {
        entry.readCount += 1;
      } else if (c.readingStatus === 'Reading') {
        entry.readingCount += 1;
      } else {
        entry.unreadCount += 1;
      }
      if (isAnnual) {
        entry.annualCount += 1;
        entry.ownedAnnualCount += 1;
        if (isYearDesignatedAnnual(c)) {
          entry.yearDesignatedAnnualCount += 1;
        } else {
          const annNum = extractAnnualNumber(c);
          if (annNum !== null && annNum > 0 && !entry.ownedAnnualNumbers.includes(annNum)) {
            entry.ownedAnnualNumbers.push(annNum);
          }
        }
      } else if (isSpecialNonPositive) {
        entry.specialIssueCount += 1;
        entry.ownedSpecialIssueCount += 1;
      } else if (!isNaN(num) && !entry.ownedIssueNumbers.includes(num)) {
        entry.ownedIssueNumbers.push(num);
      }
    }
  }

  map.forEach((entry) => {
    const knownTotal = entry.knownTotalIssues;
    const effectiveTotal = entry.hasKnownTotal
      ? knownTotal
      : Math.max(entry.ownedCount, entry.ownedCount + entry.wishlistCount);

    entry.effectiveTotalIssues = effectiveTotal;
    entry.isComplete = entry.hasKnownTotal && entry.ownedCount >= knownTotal && knownTotal > 0;
    entry.isRunComplete = entry.isComplete;

    // Strict known-total metrics (used by Catalog filters)
    if (knownTotal > 0) {
      entry.pct = Math.round((entry.ownedCount / knownTotal) * 100);
      entry.remaining = Math.max(0, knownTotal - entry.ownedCount);
    } else {
      entry.pct = 0;
      entry.remaining = 0;
    }

    // Effective total metrics (used by ReadingStats & Detail modal)
    entry.collectionPct =
      effectiveTotal > 0 ? Math.min(100, Math.round((entry.ownedCount / effectiveTotal) * 100)) : 0;
    entry.remainingIssues = Math.max(0, effectiveTotal - entry.ownedCount);
    entry.readPct = entry.ownedCount > 0 ? Math.round((entry.readCount / entry.ownedCount) * 100) : 0;
    entry.is100PercentRead = entry.ownedCount > 0 && entry.readCount === entry.ownedCount;

    entry.ownedIssueNumbers.sort((a, b) => a - b);
    entry.wishlistIssueNumbers.sort((a, b) => a - b);
    entry.ownedAnnualNumbers.sort((a, b) => a - b);
    entry.wishlistAnnualNumbers.sort((a, b) => a - b);

    const maxOwnedRegular = entry.ownedIssueNumbers.length > 0 ? entry.ownedIssueNumbers[entry.ownedIssueNumbers.length - 1] : 0;
    const maxWishlistRegular = entry.wishlistIssueNumbers.length > 0 ? entry.wishlistIssueNumbers[entry.wishlistIssueNumbers.length - 1] : 0;
    const maxRegular = Math.max(maxOwnedRegular, maxWishlistRegular);
    const missingCap = knownTotal > 0 ? knownTotal : effectiveTotal;
    const regularTotalIssues =
      entry.knownRegularIssues !== undefined
        ? Math.max(maxRegular, entry.knownRegularIssues)
        : missingCap > 0
        ? Math.max(maxRegular, missingCap - entry.annualCount - entry.specialIssueCount)
        : maxRegular;
    entry.regularTotalIssues = regularTotalIssues;

    if (regularTotalIssues > 0) {
      const ownedSet = new Set(entry.ownedIssueNumbers);
      const missing: number[] = [];
      for (let i = 1; i <= Math.min(regularTotalIssues, 300); i++) {
        if (!ownedSet.has(i)) {
          missing.push(i);
        }
      }
      entry.missingIssueNumbers = missing;
    }

    // Track sequential Annuals (#1..N), accounting for any year-designated Annuals already in the series
    const maxOwnedAnn = entry.ownedAnnualNumbers.length > 0 ? entry.ownedAnnualNumbers[entry.ownedAnnualNumbers.length - 1] : 0;
    const maxWishlistAnn = entry.wishlistAnnualNumbers.length > 0 ? entry.wishlistAnnualNumbers[entry.wishlistAnnualNumbers.length - 1] : 0;
    const maxKnownAnn = Math.max(maxOwnedAnn, maxWishlistAnn);
    const publishedAnnualTarget =
      entry.knownAnnualIssues !== undefined ? entry.knownAnnualIssues : entry.annualCount;
    const sequentialAnnualCap =
      publishedAnnualTarget > 0
        ? Math.max(maxKnownAnn, Math.max(0, publishedAnnualTarget - entry.yearDesignatedAnnualCount))
        : maxKnownAnn;
    entry.sequentialAnnualTotal = sequentialAnnualCap;

    if (sequentialAnnualCap > 0) {
      const ownedAnnSet = new Set(entry.ownedAnnualNumbers);
      const missingAnns: number[] = [];
      for (let i = 1; i <= Math.min(sequentialAnnualCap, 100); i++) {
        if (!ownedAnnSet.has(i)) {
          missingAnns.push(i);
        }
      }
      entry.missingAnnualNumbers = missingAnns;
    }
  });

  return map;
}

export function getSeriesOverviewSummary(
  comics: ComicBook[] = [],
  seriesTotals: SeriesIssueTotal[] = []
): { completeRuns: number; totalKnownRuns: number } {
  const completionMap = computeSeriesCompletionMap(comics, seriesTotals);
  let completeRuns = 0;
  let totalKnownRuns = 0;

  completionMap.forEach((entry) => {
    if (entry.ownedCount > 0 && entry.hasKnownTotal) {
      totalKnownRuns++;
      if (entry.isComplete) completeRuns++;
    }
  });

  return {
    completeRuns,
    totalKnownRuns: totalKnownRuns || (seriesTotals ? seriesTotals.length : 0),
  };
}

export function getComicSeriesInfo(
  comic: ComicBook | null,
  allComics: ComicBook[] = [],
  seriesTotals: SeriesIssueTotal[] = []
) {
  if (!comic) return null;
  const seriesKey = comic.seriesName?.trim() || comic.title?.trim();
  if (!seriesKey) return null;

  const completionMap = computeSeriesCompletionMap(allComics, seriesTotals);
  const entry = completionMap.get(seriesKey.toLowerCase());
  if (!entry) {
    const totalsMap = buildSeriesTotalsMap(seriesTotals);
    const match = lookupSeriesTotal(totalsMap, seriesKey, comic.volume, comic.title);
    const totalPublished = match?.issueCount || 0;
    return {
      seriesName: seriesKey,
      seriesStatus: match?.status,
      totalPublished,
      hasVerifiedTotal: totalPublished > 0,
      ownedInSeries: 0,
      wishlistInSeries: 0,
      pct: 0,
      remaining: totalPublished,
      isComplete: false,
    };
  }

  return {
    seriesName: seriesKey,
    seriesStatus: entry.seriesStatus,
    totalPublished: entry.effectiveTotalIssues,
    hasVerifiedTotal: entry.hasKnownTotal,
    ownedInSeries: entry.ownedCount,
    wishlistInSeries: entry.wishlistCount,
    pct: entry.collectionPct,
    remaining: entry.remainingIssues,
    isComplete: entry.isComplete,
  };
}
