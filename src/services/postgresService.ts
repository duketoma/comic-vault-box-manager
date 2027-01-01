import {
  BatchValuationStatus,
  ComicBook,
  ComicValuationResult,
  EventProfile,
  PublisherProfile,
  SeriesIssueTotal,
  StorageBox,
  ValuationScope,
} from '../types';
import { compressBase64Image } from '../utils/imageUtils';
import { sortBoxes } from '../utils/boxUtils';
import { buildApiUrl } from './apiConfig';
import { getAuthHeaders } from './auth';

export interface CollectionResponse {
  comics: ComicBook[];
  boxes: StorageBox[];
  seriesTotals?: SeriesIssueTotal[];
  creatorTypes?: string[];
}

async function request(path: string, options?: RequestInit) {
  const url = buildApiUrl(path);
  const authHeaders = await getAuthHeaders();
  const response = await fetch(url, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...authHeaders,
      ...options?.headers,
    },
  });
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    const err: Error & { status?: number } = new Error(body.error || `Database request failed (${response.status})`);
    err.status = response.status;
    throw err;
  }
  return response;
}

export async function prepareComic(comic: ComicBook): Promise<ComicBook> {
  const clean = structuredClone(comic);
  if (clean.coverImage?.startsWith('data:image') && clean.coverImage.length > 250000) {
    clean.coverImage = await compressBase64Image(clean.coverImage, 800, 0.7);
  }
  if (clean.coverImage?.length > 800000) clean.coverImage = 'NoImage.webp';

  if (clean.coverImageFull?.startsWith('data:image') && clean.coverImageFull.length > 250000) {
    clean.coverImageFull = await compressBase64Image(clean.coverImageFull, 1600, 0.75);
  }
  return clean;
}

export async function loadCollection(): Promise<CollectionResponse> {
  const response = await request('/api/collection');
  const collection = await response.json() as CollectionResponse;
  return {
    comics: collection.comics,
    boxes: sortBoxes(collection.boxes),
    seriesTotals: collection.seriesTotals || [],
    creatorTypes: collection.creatorTypes || [],
  };
}

export async function fetchCreatorTypes(): Promise<string[]> {
  const response = await request('/api/creator-types');
  const data = await response.json() as { creatorTypes: string[] };
  return data.creatorTypes || [];
}

function serializeComicPayload(comic: ComicBook): Record<string, unknown> {
  return {
    ...comic,
    // Preserve explicit clearing as null so JSON.stringify doesn't omit the key
    // and cause Firestore merge writes / sync merges to retain the old event.
    event: typeof comic.event === 'string' && comic.event.trim() ? comic.event.trim() : null,
  };
}

export async function saveComic(comic: ComicBook) {
  const cleanComic = await prepareComic(comic);
  await request(`/api/comics/${encodeURIComponent(cleanComic.id)}`, {
    method: 'PUT', body: JSON.stringify(serializeComicPayload(cleanComic)),
  });
}

export async function deleteComic(comicId: string) {
  await request(`/api/comics/${encodeURIComponent(comicId)}`, { method: 'DELETE' });
}

/** Replaces the stored comic collection, including removals. */
export async function replaceComics(comics: ComicBook[]) {
  const cleanComics = await Promise.all(comics.map(prepareComic));
  await request('/api/comics', {
    method: 'PUT',
    body: JSON.stringify({ comics: cleanComics.map(serializeComicPayload) }),
  });
}

/** Transactionally saves/upserts a batch of comics without removing any existing ones. */
export async function saveComicsBatch(comics: ComicBook[]): Promise<{ success: boolean; count: number }> {
  const cleanComics = await Promise.all(comics.map(prepareComic));
  const res = await request('/api/comics/batch', {
    method: 'POST',
    body: JSON.stringify({ comics: cleanComics.map(serializeComicPayload) }),
  });
  return (await res.json()) as { success: boolean; count: number };
}

export async function saveBox(box: StorageBox) {
  await request(`/api/boxes/${box.id}`, { method: 'PUT', body: JSON.stringify(box) });
}

export async function deleteBox(boxId: number) {
  await request(`/api/boxes/${boxId}`, { method: 'DELETE' });
}

export async function saveBoxes(boxes: StorageBox[]) {
  await Promise.all(boxes.map(saveBox));
}

/** Replaces the stored box list, including removed boxes. */
export async function replaceBoxes(boxes: StorageBox[]) {
  await request('/api/boxes', { method: 'PUT', body: JSON.stringify({ boxes }) });
}

/**
 * Fetch comics in a specific box, ordered for 3D visualization.
 * Returns comics sorted by creation order (stable ordering from front to back).
 */
export async function fetchBoxComics(boxId: number): Promise<{
  box: { id: number; name: string };
  comics: ComicBook[];
  count: number;
}> {
  const response = await request(`/api/boxes/${boxId}/comics`);
  return response.json();
}

/**
 * Fetch multiple Google Sheet subsheets in parallel.
 */
export async function fetchGoogleSubsheets(payload: {
  spreadsheetId: string;
  sheetNames: Record<string, string>;
  accessToken?: string;
}): Promise<{
  success: boolean;
  spreadsheetId: string;
  subsheets: Record<string, { sheetName: string; headers: string[]; rows: string[][]; rowCount: number; error?: string }>;
}> {
  try {
    const response = await request('/api/google-sheets/fetch-subsheets', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return response.json();
  } catch (err: any) {
    // If the batch endpoint is not yet available (e.g. 404 from older server before restart),
    // fallback gracefully to fetching each tab individually via /api/google-sheets/fetch
    if (err.message && err.message.includes('404')) {
      console.warn('Batch endpoint returned 404, falling back to individual tab fetching...');
      const results: Record<string, { sheetName: string; headers: string[]; rows: string[][]; rowCount: number; error?: string }> = {};

      await Promise.all(
        Object.entries(payload.sheetNames).map(async ([key, sheetName]) => {
          const name = String(sheetName || '').trim();
          if (!name) return;
          try {
            const singleResp = await request('/api/google-sheets/fetch', {
              method: 'POST',
              body: JSON.stringify({
                spreadsheetId: payload.spreadsheetId,
                sheetName: name,
                accessToken: payload.accessToken,
              }),
            });
            const singleData = await singleResp.json();
            results[key] = {
              sheetName: name,
              headers: singleData.headers || [],
              rows: singleData.rows || [],
              rowCount: (singleData.rows || []).length,
            };
          } catch (tabErr: any) {
            results[key] = {
              sheetName: name,
              headers: [],
              rows: [],
              rowCount: 0,
              error: tabErr.message,
            };
          }
        })
      );

      return {
        success: true,
        spreadsheetId: payload.spreadsheetId,
        subsheets: results,
      };
    }
    throw err;
  }
}

/**
 * Imports and persists subsheets data (creators, creator types, contributors, character appearances, series totals) into PostgreSQL.
 */
export async function importSubsheetsData(payload: {
  creators?: Array<{ firstName?: string; lastName?: string; fullName: string }>;
  creatorTypes?: Array<{ typeName: string }>;
  contributors?: Array<{ seriesName?: string; fullTitle: string; creatorFullName: string; creatorType: string }>;
  characterAppearances?: Array<{ seriesName?: string; fullTitle: string; characterName: string; appearanceType: string }>;
  seriesTotals?: Array<{ publisher: string; seriesName: string; volume?: string; issueCount: number }>;
  syncWithComics?: boolean;
}): Promise<{
  success: boolean;
  counts: {
    creators: number;
    creatorTypes: number;
    contributors: number;
    characterAppearances: number;
    seriesTotals?: number;
    comicsUpdated: number;
  };
}> {
  const response = await request('/api/import/subsheets', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return response.json();
}

/**
 * Fetches all series issue totals (total published issue counts).
 */
export async function fetchSeriesTotals(): Promise<SeriesIssueTotal[]> {
  const response = await request('/api/series-totals');
  return response.json();
}

/**
 * Batch saves or updates series issue totals in PostgreSQL / Firestore.
 */
export async function saveSeriesTotals(
  seriesTotals: SeriesIssueTotal[]
): Promise<{ success: boolean; count: number; seriesTotals?: SeriesIssueTotal[] }> {
  const response = await request('/api/series-totals', {
    method: 'POST',
    body: JSON.stringify({ seriesTotals }),
  });
  return response.json();
}

/**
 * Updates an existing series issue total record in place (Admin only),
 * supporting renaming seriesName/volume without leaving duplicates and optionally
 * updating matching comics in the collection.
 */
export async function updateSeriesTotal(
  idOrKey: string | number,
  payload: {
    publisher: string;
    seriesName: string;
    volume?: string;
    issueCount: number;
    regularIssueCount?: number;
    annualIssueCount?: number;
    status?: 'Ongoing' | 'Completed';
    originalSeriesName?: string;
    originalVolume?: string;
    updateMatchingComics?: boolean;
  }
): Promise<{ success: boolean; seriesTotal: SeriesIssueTotal; comicsUpdated: number }> {
  const safeId = encodeURIComponent(String(idOrKey || 'by-key'));
  const response = await request(`/api/series-totals/${safeId}`, {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
  return response.json();
}

/**
 * Deletes a series issue total record (Admin only).
 */
export async function deleteSeriesTotal(
  idOrKey: string | number,
  meta?: { seriesName?: string; volume?: string }
): Promise<{ success: boolean; deleted: number }> {
  const params = new URLSearchParams();
  if (meta?.seriesName) params.set('seriesName', meta.seriesName);
  if (meta?.volume !== undefined) params.set('volume', meta.volume);
  const qs = params.toString();
  const safeId = encodeURIComponent(String(idOrKey || 'by-key'));
  const response = await request(`/api/series-totals/${safeId}${qs ? `?${qs}` : ''}`, {
    method: 'DELETE',
  });
  return response.json();
}

/**
 * Admin: Renames or merges a creator across all records.
 */
export async function renameAdminCreator(
  fromName: string,
  toName: string
): Promise<{ success: boolean; comicsUpdated: number }> {
  const response = await request('/api/admin/creators/rename', {
    method: 'POST',
    body: JSON.stringify({ fromName, toName }),
  });
  return response.json();
}

/**
 * Admin: Adds a new canonical creator role type.
 */
export async function addAdminCreatorType(
  typeName: string
): Promise<{ success: boolean; typeName: string }> {
  const response = await request('/api/admin/creator-types', {
    method: 'POST',
    body: JSON.stringify({ typeName }),
  });
  return response.json();
}

/**
 * Admin: Renames or merges a creator role type across all records.
 */
export async function renameAdminCreatorType(
  fromType: string,
  toType: string
): Promise<{ success: boolean; comicsUpdated: number }> {
  const response = await request('/api/admin/creator-types/rename', {
    method: 'POST',
    body: JSON.stringify({ fromType, toType }),
  });
  return response.json();
}

/**
 * Admin: Deletes a canonical creator role type.
 */
export async function deleteAdminCreatorType(
  typeName: string
): Promise<{ success: boolean }> {
  const response = await request(`/api/admin/creator-types/${encodeURIComponent(typeName)}`, {
    method: 'DELETE',
  });
  return response.json();
}

/**
 * Fetches all creators with issue counts, series, and role breakdowns.
 */
export async function fetchCreatorsList() {
  const response = await request('/api/creators');
  return response.json();
}

/**
 * Fetches analytics report on creators, multi-role creators (pencillers who write), and character appearances.
 */
export async function fetchCreatorReportsData() {
  const response = await request('/api/reports/creators');
  return response.json();
}

/**
 * Looks up a live condition-adjusted market value quote for a comic.
 */
export async function lookupComicValuation(payload: {
  id?: string;
  title: string;
  seriesName?: string;
  issueNumber: string;
  volume?: string;
  publicationYear?: number;
  publisher?: string;
  format?: string;
  condition?: string;
  purchasePrice?: number;
  estimatedValue?: number;
  tags?: string[];
  notes?: string;
}): Promise<ComicValuationResult> {
  const response = await request('/api/valuation/lookup', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  const data = (await response.json()) as { valuation: ComicValuationResult };
  return data.valuation;
}

/**
 * Refreshes and persists the market value for a single comic in PostgreSQL.
 */
export async function refreshSingleComicValuation(
  comicId: string,
  force = false
): Promise<{ valuation: ComicValuationResult; comic: ComicBook }> {
  const response = await request(`/api/valuation/comics/${encodeURIComponent(comicId)}/refresh`, {
    method: 'POST',
    body: JSON.stringify({ force }),
  });
  return response.json();
}

/**
 * Reads the current batch valuation queue status, scheduler settings, and coverage stats.
 */
export async function fetchValuationStatus(): Promise<BatchValuationStatus> {
  const response = await request('/api/valuation/status');
  return response.json();
}

/**
 * Starts a rolling background batch valuation update.
 */
export async function startValuationBatch(options?: {
  scope?: ValuationScope;
  limit?: number;
  stepDelayMs?: number;
}): Promise<BatchValuationStatus> {
  const response = await request('/api/valuation/batch/start', {
    method: 'POST',
    body: JSON.stringify(options || {}),
  });
  return response.json();
}

/**
 * Stops an active rolling background batch valuation update.
 */
export async function stopValuationBatch(): Promise<BatchValuationStatus> {
  const response = await request('/api/valuation/batch/stop', {
    method: 'POST',
  });
  return response.json();
}

/**
 * Updates periodic background valuation scheduler configuration.
 */
export async function updateValuationScheduler(settings: {
  schedulerEnabled?: boolean;
  staleThresholdDays?: number;
  dailyBatchLimit?: number;
}): Promise<BatchValuationStatus> {
  const response = await request('/api/valuation/scheduler', {
    method: 'POST',
    body: JSON.stringify(settings),
  });
  return response.json();
}

export interface UserProfileResponse {
  uid: string;
  email: string;
  displayName: string;
  avatarUrl: string | null;
  role: 'user' | 'admin';
  vipTier: 'free' | 'collector' | 'archivist';
  isBannedFromProposals: boolean;
  storageBytesUsed: number;
  dailyUsage: {
    usageDate: string;
    readsCount: number;
    writesCount: number;
  };
}

/**
 * Fetches the authenticated user's profile, tier, storage usage, and daily sync quota.
 */
export async function fetchCurrentUserProfile(): Promise<UserProfileResponse> {
  const response = await request('/api/auth/me');
  return response.json();
}

/**
 * Uploads a compressed WebP cover image to Firebase Cloud Storage:
 * - Admin with isMasterCatalog=true: writes to covers/master/* (or covers/master-full/*)
 * - VIP user: writes to covers/users/{uid}/* as a personal high-quality override
 */
export async function uploadComicCoverToStorage(payload: {
  comicId: string;
  imageBufferBase64: string;
  targetType?: 'front' | 'full';
  isMasterCatalog?: boolean;
  preservePersonalOverride?: boolean;
  highResSourceUrl?: string;
}): Promise<{
  success: boolean;
  isMaster?: boolean;
  isPersonalOverride?: boolean;
  storagePath: string;
  url: string;
  sizeBytes: number;
}> {
  const response = await request('/api/storage/upload-cover', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return response.json();
}

/**
 * Reverts a comic's front or full cover back to the canonical master catalog WebP cover
 * by clearing coverImageOverride / coverImageFullOverride in Firestore.
 */
export async function revertComicCoverToMaster(payload: {
  comicId: string;
  targetType?: 'front' | 'full';
}): Promise<{ success: boolean; revertedKey: string }> {
  const response = await request('/api/storage/revert-cover', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return response.json();
}

/**
 * Fetches canonical publisher profiles (logos, accent colors, editorial blurbs).
 */
export async function fetchPublishers(): Promise<PublisherProfile[]> {
  const response = await request('/api/publishers');
  const data = (await response.json()) as { publishers?: PublisherProfile[] };
  return Array.isArray(data?.publishers) ? data.publishers : [];
}

/**
 * Creates or updates a canonical publisher profile (Admin only).
 */
export async function savePublisherProfile(
  slug: string,
  profile: Partial<PublisherProfile>
): Promise<PublisherProfile> {
  const response = await request(`/api/publishers/${encodeURIComponent(slug)}`, {
    method: 'PUT',
    body: JSON.stringify(profile),
  });
  const data = (await response.json()) as { publisher: PublisherProfile };
  return data.publisher;
}

/**
 * Uploads and normalizes a publisher logo via server sharp pipeline (Admin only).
 */
export async function uploadPublisherLogo(
  slug: string,
  imageBufferBase64: string,
  name?: string
): Promise<{
  success: boolean;
  logoUrl: string;
  width: number;
  height: number;
  sizeBytes: number;
  hasAlpha: boolean;
}> {
  const response = await request(`/api/publishers/${encodeURIComponent(slug)}/logo`, {
    method: 'POST',
    body: JSON.stringify({ imageBufferBase64, name }),
  });
  return response.json();
}

/**
 * Deletes a canonical publisher profile (Admin only).
 */
export async function deletePublisherProfile(slug: string): Promise<void> {
  await request(`/api/publishers/${encodeURIComponent(slug)}`, {
    method: 'DELETE',
  });
}

/**
 * Fetches canonical event profiles (blurbs and canonical reading orders).
 */
export async function fetchEvents(): Promise<EventProfile[]> {
  const response = await request('/api/events');
  const data = (await response.json()) as { events?: EventProfile[] };
  return Array.isArray(data?.events) ? data.events : [];
}

/**
 * Creates or updates a canonical event profile and reading order (Admin only).
 */
export async function saveEventProfile(
  slug: string,
  profile: Partial<EventProfile>
): Promise<EventProfile> {
  const response = await request(`/api/events/${encodeURIComponent(slug)}`, {
    method: 'PUT',
    body: JSON.stringify(profile),
  });
  const data = (await response.json()) as { event: EventProfile };
  return data.event;
}

/**
 * Deletes a canonical event profile (Admin only).
 */
export async function deleteEventProfile(slug: string): Promise<void> {
  await request(`/api/events/${encodeURIComponent(slug)}`, {
    method: 'DELETE',
  });
}
