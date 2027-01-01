# Comic Vault Box Manager — Development Guidelines

## Collaboration & Co-Developer Mindset
0. **Act as a Thoughtful Co-Developer (Pushback & Design Review)**:
   - Treat the user as a collaborator, not just a ticket issuer. Before implementing a requested change, actively evaluate whether it makes strong architectural, UX/usability, performance, and maintainability sense for the app.
   - Give direct, constructive pushback whenever a suggestion has trade-offs, edge cases, usability pitfalls, unnecessary complexity, or conflicts with existing patterns/invariants.
   - Proactively propose and discuss better alternatives (with clear reasoning and trade-offs) whenever you see a cleaner, simpler, or more user-friendly way to solve the underlying goal—and align with the user before proceeding on contested or high-impact changes.

## UI Performance & Large Collection Rendering
1. **Bounded Progressive Rendering (Infinite Scroll / Batching)**:
   - Views displaying the comic collection (`CollectionCatalog`, `BoxManager`, etc.) must never render the entire collection into the DOM all at once.
   - Use progressive batch rendering (e.g., initial chunks of 48 items in Grid view to align with multi-column layouts, or 50 items in Table view) with `IntersectionObserver` sentinel loading.
   - When filter parameters, search queries, sort orders, or view modes change, reset visible batch counts synchronously during render (`layoutResetKey`) to prevent DOM over-mounting and visual layout thrashing.
   - Always include lazy loading (`loading="lazy"`) on cover images and thumbnails.

2. **Search Bar & High-Frequency Input Invariants**:
   - Any global or live search input must decouple its immediate input value into local component state to guarantee zero keystroke latency (60fps typing).
   - Downstream collection filtering must be debounced by 250–300ms and wrapped in React non-blocking transitions (`React.startTransition` or `useDeferredValue`).
   - Clear (X) buttons, `Escape`, and `Enter` key presses must execute immediately with zero debounce delay.
   - Search inputs with embedded clear buttons must include sufficient right padding (e.g., `pr-16`) to prevent text from clipping behind the clear button.

2b. **Navbar Top-Bar Icon Density & Brand Protection**:
   - Quick action buttons in the top navigation bar (`Market Values`, `Drive Covers`, `Cover Scanner`, `Add Comic`, `Style Studio`, `Dark/Light Mode`, `Manage Data`, `Server Settings`) must remain icon-only across all screen widths (`p-2 rounded-lg` with `w-4 h-4` icons). Do not add responsive text labels at `lg:` or `xl:` breakpoints that consume horizontal space.
   - All icon buttons must retain explicit `title` tooltips, `aria-label`, and `<span className="sr-only">` text to maintain full screen-reader accessibility and Playwright `getByRole('button', { name: ... })` locator compatibility.
   - App branding (`Comic Archive Pro`) and subtitles must include `shrink-0` and `whitespace-nowrap` to prevent truncation.

3. **Defensive Metadata Access**:
   - Comic records may contain sparse or null fields. Never invoke string methods (e.g., `.toLowerCase()`, `.trim()`) or array methods on comic fields without null/undefined guards or default fallbacks (e.g., `(c.title || '').toLowerCase()`, `c.tags?.some(...)`).
   - Never invoke `.toFixed()` on numeric comic fields (`estimatedValue`, `previousEstimatedValue`, `purchasePrice`, `rating`) using only `!== undefined` checks, because `JSON.stringify(NaN)` serializes `NaN` as `null`. Always guard numeric formatting with `val != null && !Number.isNaN(Number(val))`.
   - On the server, never chain `??` and `!==` without explicit parentheses when coercing optional numbers; use `parseOptionalNumber(val)` so missing or non-finite values return `undefined` instead of `NaN` or `null`.

4. **Single-Pass Collection Aggregations**:
   - When computing multiple collection statistics or counts in top-level state (e.g., `App.tsx`), combine them into a single-pass `useMemo` loop rather than chaining multiple full `.filter()` / `.reduce()` passes over large arrays.

## Webcam & Hardware Media Capture Invariants
5. **Explicit Camera Selection & Device Binding**:
   - In desktop/web views capturing camera feeds, never invoke `navigator.mediaDevices.getUserMedia` solely with generic constraints (`{ video: true }` or `{ video: { facingMode: 'environment' } }`) without providing an explicit device selector.
   - Virtual camera drivers (e.g., Iriun Webcam, DroidCam, OBS Virtual Camera) and multi-camera systems require explicit device targeting (`video: { deviceId: { exact: selectedId } }`) to prevent the operating system or browser from substituting the system default.
   - Persist user camera preferences using dual identifiers (both `deviceId` and device `label`) in `localStorage` so selections persist across browser sessions even if internal device IDs rotate upon reboot.
   - Attach a `devicechange` listener to `navigator.mediaDevices` to auto-detect and switch to hot-plugged cameras when external or virtual camera apps connect while the interface is already open.
   - Gracefully trap `NotReadableError` to warn the user when another application (such as the native Windows Camera app) holds an exclusive hardware lock on the device.

## Cover Processing & Imaging Invariants
6. **Low-Cost Client-Side Imaging & OCR**:
   - Prefer executing cover scanning, OCR, and image enhancement on the client (e.g., via `tesseract.js` and HTML5 Canvas perspective homography warping/deskewing) to keep cloud and AI usage low. Avoid introducing unnecessary per-request third-party cloud AI vision dependencies unless explicitly justified.
   - Imaging and perspective-cropping workflows must be accessible from both the new comic addition modal and existing comic details (`ComicDetailModal`), supporting both Front Cover (`coverImage`) and Full Wraparound Art (`coverImageFull`) targets.
   - Local `.webp` and Google Drive filename matchers (`src/utils/imageUtils.ts`, `server/services/webpMasterUploadPipeline.ts`) must account for Windows-illegal filename characters (`:`, `?`, `/`, `\`, `*`, `"`, `<`, `>`, `|`) that are stripped or replaced with spaces/hyphens on disk, as well as Omnibus titles containing `Vol. N` where the database record defaults to `volume: 1`.

## Shell & Environment Invariants
7. **Windows PowerShell Command Chaining**:
   - When executing commands in Windows PowerShell environments, do not use `&&` as a command separator (which causes parse errors in PowerShell 5.1). Use `;` or separate command invocations instead.

## Android / Capacitor Synchronization Invariants
8. **Automated & Manual Mobile Asset Synchronization**:
   - The Android application serves web assets packaged in `android/app/src/main/assets/public/`.
   - Native builds in Android Studio or Gradle automatically invoke the `syncWebAssets` Gradle task (defined in `android/app/build.gradle`), which detects changes to `src/`, `package.json`, or web configuration files and runs `npm run android:build` before packaging the APK.
   - When deploying or testing on an Android device via Android Studio or CLI, ensure `npm run android:build` (which executes `vite build && npx cap sync android`) has completed so the latest web bundle and Capacitor plugins are synced.
   - Never push or run native builds assuming the web code updates automatically; verify that `android/app/src/main/assets/public/` contains the latest timestamped bundles.
   - **Android Fullscreen Safe-Area Clearance (`src/main.tsx`, `src/index.css`)**: `src/main.tsx` stamps `html.native-android` on Capacitor Android so `.safe-header-pad` enforces `max(env(safe-area-inset-top, 0px), var(--safe-top-fallback))` plus left/right cutout insets. Fullscreen modal headers (`Box3DVisualizerModal`, `FullArtShowcaseModal`) must use `.safe-header-pad` rather than combining `safe-top` with `p-0`, preventing top-right close buttons from sitting behind Android status indicators or landscape cutouts.
   - **Android 3D WebGL Texture Loading (`src/utils/three-textures.ts`)**: Because `CapacitorHttp` patches `window.fetch()` on Android (mangling binary `res.blob()` responses) and Android WebView caches non-CORS `<img>` entries from catalog/box views, load Three.js cover textures first via native `HTMLImageElement` (`crossOrigin="anonymous"`) with a `?cors=1` cache-key, falling back to `/api/proxy-image` via `HTMLImageElement`, bounded by `MAX_CONCURRENT_TEXTURE_LOADS`.

## Offline-First Persistence & Bidirectional Wi-Fi Sync Invariants
9. **IndexedDB Local Storage & Sync Outbox (`localDbService.ts` & `syncService.ts`)**:
   - Never persist large comic collections solely into `localStorage`, which hits a ~5 MB WebView quota limit and silently drops persistence.
   - All client-side collection reads and mutations (`ComicBook`, `StorageBox`, `SeriesIssueTotal`) must persist through `src/services/localDbService.ts` (`ComicVaultLocalDB` in IndexedDB) and enqueue mutations into the `sync_outbox` object store before triggering `performBidirectionalSync()` (`src/services/syncService.ts`).
   - Every client-side mutation must stamp a fresh ISO 8601 `updatedAt: new Date().toISOString()` on modified records. When transitioning a comic's status (especially from `'Wishlist'` to owned), always pass the prior `baseStatus` into `saveLocalComicAndEnqueue` / `saveLocalComicsBatchAndEnqueue` so `POST /api/sync` preserves offline wishlist purchases even if PC metadata changed while separated.
   - When hydrating from backend `loadCollection()`, write directly to IndexedDB via `putLocalComicsDirect(clean)` and update `lastSyncAt = now` to avoid enqueuing the entire collection into `sync_outbox` or triggering redundant full delta syncs. `putLocalComicsDirect(clean)` must also prune stale local IndexedDB records no longer present in the authoritative server response (unless they have a pending `UPSERT` in `sync_outbox`), and `loadLocalSnapshot()` must only run `syncFromLocalStorage()` once per unmigrated DB (`migratedFromLocalStorage`) without overwriting an existing `lastSyncAt`.
   - In React top-level state (`App.tsx`), keep collection hydration callbacks stable with empty dependency arrays (`[]`) and ref pointers (`comicsRef`, `boxesRef`) to prevent infinite hydration loops and visual skeleton thrashing. Always call standard REST endpoints (`replaceComics`, `saveComic`, etc.) in tandem with local outbox enqueueing so existing REST API test intercepts remain fully functional.

10. **Cloud Firestore & PostgreSQL Sync Tombstones (`server/routes/collection.ts` & `server/db.ts`)**:
   - Any server-side deletion of comics or storage boxes in Cloud Firestore (`users/{uid}/deleted_records`) or PostgreSQL (`deleted_records`) must record deletion tombstones, and any upsert must clear matching tombstones so delta syncs (`POST /api/sync`) propagate deletions to mobile and desktop clients.
   - In `node-postgres` (`pg`), never run `Promise.all([client.query(...), client.query(...)])` concurrently on the same checked-out `PoolClient` instance inside a transaction (which triggers `pg` deprecation warnings and serializes over one socket anyway). Execute queries sequentially with `await client.query(...)` on a checked-out `PoolClient`, or use `pool.query(...)` only for non-transactional parallel reads.
   - Defensively ensure numeric fields with database `NOT NULL` constraints (such as `copies_owned`) are always guarded in `comicValues()` with appropriate fallbacks (`Math.max(1, Number(value) || 1)` for owned comics, `0` for wishlist items).

## Market Valuation & Scraper Comp Invariants (`server/services/valuationEngine.ts`)
11. **Multi-Source Scraping & Grade-Tier Resolution**:
   - Price regexes targeting external price guide tables (e.g., PriceCharting) must account for nested HTML elements (such as `<span class="js-price">...</span>`) rather than assuming immediate text nodes.
   - Scraper candidate ranking must defensively filter common comic filler stop-words (`comic`, `comics`, `title`, `series`, `book`, `issue`, `vol`, `volume`) and enforce a minimum keyword match threshold so unrelated popular `#1` recommendations are never falsely selected.
   - When a search result candidate is selected, follow its product URL to extract exact grade-tier breakdown tables (`gradeTable`) and authoritative Near Mint values (`box_only_price` / 9.2 NM-).
   - Low-confidence fallback estimates (`confidence === 'low'`) must NEVER be stored in long-lived memory caches (`quoteCache`). When refreshing or updating an individual comic, always allow bypassing cache (`bypassCache: true`).
   - **Official eBay Browse API & PriceCharting Cooldown**: Use Production eBay OAuth Client Credentials (`EBAY_CLIENT_ID` / `EBAY_CLIENT_SECRET`, never Sandbox which has no real listings) via `buy/browse/v1/item_summary/search` (`FIXED_PRICE`, `USD`, category `259104`) with in-memory token caching. When PriceCharting returns `403`/`429`/`503` or a Cloudflare challenge, cool it down for 10 minutes so batch runs route straight to the eBay Browse API.

## E2E Testing, Debounce Transitions & Spring Animation Invariants
12. **Playwright Interactions with Debounced Inputs & Spring Physics**:
   - When Playwright tests type into search bars or filters with debounced state transitions (250–300ms), they must submit `await searchInput.press('Enter')` or wait for transition counters (e.g. `Showing X of Y`) before taking element counts to prevent race conditions during list re-rendering.
   - Bounding-box or geometry assertions on modals with spring-physics entrance animations (`comic-modal-spring-full` which peaks at `scale(1.038)`) must allow the entrance keyframe to complete settling before measuring bounding box dimensions.

## Storage Box Partitioning & Wishlist Architecture
13. **Storage Box Hierarchy & Wishlist Box Partitioning (`Box 0` vs `Box -1`)**:
   - `Box 0` is strictly reserved for *owned* unallocated / staging comics (e.g., newly acquired comics or issues temporarily removed from a box). Never assign wishlisted comics to Box 0.
   - Wishlisted comics must always be assigned to Box ID `-1` behind the scenes across all creation, editing, and import pathways (`AddAndScanModal`, `ComicDetailModal`, `GenerateSeriesWishlistModal`, `GoogleSheetsImporter`, `seriesDateProjection`).
   - Enforce symmetric normalization across client state (`normalizeLocalComic` in `localDbService.ts` / `App.tsx`), modal editors (`ComicDetailModal`), server write/batch/sync routes (`normalizeServerComicPayload` & `POST /api/sync` in `server/routes/collection.ts`), and CSV/DB migration scripts:
     - `readingStatus === 'Wishlist'` → `currentBoxId: -1`, `copiesOwned: 0`.
     - `readingStatus !== 'Wishlist'` (Owned: `'Unread' | 'Reading' | 'Read'`) → `currentBoxId >= 0` (defaulting `< 0` or invalid boxes to `0`), `copiesOwned: Math.max(1, Number(copiesOwned) || 1)`.
   - In `ComicDetailModal`, render a disabled `<option value={-1}>` when `readingStatus === 'Wishlist'` so Wishlist items never masquerade as `Box #0`, and automatically synchronize transitions between `Reading Status` and `Stored Box Location` (selecting Box `>= 0` on a Wishlist comic transitions `readingStatus` to `'Unread'` and `copiesOwned` to `1`; selecting `'Wishlist'` transitions `boxId` to `-1` and `copiesOwned` to `0`).
   - PostgreSQL requires an initialized container record `id = -1` in `storage_boxes` (`Box -1: Wishlist`) to satisfy foreign key constraints (`REFERENCES storage_boxes(id)`).
   - In physical storage box dropdowns, Box 0 must be formatted consistently with physical boxes using `#` and `:` (`Box #0: Unallocated / Staging Queue` matching `Box #1: ...`), while Box `-1` must be excluded from physical storage box selectors.

## Catalog Filtering & Reading Status Invariants
14. **Catalog View Reading Status & Dedicated Wishlist Scope Filter**:
   - "Wishlist" is NOT a reading status. The `Reading Status` filter dropdown must strictly filter actual reading states (`Read`, `Reading`, `Unread`, `All Statuses`) and must never include a `Wishlist` option.
   - Catalog View searches and default browsing must always exclude Wishlisted comics (`Exclude Wishlist` by default).
   - Wishlist inclusion must be controlled via the dedicated 3-state filter (`Exclude Wishlist`, `Include Wishlist`, `Wishlist Only`) persisted in `CatalogFilters`.

## E2E Testing & Playwright Server Invariants
15. **Playwright Production Bundle Freshness & Server Port Lifecycle**:
   - `playwright.config.ts` launches or connects to `node dist-server/server.cjs` serving pre-built assets in `dist/` with `reuseExistingServer: true`.
   - When modifying frontend components or server routes before running Playwright tests, always execute `npm run build` and ensure any stale running process on port 3000 is terminated so tests evaluate the latest code rather than stale cached bundles.

15b. **E2E Mutation Isolation, Dual-Write Sync Interception & Server Test Guards**:
   - Because `App.tsx` dual-writes every collection mutation to both REST endpoints (`/api/comics*`, `/api/comics/batch`) and `POST /api/sync` (via IndexedDB `sync_outbox`), any Playwright E2E test that creates, edits, moves, or purchases comics must intercept `**/api/sync` alongside `/api/comics*` (and `**/api/boxes/*/comics` when opening the 3D visualizer) so synthetic test data never persists to Cloud Firestore, `master_comics`, or PostgreSQL.
   - Keep client-side `isSampleComicId()` (`src/data/initialData.ts`) scoped to legacy sample/corrupt IDs so mocked browser fixtures (`test-*`, `stamp-test-*`, `Wishlist Hero*`) continue rendering inside Playwright tests. Enforce `isE2ETestComicRecord()` on the server (`server/routes/collection.ts`) across read, write, batch, and sync endpoints as a defense-in-depth guard.
   - E2E cleanup scripts (`scripts/cleanup-test-wishlist.ts`) must only delete synthetic test records matching `isE2ETestComicRecord()` and must **never** hardcode state resets on real user collection comic IDs (`imported-*`); E2E tests must mock mutations instead of mutating and "restoring" live user comics.
   - In `Box3DVisualizer` Playwright assertions, target the Full Art showcase opener using `/View Full (Wraparound Cover Art|Art Spread)/i` rather than `'Full Art'`, which collides with the `ComicDetailPanel` preview toggle.

## Multi-Tenant Cloud Firestore & Two-Tier Cover Storage Architecture
16. **Two-Tier Cover Image Resolution & Firebase Storage Invariants**:
   - **Shared Master Catalog (`master_comics`)**: Stores only compressed `.webp` covers in Firebase Cloud Storage (`gen-lang-client-0874195230.firebasestorage.app` under `covers/master/{comicId}.webp` at `400px` q75 and `covers/master-full/{comicId}.webp` at `900px` q78) with 1-year immutable cache headers. Raw multi-gigabyte image files and personal Google Drive URLs must never be written to `master_comics`.
   - **Personal High-Quality Overrides (`users/{uid}/comics`)**: High-resolution personal covers (such as the Admin's Google Drive URLs or VIP uploads in `covers/users/{uid}/`) must be stored in `coverImageOverride` and `coverImageFullOverride`.
   - **Effective Cover Resolution**: Both server (`docToComic`) and client components must resolve effective display covers via `coverImage = coverImageOverride || masterCoverImage` while also exposing `masterCoverImage` and `coverImageOverride` so users can inspect cover provenance and revert to the Master `.webp` cover in one click.
   - **Zero-Read Catalog Snapshot**: Bulk catalog browsing and initial hydration read from `catalog/master_catalog_snapshot.json` in Firebase Cloud Storage and delta-sync via `updatedAt > lastSyncAt` to preserve Firestore daily read quotas.
   - **Low-Cost Firebase & Free-Tier Stewardship**: Design features to stay comfortably within Cloud Firestore and Firebase Cloud Storage free-tier bounds so normal usage avoids recurring monthly storage fees, while treating occasional modest overages as acceptable rather than blocking core functionality. Prefer local disk, IndexedDB, or personal Google Drive for large binary files (e.g., multi-page `.cbz` e-comics) so Firebase Storage remains lean.

17. **Cloud Auth Hydration, Firebase Storage Rules & Canonical Asset Invariants**:
   - **Post-Auth Re-Hydration (`App.tsx`)**: In Cloud Functions (`K_SERVICE` / `FUNCTION_TARGET`), `optionalAuth` returns `401` until a Firebase Auth ID token is attached. Any client-side initial hydration fetch targeting an `optionalAuth`-protected `/api/*` endpoint (e.g., `loadCollection()`, `fetchPublishers()`) MUST be re-triggered in the `firebaseUser?.uid` restoration `useEffect`, not only on initial mount.
   - **Firebase Storage Rules Parity (`storage.rules`)**: Whenever adding a new Firebase Cloud Storage prefix served directly to browser `<img>` tags via `?alt=media` (e.g., `publishers/logos/{fileName}`), always add the matching `allow read: if true;` and validated `allow write` rule to `storage.rules` and deploy `storage,firestore:rules` alongside the feature.
   - **Publisher Logo Normalization & Dark-Mode Plaques**: Process uploaded/seeded publisher logos via `server/services/publisherLogoProcessor.ts` (`sharp.trim()` wrapped in try/catch, `fit: 'inside'`, `withoutEnlargement: true`, alpha-preserving `.webp`), render them inside a light neutral plaque (`bg-white/95`) for dark-mode legibility across mixed transparent/opaque sources, and fall back to `/publisher-logos/{slug}.webp` before text initials.

18. **Modal Inputs, Safe Backdrop Dismissal, 3D Event Dividers & Express Public Routes**:
   - **Numeric Inputs (`src/utils/numericInput.ts`)**: Never bind `<input type="number">` directly to `number` state with `Number(e.target.value)` (clearing snaps `""` → `0`, leaving leading zeros like `"02"` stuck in Chromium/React). Store numeric drafts as `string`, sanitize via `readSanitizedNumericInput(e)`, and normalize on `onBlur`/submit.
   - **Drag-Safe Backdrop Close (`src/hooks/useBackdropClose.ts`)**: Modals with click-outside dismissal must use `useBackdropClose(onClose)` (requiring both `mousedown` and `click` on `e.currentTarget`) so drag-selecting text inside a field and releasing outside the modal never dismisses it.
   - **3D Box Event Dividers (`src/utils/three-geometry.ts`)**: Resolve 3D box dividers via `getBoxDividerInfo(comic)` so consecutive issues in the same crossover `event` share one purple Event divider instead of creating per-title dividers inside the event.
   - **Express Public Router Order (`server/createApp.ts`)**: Always mount unauthenticated public routers (`ebayWebhookRouter`, `aiAndProxyRouter` for `/api/proxy-image`) **before** routers that attach router-level `optionalAuth` (`collectionRouter`, `challengesRouter`, `storageUploadRouter`, `valuationRouter`), otherwise `optionalAuth` intercepts them with `401` on Cloud Functions.




