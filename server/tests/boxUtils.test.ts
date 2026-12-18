import assert from 'node:assert/strict';
import {
  clampBoxCapacity,
  normalizeBoxType,
  getStorageBoxPreset,
} from '../../src/utils/boxUtils';
import { calculateBoxInnerDimensions, createBoxStack } from '../../src/utils/three-geometry';
import { MIN_BOX_CAPACITY, MAX_BOX_CAPACITY, StorageBox } from '../../src/types';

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

  console.log('\nAll Storage Box Size & Type unit tests passed!');
}

runTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
