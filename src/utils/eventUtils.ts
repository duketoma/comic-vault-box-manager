import { ComicBook, EventProfile } from '../types';

/**
 * Converts an event name into a stable URL-safe slug.
 * e.g. "Age of Apocalypse" -> "age-of-apocalypse"
 */
export function slugifyEvent(name: string | null | undefined): string {
  const cleaned = String(name || '')
    .trim()
    .toLowerCase()
    .replace(/['’"`]/g, '')
    .replace(/[^a-z0-9\s-]/g, ' ')
    .replace(/[\s_-]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return cleaned || 'unknown-event';
}

/**
 * Returns the canonical comic ID used in EventProfile.issueOrder.
 * Uses masterComicId when present so canonical orders stay consistent across users.
 */
export function getComicCanonicalOrderKey(comic: Partial<ComicBook> | null | undefined): string {
  if (!comic) return '';
  return String(comic.masterComicId || comic.id || '').trim();
}

/**
 * Resolves a raw event name against canonical EventProfile records.
 * Matching order:
 * 1. Exact case-insensitive match on name
 * 2. Exact case-insensitive match on aliases
 * 3. Exact slug match
 */
export function findEventProfile(
  eventName: string | null | undefined,
  profiles: EventProfile[] = []
): EventProfile | null {
  if (!eventName || !Array.isArray(profiles) || profiles.length === 0) {
    return null;
  }
  const raw = String(eventName).trim();
  if (!raw) return null;
  const lower = raw.toLowerCase();
  const slug = slugifyEvent(raw);

  for (const p of profiles) {
    if ((p.name || '').trim().toLowerCase() === lower) {
      return p;
    }
  }

  for (const p of profiles) {
    if (Array.isArray(p.aliases)) {
      for (const alias of p.aliases) {
        if ((alias || '').trim().toLowerCase() === lower) {
          return p;
        }
      }
    }
  }

  for (const p of profiles) {
    if ((p.slug || '').trim().toLowerCase() === slug) {
      return p;
    }
  }

  return null;
}

/**
 * Builds an O(1) lookup map: eventSlug -> (comicCanonicalKey -> 0-based order index).
 * Also registers alias slugs so comics with minor naming variants still match.
 */
export function buildEventOrderLookup(
  profiles: EventProfile[] = []
): Map<string, Map<string, number>> {
  const lookup = new Map<string, Map<string, number>>();
  if (!Array.isArray(profiles)) return lookup;

  for (const profile of profiles) {
    if (!profile || !Array.isArray(profile.issueOrder) || profile.issueOrder.length === 0) {
      continue;
    }
    const rankMap = new Map<string, number>();
    profile.issueOrder.forEach((rawId, idx) => {
      const id = String(rawId || '').trim();
      if (id && !rankMap.has(id)) {
        rankMap.set(id, idx);
      }
    });
    if (rankMap.size === 0) continue;

    const primarySlug = slugifyEvent(profile.slug || profile.name);
    lookup.set(primarySlug, rankMap);
    if (profile.name) {
      lookup.set(slugifyEvent(profile.name), rankMap);
    }
    if (Array.isArray(profile.aliases)) {
      for (const alias of profile.aliases) {
        if (alias && alias.trim()) {
          lookup.set(slugifyEvent(alias), rankMap);
        }
      }
    }
  }

  return lookup;
}
