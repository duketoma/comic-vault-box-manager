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
 * Returns the internal numeric box ID when present, falling back to parsing
 * a leading box number from the box name only if `id` is unavailable.
 */
export function getBoxNumber(box: Partial<StorageBox>): number | null {
  if (!box) return null;

  if (typeof box.id === 'number' && Number.isFinite(box.id)) {
    return box.id;
  }

  if (box.name) {
    const match = box.name.match(/^\s*(?:box\s*#?|#)?\s*(\d+)\b/i);
    if (match && match[1]) {
      return parseInt(match[1], 10);
    }
  }

  return null;
}

/**
 * Returns a clean display name for a storage box, stripping any legacy leading
 * numeric prefix (e.g. "01 - X-Men" or "Box 02 - Spider-Man") while preserving
 * hyphens inside actual titles (e.g. "Spider-Man", "X-Men").
 */
export function getBoxDisplayName(box: Partial<StorageBox> | null | undefined): string {
  const raw = (box?.name || '').trim();
  if (!raw) {
    return typeof box?.id === 'number' ? `Box #${box.id}` : 'Unnamed Box';
  }
  const stripped = raw.replace(/^\s*(?:box\s*#?\s*)?\d+\s*[-–:]\s*/i, '').trim();
  return stripped || raw;
}

/**
 * Natural numerical compare helper for StorageBox objects.
 * Always orders boxes by their internal numeric box ID (0, 1, 2, ..., 10, 11...)
 * regardless of whether the box name has a numeric prefix.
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

  // Fallback to natural string compare with numeric sorting enabled
  return (a.name || '').localeCompare(b.name || '', undefined, { numeric: true, sensitivity: 'base' });
}

/**
 * Returns a new array of boxes sorted naturally by numerical box number.
 */
export function sortBoxes(boxes: StorageBox[]): StorageBox[] {
  if (!Array.isArray(boxes)) return [];
  return [...boxes].sort(compareBoxes);
}

/**
 * Returns true when an owned comic is currently in Box #0 (staging area)
 * AND has a physical target/return box (proposedBoxId > 0).
 * Covers both "pulled" comics and newly added comics awaiting boxing.
 */
export function isStagedForBoxing(comic: Partial<ComicBook> | null | undefined): boolean {
  if (!comic) return false;
  if (comic.readingStatus === 'Wishlist') return false;
  const currentBox = Number(comic.currentBoxId ?? 0);
  const proposedBox = comic.proposedBoxId !== undefined && comic.proposedBoxId !== null
    ? Number(comic.proposedBoxId)
    : 0;
  return currentBox === 0 && Number.isFinite(proposedBox) && proposedBox > 0;
}

/**
 * Returns true when an owned comic has a pending physical box placement
 * (either staged in Box #0 awaiting boxing OR assigned a different target box > 0).
 */
export function needsBoxingAction(comic: Partial<ComicBook> | null | undefined): boolean {
  if (!comic) return false;
  if (comic.readingStatus === 'Wishlist') return false;
  const currentBox = Number(comic.currentBoxId ?? 0);
  const proposedBox = comic.proposedBoxId !== undefined && comic.proposedBoxId !== null
    ? Number(comic.proposedBoxId)
    : 0;
  return Number.isFinite(proposedBox) && proposedBox > 0 && proposedBox !== currentBox;
}

/**
 * Alias for isStagedForBoxing — used in UI when indicating a comic is pulled out of its box.
 */
export const isPulledComic = isStagedForBoxing;

/**
 * Moves an owned comic currently inside a physical box (> 0) into Box #0 staging.
 * If the comic already has a different valid proposedBoxId (> 0), that destination
 * is preserved; otherwise its origin box is recorded as proposedBoxId.
 * Leaves Box #0 and Wishlist comics unchanged.
 */
export function pullComicToStaging(
  comic: ComicBook,
  nowIso: string = new Date().toISOString()
): ComicBook {
  if (!comic || comic.readingStatus === 'Wishlist') return comic;
  const currentBox = Number(comic.currentBoxId ?? 0);
  if (!Number.isFinite(currentBox) || currentBox <= 0) return comic;
  const existingProposed =
    comic.proposedBoxId !== undefined && comic.proposedBoxId !== null
      ? Number(comic.proposedBoxId)
      : 0;
  const keepProposed =
    Number.isFinite(existingProposed) && existingProposed > 0 && existingProposed !== currentBox;
  return {
    ...comic,
    currentBoxId: 0,
    proposedBoxId: keepProposed ? existingProposed : currentBox,
    updatedAt: nowIso,
  };
}

export interface BoxInsertionHint {
  comicId: string;
  position: number;     // 1-indexed position inside target box
  totalInBox: number;   // total comics in target box once all staged items for it are placed
  depthUnits: number;   // cumulative sizeThickness before this comic (0-based depth)
  prevComic: ComicBook | null;
  nextComic: ComicBook | null;
}

/**
 * Computes exact insertion positions, thickness depth, and before/after neighbor
 * comics for every staged comic destined for `targetBoxId`.
 */
export function computeBoxInsertionHints(
  stagedForBox: ComicBook[],
  existingInBox: ComicBook[],
  sortFn: (comics: ComicBook[]) => ComicBook[]
): Map<string, BoxInsertionHint> {
  const hints = new Map<string, BoxInsertionHint>();
  if (!Array.isArray(stagedForBox) || stagedForBox.length === 0) return hints;

  const stagedIdSet = new Set(stagedForBox.map((c) => c.id));
  const merged = sortFn([
    ...existingInBox.filter((c) => !stagedIdSet.has(c.id)),
    ...stagedForBox,
  ]);

  let cumulativeDepth = 0;
  for (let i = 0; i < merged.length; i++) {
    const comic = merged[i];
    const thickness = Number(comic.sizeThickness ?? 1.0);
    const safeThickness = Number.isFinite(thickness) && thickness >= 0 ? thickness : 1.0;

    if (stagedIdSet.has(comic.id)) {
      hints.set(comic.id, {
        comicId: comic.id,
        position: i + 1,
        totalInBox: merged.length,
        depthUnits: Math.round(cumulativeDepth * 10) / 10,
        prevComic: i > 0 ? merged[i - 1] : null,
        nextComic: i < merged.length - 1 ? merged[i + 1] : null,
      });
    }

    cumulativeDepth += safeThickness;
  }

  return hints;
}
