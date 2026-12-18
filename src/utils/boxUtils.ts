import {
  StorageBox,
  StorageBoxPreset,
  StorageBoxType,
  STORAGE_BOX_PRESETS,
  MIN_BOX_CAPACITY,
  MAX_BOX_CAPACITY,
  ComicBook,
} from '../types';

const VALID_BOX_TYPES = new Set<StorageBoxType>(STORAGE_BOX_PRESETS.map((p) => p.type));

/**
 * Clamps a storage box capacity value to the supported range [1, 2000].
 * Falls back to `fallback` (default 150) if input is missing or non-finite.
 */
export function clampBoxCapacity(value: unknown, fallback = 150): number {
  const num = Number(value);
  if (!Number.isFinite(num) || num <= 0) {
    return Math.min(MAX_BOX_CAPACITY, Math.max(MIN_BOX_CAPACITY, fallback));
  }
  return Math.min(MAX_BOX_CAPACITY, Math.max(MIN_BOX_CAPACITY, Math.round(num)));
}

/**
 * Resolves a valid StorageBoxType, inferring an appropriate preset from capacity
 * when migrating legacy records that lack an explicit `boxType`.
 */
export function normalizeBoxType(boxType: unknown, maxCapacity?: number): StorageBoxType {
  if (typeof boxType === 'string' && VALID_BOX_TYPES.has(boxType as StorageBoxType)) {
    return boxType as StorageBoxType;
  }
  const cap = Number(maxCapacity);
  if (Number.isFinite(cap) && cap > 0) {
    if (cap <= 50) return 'graded_box';
    if (cap <= 115) return 'magazine_box';
    if (cap <= 185) return 'short_box';
    if (cap >= 265 && cap <= 350) return 'long_box';
    if (cap > 350) return 'custom';
    return 'bookshelf';
  }
  return 'short_box';
}

/**
 * Returns the StorageBoxPreset metadata matching a box's type (or inferred type).
 */
export function getStorageBoxPreset(boxType?: unknown, maxCapacity?: number): StorageBoxPreset {
  const resolvedType = normalizeBoxType(boxType, maxCapacity);
  return STORAGE_BOX_PRESETS.find((p) => p.type === resolvedType) || STORAGE_BOX_PRESETS[0];
}

/**
 * Determines whether a comic book has a true pending proposed box move.
 *
 * Rules:
 * 1. Wishlist comics are unowned items and never count as pending collection moves.
 * 2. If proposedBoxId is undefined, null, or missing, it is not a move.
 * 3. If Proposed Box and Box are the same, the comic is where it ought to be for now (not a move).
 * 4. Only if Proposed Box is different than current Box, and the comic is owned (not In Wishlist),
 *    is it a true proposed move.
 */
export function isTrueProposedMove(comic: Partial<ComicBook> | null | undefined): boolean {
  if (!comic) return false;

  // Unowned / wishlist comics never count as pending moves
  if (comic.readingStatus === 'Wishlist') {
    return false;
  }

  // Must have a valid proposedBoxId set
  if (comic.proposedBoxId === undefined || comic.proposedBoxId === null) {
    return false;
  }

  const currentBox = Number(comic.currentBoxId ?? 0);
  const proposedBox = Number(comic.proposedBoxId);

  return proposedBox !== currentBox;
}


/**
 * Extracts numeric box number from box name or box ID.
 * Handles patterns like "Box #1", "Box #10", "Box 02 - X-Men", "Box 15", "#3", etc.
 */
export function getBoxNumber(box: Partial<StorageBox>): number | null {
  if (!box) return null;

  if (box.name) {
    // Match "Box #10", "Box 10", "Box#10", "Box 01", "#10", or standalone digits
    const match = box.name.match(/(?:box\s*#?|#)\s*(\d+)/i) || box.name.match(/\b(\d+)\b/);
    if (match && match[1]) {
      return parseInt(match[1], 10);
    }
  }

  if (typeof box.id === 'number') {
    return box.id;
  }

  return null;
}

/**
 * Natural numerical compare helper for StorageBox objects.
 * Orders boxes numerically (1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15)
 * instead of alphabetical string order ("Box #1", "Box #10", "Box #2").
 */
export function compareBoxes(a: StorageBox, b: StorageBox): number {
  if (!a && !b) return 0;
  if (!a) return 1;
  if (!b) return -1;

  // Box 0 (Staging/Unallocated) always comes first if present
  if (a.id === 0 && b.id !== 0) return -1;
  if (b.id === 0 && a.id !== 0) return 1;

  const numA = getBoxNumber(a);
  const numB = getBoxNumber(b);

  if (numA !== null && numB !== null && numA !== numB) {
    return numA - numB;
  }

  if (a.id !== b.id) {
    return a.id - b.id;
  }

  // Fallback to natural string compare with numeric sorting enabled
  return a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' });
}

/**
 * Returns a new array of boxes sorted naturally by numerical box number.
 */
export function sortBoxes(boxes: StorageBox[]): StorageBox[] {
  if (!Array.isArray(boxes)) return [];
  return [...boxes].sort(compareBoxes);
}
