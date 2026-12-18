import { test, expect } from '@playwright/test';

test.describe('Variable Storage Box Sizes & Types', () => {
  test('supports creating Long Boxes, editing custom capacities up to 2000, wishlist projection presets, and 3D viewing', async ({ page }) => {
    const initialBoxes = [
      {
        id: 9901,
        name: 'Box 9901 - Starter Short Box',
        location: 'Shelf A',
        maxCapacity: 150,
        boxType: 'short_box',
        colorTag: '#3B82F6',
      },
    ];

    // 100 owned units in Box 9901 + 260 wishlist units = 360 total units
    // Comfortable headroom in Box 9901 (150 * 0.82 = 123) leaves 23u headroom -> 237u unaccommodated wishlist
    // With Short Box (123u comfortable): ceil(237 / 123) = 2 boxes
    // With Long Box (246u comfortable): ceil(237 / 246) = 1 box
    const mockComics = [
      ...Array.from({ length: 10 }, (_, idx) => ({
        id: `test-owned-${idx + 1}`,
        title: 'Amazing Spider-Man',
        issueNumber: String(idx + 1),
        publisher: 'Marvel Comics',
        publicationYear: 1990,
        genre: 'Superhero',
        writer: 'Writer',
        artist: 'Artist',
        coverImage: 'NoImage.webp',
        format: 'Omnibus',
        sizeThickness: 10.0,
        currentBoxId: 9901,
        readingStatus: 'Unread',
        copiesOwned: 1,
        condition: 'Near Mint',
        tags: [],
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
      })),
      ...Array.from({ length: 26 }, (_, idx) => ({
        id: `test-wish-${idx + 1}`,
        title: 'Uncanny X-Men',
        issueNumber: String(idx + 100),
        publisher: 'Marvel Comics',
        publicationYear: 1985,
        genre: 'Superhero',
        writer: 'Chris Claremont',
        artist: 'John Romita Jr.',
        coverImage: 'NoImage.webp',
        format: 'Omnibus',
        sizeThickness: 10.0,
        currentBoxId: -1,
        readingStatus: 'Wishlist',
        copiesOwned: 0,
        condition: 'Near Mint',
        tags: [],
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
      })),
    ];

    const savedBoxes: any[] = [];
    const syncedBoxMutations: any[] = [];

    // Catch-all API guard so no unmocked mutation ever reaches Firestore or PostgreSQL
    await page.route(/.*\/api\/.*/, async (route) => {
      await route.fulfill({ status: 204, body: '' });
    });

    await page.route('**/api/collection*', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          comics: mockComics,
          boxes: initialBoxes,
          seriesTotals: [],
          creatorTypes: [],
          serverTimestamp: new Date().toISOString(),
        }),
      });
    });

    await page.route(/.*\/api\/boxes.*/, async (route) => {
      if (route.request().url().endsWith('/comics')) {
        await route.fallback();
        return;
      }
      if (route.request().method() === 'PUT') {
        try {
          savedBoxes.push(route.request().postDataJSON());
        } catch {
          // ignore
        }
      }
      await route.fulfill({ status: 204, body: '' });
    });

    await page.route('**/api/boxes/*/comics', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          box: { id: 9902, name: 'Box 9902 - New Long Box' },
          comics: [],
          count: 0,
        }),
      });
    });

    await page.route('**/api/sync', async (route) => {
      const body = route.request().postDataJSON() || {};
      const mutations = Array.isArray(body.mutations) ? body.mutations : [];
      for (const m of mutations) {
        if (m?.entityType === 'box') {
          syncedBoxMutations.push(m);
        }
      }
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          serverTimestamp: new Date().toISOString(),
          isFullSync: false,
          pushedCount: mutations.length,
          comics: [],
          boxes: [],
          seriesTotals: [],
          creatorTypes: [],
          deletedComicIds: [],
          deletedBoxIds: [],
        }),
      });
    });

    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'Comic Archive Pro' })).toBeVisible();

    // Navigate to Storage Boxes
    await page.getByRole('button', { name: /Storage Boxes/i }).click();
    await expect(page.getByRole('heading', { name: /Storage Box Manager/i })).toBeVisible();

    // Verify Wishlist Projection switches between Short Box (+2) and Long Box (+1)
    await expect(page.getByRole('button', { name: /Add 2 Required Short Boxes/i })).toBeVisible();
    await page.getByLabel('Expansion container preset').selectOption('long_box');
    await expect(page.getByRole('button', { name: /Add 1 Required Long Box/i })).toBeVisible();

    // 1. Add a Long Box (300 units) via preset
    await page.getByRole('button', { name: /Add Storage Box/i }).click();
    await expect(page.getByRole('heading', { name: 'Add New Storage Box' })).toBeVisible();

    await page.getByRole('button', { name: /Long Box.*300 units/i }).click();
    const capacityInput = page.locator('#box-capacity-input');
    await expect(capacityInput).toHaveValue('300');
    await page.getByRole('button', { name: 'Create Box' }).click();

    const longBoxCard = page.getByTestId('box-card-9902');
    await expect(longBoxCard).toBeVisible();
    await expect(longBoxCard).toContainText('300u');
    await expect(longBoxCard).toContainText('Long Box');

    // 2. Edit Box #9902 to Custom 600 units and confirm no 150-unit clamping occurs
    await longBoxCard.getByTitle('Edit Box Settings').click();
    await expect(page.getByRole('heading', { name: 'Edit Box #9902' })).toBeVisible();
    await page.getByRole('button', { name: /Custom Container/i }).click();
    await capacityInput.fill('600');
    await page.getByRole('button', { name: 'Save Changes' }).click();

    await expect(longBoxCard).toContainText('600u');
    await expect(longBoxCard).toContainText('Custom');
    await expect
      .poll(() => savedBoxes.some((b) => b?.id === 9902 && b?.maxCapacity === 600 && b?.boxType === 'custom'))
      .toBe(true);
    await expect
      .poll(() =>
        syncedBoxMutations.some(
          (m) => m?.payload?.id === 9902 && m?.payload?.maxCapacity === 600 && m?.payload?.boxType === 'custom'
        )
      )
      .toBe(true);

    // 3. Open 3D Visualizer on Box #9902 (600u container) without error
    await longBoxCard.getByTitle('View in 3D').click();
    await expect(page.getByRole('heading', { name: '3D Box Visualizer' })).toBeVisible();
    await page.waitForTimeout(400);
    await page.getByRole('button', { name: 'Close 3D Visualizer' }).click();
  });
});
