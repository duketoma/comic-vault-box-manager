import assert from 'node:assert/strict';
import { ComicBook, PublisherProfile, SeriesIssueTotal, StorageBox } from '../types';
import {
  computePublisherAnalytics,
  findPublisherProfile,
  slugifyPublisher,
} from './publisherUtils';

console.log('Running publisherUtils unit tests...');

// 1. slugifyPublisher
assert.equal(slugifyPublisher('Dark Horse Comics'), 'dark-horse-comics');
assert.equal(slugifyPublisher("Power Records!"), 'power-records');
assert.equal(slugifyPublisher('  DC   Comics  '), 'dc-comics');
assert.equal(slugifyPublisher(''), 'unknown-publisher');
assert.equal(slugifyPublisher(null), 'unknown-publisher');
console.log('✓ slugifyPublisher passed');

// 2. findPublisherProfile (exact, alias, slug, normalized base)
const profiles: PublisherProfile[] = [
  {
    slug: 'marvel-comics',
    name: 'Marvel Comics',
    aliases: ['Marvel', 'Marvel Entertainment'],
    accentColor: '#ED1D24',
    blurb: 'House of Ideas.',
  },
  {
    slug: 'dark-horse-comics',
    name: 'Dark Horse Comics',
    aliases: ['Dark Horse'],
    accentColor: '#1E293B',
  },
  {
    slug: 'image-comics',
    name: 'Image Comics',
    aliases: [],
    accentColor: '#2563EB',
  },
];

assert.equal(findPublisherProfile('Marvel Comics', profiles)?.slug, 'marvel-comics');
assert.equal(findPublisherProfile('marvel', profiles)?.slug, 'marvel-comics');
assert.equal(findPublisherProfile('Marvel Entertainment', profiles)?.slug, 'marvel-comics');
assert.equal(findPublisherProfile('dark-horse-comics', profiles)?.slug, 'dark-horse-comics');
assert.equal(findPublisherProfile('Image', profiles)?.slug, 'image-comics');
assert.equal(findPublisherProfile('Unknown Indie Press', profiles), null);
console.log('✓ findPublisherProfile passed');

// 3. computePublisherAnalytics (single-pass, wishlist exclusion, creator separation, sparse/NaN safety)
const boxes: StorageBox[] = [
  { id: 0, name: 'Box #0: Unallocated / Staging Queue', location: 'Desk', maxCapacity: 100, colorTag: '#64748b' },
  { id: 1, name: 'Box #1: Silver Age Marvel', location: 'Shelf A', maxCapacity: 150, colorTag: '#ef4444' },
];

const seriesTotals: SeriesIssueTotal[] = [
  { publisher: 'Marvel Comics', seriesName: 'Uncanny X-Men', issueCount: 2 },
];

const baseComic = (overrides: Partial<ComicBook>): ComicBook => ({
  id: 'c-1',
  title: 'Uncanny X-Men',
  seriesName: 'Uncanny X-Men',
  issueNumber: '1',
  publisher: 'Marvel',
  publicationYear: 1981,
  genre: 'Superhero',
  writer: 'Chris Claremont',
  artist: 'John Byrne',
  coverImage: 'https://example.com/uxm1.webp',
  format: 'Single Issue',
  sizeThickness: 1,
  currentBoxId: 1,
  readingStatus: 'Read',
  readCount: 1,
  condition: 'Near Mint',
  tags: [],
  createdAt: '2025-01-01T00:00:00.000Z',
  updatedAt: '2025-01-01T00:00:00.000Z',
  ...overrides,
});

const comics: ComicBook[] = [
  baseComic({
    id: 'm-1',
    publisher: 'Marvel', // alias for Marvel Comics
    estimatedValue: 120,
    coverArtist: 'John Byrne',
  }),
  baseComic({
    id: 'm-2',
    publisher: 'Marvel Comics',
    issueNumber: '2',
    publicationYear: 1991,
    readingStatus: 'Unread',
    estimatedValue: Number.NaN as unknown as number, // NaN guard test
    writer: 'Chris Claremont & Jim Lee',
    artist: 'Jim Lee',
    creatorContributions: [
      { creatorName: 'Scott Williams', roleName: 'Inker' },
      { creatorName: 'Tom DeFalco', roleName: 'Editor' },
      { creatorName: 'Jim Lee', roleName: 'Cover Penciller' },
    ],
  }),
  baseComic({
    id: 'm-wish',
    publisher: 'Marvel Comics',
    issueNumber: '3',
    readingStatus: 'Wishlist',
    currentBoxId: -1,
    copiesOwned: 0,
    estimatedValue: 500, // Should NOT count toward owned totalValue
  }),
  baseComic({
    id: 'dh-1',
    title: 'Hellboy',
    seriesName: 'Hellboy',
    publisher: 'Dark Horse',
    publicationYear: 1994,
    writer: 'Mike Mignola',
    artist: 'Mike Mignola',
    currentBoxId: 0,
    estimatedValue: 40,
  }),
  baseComic({
    id: 'sparse-1',
    title: 'Mystery Book',
    seriesName: undefined,
    publisher: '',
    publicationYear: undefined as unknown as number,
    writer: undefined as unknown as string,
    artist: undefined as unknown as string,
    coverImage: 'NoImage.webp',
    estimatedValue: undefined,
    currentBoxId: 0,
  }),
];

const analytics = computePublisherAnalytics(comics, boxes, seriesTotals, profiles);

// Marvel Comics merged 'Marvel' and 'Marvel Comics'
const marvel = analytics.find((p) => p.slug === 'marvel-comics');
assert.ok(marvel, 'Marvel Comics entry should exist');
assert.equal(marvel.ownedCount, 2, 'Wishlist should be excluded from ownedCount');
assert.equal(marvel.wishlistCount, 1);
assert.equal(marvel.readCount, 1);
assert.equal(marvel.unreadCount, 1);
assert.equal(marvel.readPct, 50);
assert.equal(marvel.totalValue, 120, 'NaN and wishlist values must be excluded');
assert.equal(marvel.valuedCount, 1);
assert.equal(marvel.avgValue, 120);
assert.equal(marvel.seriesCount, 1);
assert.equal(marvel.completedRunsCount, 1, '2 of 2 issues should mark run complete');
assert.equal(marvel.earliestYear, 1981);
assert.equal(marvel.latestYear, 1991);
assert.deepEqual(marvel.eraBreakdown, [
  { decade: '1980s', count: 1 },
  { decade: '1990s', count: 1 },
]);
assert.equal(marvel.topWriters[0].name, 'Chris Claremont');
assert.equal(marvel.topWriters[0].issueCount, 2);
assert.ok(marvel.topArtists.some((a) => a.name === 'John Byrne' && a.issueCount === 1));
assert.ok(marvel.topArtists.some((a) => a.name === 'Jim Lee' && a.issueCount === 1));
assert.ok(marvel.topArtists.some((a) => a.name === 'Scott Williams' && a.issueCount === 1));
assert.ok(!marvel.topArtists.some((a) => a.name === 'Tom DeFalco'), 'Editor should not appear in artists');
assert.ok(marvel.topCoverArtists.some((a) => a.name === 'Jim Lee'));
assert.equal(marvel.boxDistribution[0].boxId, 1);
assert.equal(marvel.boxDistribution[0].count, 2);

// Image Comics has 0 owned comics but is still included because it's a canonical profile
const image = analytics.find((p) => p.slug === 'image-comics');
assert.ok(image, 'Zero-owned canonical profile should be included');
assert.equal(image.ownedCount, 0);
assert.equal(image.readPct, 0);
assert.equal(image.avgValue, 0);

// Sparse comic handled safely under Unknown Publisher
const unknown = analytics.find((p) => p.slug === 'unknown-publisher');
assert.ok(unknown, 'Sparse comic should group under unknown-publisher');
assert.equal(unknown.ownedCount, 1);
assert.equal(unknown.topSeries[0].sampleCoverImage, null, 'NoImage.webp should be filtered out');

console.log('✓ computePublisherAnalytics passed');
console.log('ALL publisherUtils tests passed!');
