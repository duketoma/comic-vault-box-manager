/**
 * Master Catalog Immutability Guard for Non-Admin Collection Writes.
 *
 * When a non-admin user saves or syncs a comic linked to a canonical `master_comics`
 * document, all bibliographic fields and master cover URLs are pinned to the master
 * document while personal ownership fields (box, reading status, copies owned,
 * condition, purchase price, notes, tags, personal cover overrides) remain editable.
 */

export const MASTER_IMMUTABLE_FIELDS = [
  'title',
  'issueNumber',
  'volume',
  'seriesName',
  'fullTitle',
  'publisher',
  'publicationYear',
  'publicationMonth',
  'publicationDate',
  'genre',
  'writer',
  'artist',
  'coverArtist',
  'creatorContributions',
  'characterAppearances',
  'format',
  'sizeThickness',
  'event',
] as const;

export type MasterImmutableField = (typeof MASTER_IMMUTABLE_FIELDS)[number];

/**
 * Returns a copy of `incoming` where all canonical bibliographic metadata and
 * `masterCoverImage` / `masterCoverImageFull` are strictly enforced from `masterDoc`.
 * Personal ownership fields and `coverImageOverride` / `coverImageFullOverride` are preserved.
 */
export function applyMasterImmutability(
  incoming: Record<string, any>,
  masterDoc: Record<string, any>,
  existingUserDoc?: Record<string, any>
): Record<string, any> {
  const merged: Record<string, any> = {
    ...(existingUserDoc || {}),
    ...incoming,
  };

  merged.masterComicId = String(masterDoc.id || incoming.masterComicId || incoming.id || '');

  for (const field of MASTER_IMMUTABLE_FIELDS) {
    if (Object.prototype.hasOwnProperty.call(masterDoc, field)) {
      const value = masterDoc[field];
      merged[field] = Array.isArray(value) ? [...value] : value;
    } else if (field === 'creatorContributions' || field === 'characterAppearances') {
      merged[field] = [];
    } else {
      merged[field] = null;
    }
  }

  // Pin master cover URLs from canonical master_comics
  const masterCoverImage =
    typeof masterDoc.coverImage === 'string' && masterDoc.coverImage.trim()
      ? masterDoc.coverImage.trim()
      : 'NoImage.webp';
  const masterCoverImageFull =
    typeof masterDoc.coverImageFull === 'string' && masterDoc.coverImageFull.trim()
      ? masterDoc.coverImageFull.trim()
      : null;

  merged.masterCoverImage = masterCoverImage;
  merged.masterCoverImageFull = masterCoverImageFull;

  // Preserve personal overrides from incoming (or fall back to existingUserDoc if omitted)
  const hasIncomingOverride = Object.prototype.hasOwnProperty.call(incoming, 'coverImageOverride');
  const coverImageOverride = hasIncomingOverride
    ? incoming.coverImageOverride || null
    : existingUserDoc?.coverImageOverride || null;

  const hasIncomingFullOverride = Object.prototype.hasOwnProperty.call(
    incoming,
    'coverImageFullOverride'
  );
  const coverImageFullOverride = hasIncomingFullOverride
    ? incoming.coverImageFullOverride || null
    : existingUserDoc?.coverImageFullOverride || null;

  merged.coverImageOverride = coverImageOverride;
  merged.coverImageFullOverride = coverImageFullOverride;

  // Recompute effective cover URLs
  merged.coverImage = coverImageOverride || masterCoverImage || 'NoImage.webp';
  merged.coverImageFull = coverImageFullOverride || masterCoverImageFull || null;

  return merged;
}
