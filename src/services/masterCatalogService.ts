import { ComicBook, SeriesIssueTotal } from '../types';
import { buildApiUrl } from './apiConfig';
import { getAuthHeaders } from './auth';

export interface MasterCatalogSnapshot {
  comics: ComicBook[];
  seriesTotals: SeriesIssueTotal[];
  generatedAt: string;
}

const CACHE_TTL_MS = 5 * 60 * 1000;

let cachedSnapshot: MasterCatalogSnapshot | null = null;
let cachedAtMs = 0;
let inFlightPromise: Promise<MasterCatalogSnapshot> | null = null;

export function clearMasterCatalogCache(): void {
  cachedSnapshot = null;
  cachedAtMs = 0;
  inFlightPromise = null;
}

/**
 * Lazily fetches the Master Catalog snapshot from GET /api/catalog/snapshot
 * with 5-minute in-memory caching and concurrent request deduplication.
 * Gracefully returns an empty snapshot when offline or unauthenticated.
 */
export async function loadMasterCatalogSnapshot(
  forceRefresh = false
): Promise<MasterCatalogSnapshot> {
  const now = Date.now();
  if (!forceRefresh && cachedSnapshot && now - cachedAtMs < CACHE_TTL_MS) {
    return cachedSnapshot;
  }

  if (!forceRefresh && inFlightPromise) {
    return inFlightPromise;
  }

  inFlightPromise = (async () => {
    try {
      const url = buildApiUrl('/api/catalog/snapshot');
      const authHeaders = await getAuthHeaders();
      const response = await fetch(url, {
        headers: {
          ...authHeaders,
        },
      });
      if (!response.ok) {
        return { comics: [], seriesTotals: [], generatedAt: '' };
      }
      const data = await response.json();
      const snapshot: MasterCatalogSnapshot = {
        comics: Array.isArray(data?.comics) ? data.comics : [],
        seriesTotals: Array.isArray(data?.seriesTotals) ? data.seriesTotals : [],
        generatedAt: typeof data?.generatedAt === 'string' ? data.generatedAt : new Date().toISOString(),
      };
      // Only cache non-empty snapshots or valid responses when authenticated
      cachedSnapshot = snapshot;
      cachedAtMs = Date.now();
      return snapshot;
    } catch {
      return { comics: [], seriesTotals: [], generatedAt: '' };
    } finally {
      inFlightPromise = null;
    }
  })();

  return inFlightPromise;
}
