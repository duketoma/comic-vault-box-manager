import assert from 'node:assert/strict';
import {
  buildSeriesTotalsMap,
  lookupSeriesTotal,
  computeSeriesCompletionMap,
  getComicSeriesInfo,
} from '../../src/utils/seriesUtils';
import type { ComicBook, SeriesIssueTotal } from '../../src/types';

console.log('Running seriesUtils unit tests...');

// 1. Composite (seriesName, volume) lookup should not let two volumes overwrite each other
const totals: SeriesIssueTotal[] = [
  {
    id: 1,
    publisher: 'DC Comics',
    seriesName: 'The Flash',
    volume: '1',
    issueCount: 350,
    status: 'Completed',
  },
  {
    id: 2,
    publisher: 'DC Comics',
    seriesName: 'The Flash',
    volume: '5',
    issueCount: 144,
    status: 'Ongoing',
  },
  {
    id: 3,
    publisher: 'Marvel Comics',
    seriesName: 'X-Factor (1986 - 1998)',
    volume: '1',
    issueCount: 149,
    status: 'Completed',
  },
];

const totalsMap = buildSeriesTotalsMap(totals);

const vol1 = lookupSeriesTotal(totalsMap, 'The Flash', '1');
assert.ok(vol1, 'Should find The Flash Vol. 1');
assert.equal(vol1.issueCount, 350);
assert.equal(vol1.status, 'Completed');

const vol5 = lookupSeriesTotal(totalsMap, 'The Flash', '5');
assert.ok(vol5, 'Should find The Flash Vol. 5');
assert.equal(vol5.issueCount, 144);
assert.equal(vol5.status, 'Ongoing');

const fallback = lookupSeriesTotal(totalsMap, 'The Flash', '');
assert.ok(fallback, 'Should fall back to seriesName-only lookup when volume is omitted');
assert.equal(fallback.issueCount, 350, 'First entry should remain default fallback');

// 2. status propagation through computeSeriesCompletionMap and getComicSeriesInfo
const mockComics: ComicBook[] = [
  {
    id: 'test-flash-5-1',
    title: 'The Flash',
    issueNumber: '1',
    volume: '5',
    seriesName: 'The Flash',
    publisher: 'DC Comics',
    publicationYear: 2016,
    genre: 'Superhero',
    writer: 'Joshua Williamson',
    artist: 'Carmine Di Giandomenico',
    coverImage: 'NoImage.webp',
    format: 'Single Issue',
    sizeThickness: 1,
    currentBoxId: 1,
    readingStatus: 'Read',
    readCount: 1,
    condition: 'Near Mint',
    tags: [],
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'test-xfactor-1',
    title: 'X-Factor',
    issueNumber: '1',
    volume: '1',
    seriesName: 'X-Factor (1986 - 1998)',
    publisher: 'Marvel Comics',
    publicationYear: 1986,
    genre: 'Superhero',
    writer: 'Bob Layton',
    artist: 'Jackson Guice',
    coverImage: 'NoImage.webp',
    format: 'Single Issue',
    sizeThickness: 1,
    currentBoxId: 1,
    readingStatus: 'Unread',
    readCount: 0,
    condition: 'Very Fine',
    tags: [],
    createdAt: '2026-01-02T00:00:00.000Z',
    updatedAt: '2026-01-02T00:00:00.000Z',
  },
];

const completionMap = computeSeriesCompletionMap(mockComics, totals);
const flashEntry = completionMap.get('the flash');
assert.ok(flashEntry, 'Completion map should include The Flash');
assert.equal(flashEntry.knownTotalIssues, 144, 'Should match Vol. 5 total instead of Vol. 1');
assert.equal(flashEntry.seriesStatus, 'Ongoing', 'Should propagate Ongoing status');

const xFactorEntry = completionMap.get('x-factor (1986 - 1998)');
assert.ok(xFactorEntry, 'Completion map should include X-Factor');
assert.equal(xFactorEntry.knownTotalIssues, 149);
assert.equal(xFactorEntry.seriesStatus, 'Completed');

const flashInfo = getComicSeriesInfo(mockComics[0], mockComics, totals);
assert.ok(flashInfo);
assert.equal(flashInfo.totalPublished, 144);
assert.equal(flashInfo.seriesStatus, 'Ongoing');

// 3. Explicit regularIssueCount + annualIssueCount prevents phantom missing regular issues
// even when the user has not yet added any Annuals to their collection/wishlist
const splitTotals: SeriesIssueTotal[] = [
  {
    id: 10,
    publisher: 'Marvel Comics',
    seriesName: 'X-Factor (Vol. 1) (1985 - 1998)',
    volume: '1',
    issueCount: 158,
    regularIssueCount: 149,
    annualIssueCount: 9,
    status: 'Completed',
  },
];
const xfSampleComics: ComicBook[] = [
  {
    ...mockComics[1],
    id: 'xf-1',
    seriesName: 'X-Factor (Vol. 1) (1985 - 1998)',
    issueNumber: '1',
  },
  {
    ...mockComics[1],
    id: 'xf-149',
    seriesName: 'X-Factor (Vol. 1) (1985 - 1998)',
    issueNumber: '149',
  },
];
const splitMap = computeSeriesCompletionMap(xfSampleComics, splitTotals);
const xfSplit = splitMap.get('x-factor (vol. 1) (1985 - 1998)');
assert.ok(xfSplit);
assert.equal(xfSplit.knownTotalIssues, 158);
assert.equal(xfSplit.knownRegularIssues, 149);
assert.equal(xfSplit.knownAnnualIssues, 9);
assert.equal(xfSplit.regularTotalIssues, 149, 'Should cap regular issues at 149 even with 0 annuals owned');
assert.ok(!xfSplit.missingIssueNumbers.includes(150), 'Should NOT recommend phantom issue #150');
assert.equal(xfSplit.missingIssueNumbers.length, 147, 'Missing #2..#148 = 147 regular issues');
assert.equal(xfSplit.sequentialAnnualTotal, 9, 'Should expect 9 sequential Annuals');
assert.deepEqual(xfSplit.missingAnnualNumbers, [1, 2, 3, 4, 5, 6, 7, 8, 9], 'All 9 Annuals missing when 0 owned');

// 4. Year-designated Annuals count toward annualIssueCount without inventing extra sequential Annuals
const mixedAnnualComics: ComicBook[] = [
  ...xfSampleComics,
  {
    ...mockComics[1],
    id: 'xf-ann-1',
    title: 'X-Factor Annual',
    seriesName: 'X-Factor (Vol. 1) (1985 - 1998)',
    issueNumber: '1',
  },
  {
    ...mockComics[1],
    id: 'xf-ann-95',
    title: "X-Factor Annual '95",
    seriesName: 'X-Factor (Vol. 1) (1985 - 1998)',
    issueNumber: "'95",
  },
];
const mixedMap = computeSeriesCompletionMap(mixedAnnualComics, splitTotals);
const xfMixed = mixedMap.get('x-factor (vol. 1) (1985 - 1998)');
assert.ok(xfMixed);
assert.equal(xfMixed.yearDesignatedAnnualCount, 1);
assert.equal(xfMixed.sequentialAnnualTotal, 8, '9 total annuals minus 1 year-designated = 8 sequential slots');
assert.deepEqual(xfMixed.missingAnnualNumbers, [2, 3, 4, 5, 6, 7, 8], 'Annual #1 owned, #2..#8 missing');

console.log('✓ All seriesUtils unit tests passed!');
