import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildMasterSeriesIndex,
  buildUserComicFromMaster,
  findMasterComicMatches,
  findMasterSeriesMatches,
  getMasterIssuesForSeries,
  normalizeIssueNumber,
  normalizeSeriesKey,
} from './masterCatalogMatch.ts';
import type { ComicBook, SeriesIssueTotal } from '../types.ts';

function makeMasterComic(overrides: Partial<ComicBook>): ComicBook {
  return {
    id: 'master-asm-300',
    title: 'The Amazing Spider-Man',
    issueNumber: '300',
    volume: 'Vol. 1',
    seriesName: 'The Amazing Spider-Man (1963 - 1998)',
    fullTitle: 'The Amazing Spider-Man #300',
    publisher: 'Marvel Comics',
    publicationYear: 1988,
    publicationMonth: 'May',
    genre: 'Superhero',
    writer: 'David Michelinie',
    artist: 'Todd McFarlane',
    coverArtist: 'Todd McFarlane',
    creatorContributions: [{ creatorName: 'David Michelinie', roleName: 'Writer' }],
    characterAppearances: [{ characterName: 'Venom', appearanceType: 'Main' }],
    coverImage: 'https://firebasestorage.googleapis.com/v0/b/test/o/asm300.webp?alt=media',
    format: 'Single Issue',
    sizeThickness: 1.0,
    currentBoxId: 0,
    readingStatus: 'Unread',
    readCount: 0,
    condition: 'Near Mint',
    tags: [],
    createdAt: '2025-01-01T00:00:00.000Z',
    updatedAt: '2025-01-01T00:00:00.000Z',
    ...overrides,
  };
}

test('normalizeSeriesKey strips leading "The", year ranges, volume markers, and punctuation', () => {
  assert.equal(normalizeSeriesKey('The Amazing Spider-Man (1963 - 1998)'), 'amazing spider man');
  assert.equal(normalizeSeriesKey('Amazing Spider-Man (Vol. 1)'), 'amazing spider man');
  assert.equal(normalizeSeriesKey('  X-Men: Legacy (2008) '), 'x men legacy');
  assert.equal(normalizeSeriesKey(null), '');
});

test('normalizeIssueNumber strips #, whitespace, and leading zeros on integers', () => {
  assert.equal(normalizeIssueNumber('#001'), '1');
  assert.equal(normalizeIssueNumber('  00300 '), '300');
  assert.equal(normalizeIssueNumber('#1A'), '1a');
  assert.equal(normalizeIssueNumber('-1'), '-1');
  assert.equal(normalizeIssueNumber(undefined), '');
});

test('buildMasterSeriesIndex and findMasterSeriesMatches detect exact and multi-volume series', () => {
  const masterComics = [
    makeMasterComic({ id: 'asm-1', issueNumber: '1' }),
    makeMasterComic({ id: 'asm-300', issueNumber: '300' }),
    makeMasterComic({
      id: 'asm-v2-1',
      seriesName: 'The Amazing Spider-Man (1999 - 2013)',
      volume: 'Vol. 2',
      issueNumber: '1',
      publicationYear: 1999,
    }),
  ];
  const totals: SeriesIssueTotal[] = [
    {
      publisher: 'Marvel Comics',
      seriesName: 'The Amazing Spider-Man (1963 - 1998)',
      volume: 'Vol. 1',
      issueCount: 441,
    },
  ];

  const index = buildMasterSeriesIndex(masterComics, totals);
  assert.equal(index.length, 2);

  const exact = findMasterSeriesMatches('The Amazing Spider-Man (1963 - 1998)', index);
  assert.equal(exact.exactMatch?.totalIssueCount, 441);
  assert.equal(exact.similarMatches.length, 1);

  const partial = findMasterSeriesMatches('spider-man', index);
  assert.equal(partial.exactMatch, null);
  assert.equal(partial.similarMatches.length, 2);
});

test('findMasterComicMatches handles single match and multi-volume disambiguation', () => {
  const masterComics = [
    makeMasterComic({ id: 'asm-v1-1', issueNumber: '1', volume: 'Vol. 1', publicationYear: 1963 }),
    makeMasterComic({
      id: 'asm-v2-1',
      seriesName: 'The Amazing Spider-Man (1999 - 2013)',
      issueNumber: '1',
      volume: 'Vol. 2',
      publicationYear: 1999,
    }),
    makeMasterComic({ id: 'asm-v1-300', issueNumber: '300', volume: 'Vol. 1', publicationYear: 1988 }),
  ];

  const unique = findMasterComicMatches(
    { title: 'Amazing Spider-Man', issueNumber: '#300' },
    masterComics
  );
  assert.equal(unique.exactMatch?.id, 'asm-v1-300');

  const ambiguous = findMasterComicMatches(
    { title: 'Amazing Spider-Man', issueNumber: '1' },
    masterComics
  );
  assert.equal(ambiguous.exactMatch, null);
  assert.equal(ambiguous.candidateMatches.length, 2);

  const disambiguated = findMasterComicMatches(
    { title: 'Amazing Spider-Man', issueNumber: '001', volume: 'Vol. 2' },
    masterComics
  );
  assert.equal(disambiguated.exactMatch?.id, 'asm-v2-1');
});

test('getMasterIssuesForSeries returns numerically sorted issues', () => {
  const masterComics = [
    makeMasterComic({ id: 'asm-300', issueNumber: '300' }),
    makeMasterComic({ id: 'asm-2', issueNumber: '2' }),
    makeMasterComic({ id: 'asm-10', issueNumber: '10' }),
  ];
  const issues = getMasterIssuesForSeries('Amazing Spider-Man', masterComics);
  assert.deepEqual(
    issues.map((c) => c.issueNumber),
    ['2', '10', '300']
  );
});

test('buildUserComicFromMaster links masterComicId, preserves master metadata, and enforces Rule 13', () => {
  const master = makeMasterComic({ id: 'master-asm-300' });

  const owned = buildUserComicFromMaster(master, {
    readingStatus: 'Read',
    currentBoxId: 3,
    copiesOwned: 2,
    condition: 'Very Fine',
    purchasePrice: 150,
    estimatedValue: 450,
    notes: 'Signed by Todd',
    tags: ['Key Issue'],
    coverImageOverride: 'https://example.com/my-scan.webp',
  });
  assert.equal(owned.id, 'master-asm-300');
  assert.equal(owned.masterComicId, 'master-asm-300');
  assert.equal(owned.title, master.title);
  assert.equal(owned.publisher, master.publisher);
  assert.equal(owned.currentBoxId, 3);
  assert.equal(owned.copiesOwned, 2);
  assert.equal(owned.readCount, 1);
  assert.equal(owned.coverImage, 'https://example.com/my-scan.webp');
  assert.equal(owned.masterCoverImage, master.coverImage);
  assert.equal(owned.coverImageOverride, 'https://example.com/my-scan.webp');

  const wishlist = buildUserComicFromMaster(master, {
    readingStatus: 'Wishlist',
    currentBoxId: 5,
    copiesOwned: 3,
    condition: 'Near Mint',
  });
  assert.equal(wishlist.currentBoxId, -1);
  assert.equal(wishlist.copiesOwned, 0);
  assert.equal(wishlist.coverImage, master.coverImage);
  assert.equal(wishlist.coverImageOverride, undefined);
});
