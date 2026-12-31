import assert from 'node:assert/strict';
import {
  clampBoxCapacity,
  normalizeBoxType,
  getStorageBoxPreset,
  isStagedForBoxing,
  needsBoxingAction,
  pullComicToStaging,
  computeBoxInsertionHints,
} from '../../src/utils/boxUtils';
import { sortComicsByBoxOrder } from '../../src/utils/comicSortUtils';
import { calculateBoxInnerDimensions, createBoxStack } from '../../src/utils/three-geometry';
import { MIN_BOX_CAPACITY, MAX_BOX_CAPACITY, StorageBox, ComicBook } from '../../src/types';

async function runTests() {
  console.log('Running Storage Box Size & Type Unit Tests...\n');

  // 1. Capacity clamping across full [1, 2000] range
  assert.equal(clampBoxCapacity(35), 35, 'Graded box capacity 35 should be preserved');
  assert.equal(clampBoxCapacity(150), 150, 'Short box capacity 150 should be preserved');
  assert.equal(clampBoxCapacity(300), 300, 'Long box capacity 300 should be preserved (not clamped at 150)');
  assert.equal(clampBoxCapacity(1250), 1250, 'Bookshelf capacity 1250 should be preserved');
  assert.equal(clampBoxCapacity(0, 150), 150, 'Zero capacity should fall back to default');
  assert.equal(clampBoxCapacity(-25, 300), 300, 'Negative capacity should fall back to default');
  assert.equal(clampBoxCapacity('not-a-number', 150), 150, 'NaN capacity should fall back to default');
  assert.equal(clampBoxCapacity(99999), MAX_BOX_CAPACITY, 'Extreme values should clamp at MAX_BOX_CAPACITY (2000)');
  assert.equal(MIN_BOX_CAPACITY, 1);
  console.log('✓ Test 1 Passed: clampBoxCapacity supports 1–2,000 units with safe fallbacks.');

  // 2. Box type normalization & legacy inference
  assert.equal(normalizeBoxType('long_box', 300), 'long_box');
  assert.equal(normalizeBoxType('graded_box', 35), 'graded_box');
  assert.equal(normalizeBoxType(undefined, 150), 'short_box', 'Legacy 150u box infers short_box');
  assert.equal(normalizeBoxType(undefined, 300), 'long_box', 'Legacy 300u box infers long_box');
  assert.equal(normalizeBoxType(undefined, 35), 'graded_box', 'Legacy 35u box infers graded_box');
  assert.equal(normalizeBoxType(undefined, 100), 'magazine_box', 'Legacy 100u box infers magazine_box');
  assert.equal(normalizeBoxType(undefined, 600), 'custom', 'Legacy >350u box infers custom');
  assert.equal(getStorageBoxPreset('long_box').defaultCapacity, 300);
  console.log('✓ Test 2 Passed: normalizeBoxType and getStorageBoxPreset handle explicit and legacy records.');

  // 3. 3D geometry depth scaling & soft clamp for mega-containers
  const shortDims = calculateBoxInnerDimensions(150);
  const longDims = calculateBoxInnerDimensions(300);
  const megaDims = calculateBoxInnerDimensions(2000);
  assert.ok(longDims.depth > shortDims.depth * 1.8, 'Long box 3D depth should scale nearly 2x short box');
  assert.ok(megaDims.depth <= 24.1, 'Extreme 2000u container depth should stay softly capped within 24 units');
  assert.ok(megaDims.depth > longDims.depth, 'Mega container should still be deeper than a 300u long box');

  const longBox: StorageBox = {
    id: 2,
    name: 'Box 02 - Long Box',
    location: 'Closet',
    maxCapacity: 300,
    boxType: 'long_box',
    colorTag: '#3B82F6',
  };
  const emptyStack = createBoxStack(longBox, []);
  assert.equal(emptyStack.innerDimensions.depth, longDims.depth);
  console.log('✓ Test 3 Passed: 3D geometry dimensions scale smoothly for Short, Long, and Mega containers.');

  // 4. Pull-to-Staging & Boxing Assistant insertion hints
  const baseComic = (overrides: Partial<ComicBook>): ComicBook => ({
    id: 'c1',
    title: 'Alpha Flight',
    seriesName: 'Alpha Flight',
    issueNumber: '1',
    publisher: 'Marvel Comics',
    publicationYear: 1983,
    genre: 'Superhero',
    writer: 'John Byrne',
    artist: 'John Byrne',
    coverImage: 'https://example.com/a.webp',
    format: 'Single Issue',
    sizeThickness: 1.0,
    currentBoxId: 2,
    readingStatus: 'Unread',
    readCount: 0,
    condition: 'Near Mint',
    tags: [],
    createdAt: '2025-01-01T00:00:00.000Z',
    updatedAt: '2025-01-01T00:00:00.000Z',
    ...overrides,
  });

  const cInBox = baseComic({ id: 'c-1', issueNumber: '1', currentBoxId: 2 });
  const cPulled = pullComicToStaging(baseComic({ id: 'c-2', issueNumber: '2', currentBoxId: 2 }), '2026-01-01T00:00:00.000Z');
  assert.equal(cPulled.currentBoxId, 0, 'Pulled comic moves to Box 0');
  assert.equal(cPulled.proposedBoxId, 2, 'Pulled comic keeps origin box as proposedBoxId');
  assert.equal(isStagedForBoxing(cPulled), true, 'Pulled comic is recognized as staged for boxing');

  // Pulling a comic that already has a DIFFERENT proposedBoxId preserves that destination
  const cReassigned = baseComic({ id: 'c-reassign', currentBoxId: 1, proposedBoxId: 5 });
  assert.equal(needsBoxingAction(cReassigned), true, 'Cross-box proposed move appears in Boxing Assistant');
  const cReassignedPulled = pullComicToStaging(cReassigned, '2026-01-01T00:00:00.000Z');
  assert.equal(cReassignedPulled.currentBoxId, 0, 'Pulled reassigned comic moves to Box 0');
  assert.equal(cReassignedPulled.proposedBoxId, 5, 'Pulled reassigned comic preserves existing proposedBoxId 5');
  assert.equal(needsBoxingAction(cReassignedPulled), true, 'Pulled reassigned comic still needs boxing to Box 5');

  const cWishlist = baseComic({ id: 'c-w', readingStatus: 'Wishlist', currentBoxId: -1 });
  assert.equal(pullComicToStaging(cWishlist).currentBoxId, -1, 'Wishlist comic is never pulled');
  assert.equal(isStagedForBoxing(cWishlist), false, 'Wishlist comic is never staged for boxing');

  const cBoxZero = baseComic({ id: 'c-0', currentBoxId: 0, proposedBoxId: 0 });
  assert.equal(isStagedForBoxing(cBoxZero), false, 'Box 0 comic with no proposed box is not staged for boxing');

  const cAfter = baseComic({ id: 'c-3', issueNumber: '3', currentBoxId: 2, sizeThickness: 2.0 });
  const hints = computeBoxInsertionHints([cPulled], [cInBox, cAfter], sortComicsByBoxOrder);
  const hint = hints.get('c-2');
  assert.ok(hint, 'Insertion hint computed for pulled comic');
  assert.equal(hint!.position, 2);
  assert.equal(hint!.totalInBox, 3);
  assert.equal(hint!.depthUnits, 1.0);
  assert.equal(hint!.prevComic?.id, 'c-1');
  assert.equal(hint!.nextComic?.id, 'c-3');
  console.log('✓ Test 4 Passed: Pull-to-staging and Boxing Assistant insertion hints verified.');

  console.log('\nAll Storage Box Size & Type unit tests passed!');
}

runTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
