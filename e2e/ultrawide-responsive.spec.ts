import { test, expect } from '@playwright/test';
import { ComicBook, StorageBox } from '../src/types';

const SYNTHETIC_BOXES: StorageBox[] = Array.from({ length: 10 }, (_, i) => ({
  id: i + 1,
  name: `Ultrawide Box ${i + 1}`,
  location: `Shelf ${Math.floor(i / 3) + 1}`,
  maxCapacity: 150,
  boxType: 'short_box',
  colorTag: '#3B82F6',
  notes: 'High-resolution layout verification box',
}));

const SYNTHETIC_COMICS: ComicBook[] = Array.from({ length: 40 }, (_, i) => ({
  id: `test-ultrawide-${i + 1}`,
  title: `Ultrawide Heroes`,
  seriesName: i < 20 ? 'Ultrawide Heroes' : 'Aspect Chronicles',
  issueNumber: String((i % 20) + 1),
  publisher: i % 2 === 0 ? 'Marvel Comics' : 'DC Comics',
  publicationYear: 2020 + (i % 5),
  genre: 'Superhero',
  writer: 'Test Writer',
  artist: 'Test Artist',
  coverImage: 'https://images.unsplash.com/photo-1607604276583-eef5d076aa5f?w=400',
  format: 'Single Issue',
  sizeThickness: 1.0,
  currentBoxId: i % 5 === 0 ? -1 : (i % 10) + 1,
  readingStatus: i % 5 === 0 ? 'Wishlist' : i % 2 === 0 ? 'Read' : 'Unread',
  copiesOwned: i % 5 === 0 ? 0 : 1,
  readCount: i % 2 === 0 ? 1 : 0,
  condition: 'Near Mint',
  estimatedValue: 10 + i * 2,
  tags: i === 0 ? ['Key'] : [],
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
}));

const VIEWPORTS = [
  { name: 'FHD 16:9 (1920x1080)', width: 1920, height: 1080, minMainWidth: 1800, minCatalogCols: 7 },
  { name: 'QHD 16:9 (2560x1440)', width: 2560, height: 1440, minMainWidth: 2400, minCatalogCols: 10 },
  { name: 'Ultrawide 21:9 (3440x1440)', width: 3440, height: 1440, minMainWidth: 3250, minCatalogCols: 13 },
  { name: '4K UHD (3840x2160)', width: 3840, height: 2160, minMainWidth: 3650, minCatalogCols: 15 },
];

test.describe('High-Resolution & Ultrawide Responsive Layout', () => {
  test.beforeEach(async ({ page }) => {
    // Isolate all network mutations so synthetic records never hit backend (GEMINI.md Rule 15b)
    await page.route('**/api/collection*', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          comics: SYNTHETIC_COMICS,
          boxes: SYNTHETIC_BOXES,
          seriesTotals: [
            { publisher: 'Marvel Comics', seriesName: 'Ultrawide Heroes', volume: '1', issueCount: 25 },
            { publisher: 'DC Comics', seriesName: 'Aspect Chronicles', volume: '1', issueCount: 20 },
          ],
          creatorTypes: [],
        }),
      });
    });

    await page.route('**/api/sync*', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          comics: [],
          boxes: [],
          deletedComics: [],
          deletedBoxes: [],
          serverTime: new Date().toISOString(),
        }),
      });
    });

    await page.route('**/api/challenges*', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ success: true, activeChallenge: null, history: [] }),
      });
    });

    await page.addInitScript(() => {
      window.localStorage.removeItem('comic_vault_ui_style_v1');
    });
  });

  for (const vp of VIEWPORTS) {
    test(`${vp.name}: expands across all 7 tabs with zero horizontal overflow`, async ({ page }) => {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.goto('/');
      await expect(page.getByRole('heading', { name: 'Comic Archive Pro' })).toBeVisible({ timeout: 15000 });
      await expect(page.locator('[data-testid="comic-card"]')).toHaveCount(32, { timeout: 10000 });

      const main = page.locator('main');
      const mainBox = await main.boundingBox();
      expect(mainBox).not.toBeNull();
      expect(mainBox!.width).toBeGreaterThanOrEqual(vp.minMainWidth);

      // Verify Catalog Grid uses more than 6 columns on wide viewports (use offsetTop/offsetLeft so
      // spring-physics entrance rotation on tab-spring-container cannot skew row detection at 4K)
      const firstRowCols = await page.evaluate(() => {
        const cards = Array.from(document.querySelectorAll('[data-testid="comic-card"]')) as HTMLElement[];
        if (cards.length === 0) return 0;
        const firstOffsetTop = cards[0].offsetTop;
        const xs = new Set<number>();
        for (const card of cards) {
          if (Math.abs(card.offsetTop - firstOffsetTop) < 8) {
            xs.add(card.offsetLeft);
          }
        }
        return xs.size;
      });
      expect(firstRowCols).toBeGreaterThanOrEqual(vp.minCatalogCols);

      // Check all 7 tabs for expansion and zero horizontal overflow
      const tabs = [
        { name: /Catalog/i },
        { name: /Wishlist Hunter/i },
        { name: /Storage Boxes/i },
        { name: /Reading Challenge/i },
        { name: /Archive Stats/i },
        { name: /Sheets Importer/i },
        { name: /Schema & Export/i },
      ];

      for (const tab of tabs) {
        await page.locator('header nav').getByRole('button', { name: tab.name }).click();
        // Wait for tab spring-physics entrance animation to settle (GEMINI.md Rule 12)
        await page.waitForTimeout(700);

        const metrics = await page.evaluate(() => ({
          scrollWidth: document.documentElement.scrollWidth,
          innerWidth: window.innerWidth,
          mainWidth: document.querySelector('main')?.getBoundingClientRect().width ?? 0,
        }));

        expect(metrics.mainWidth).toBeGreaterThanOrEqual(vp.minMainWidth);
        expect(metrics.scrollWidth).toBeLessThanOrEqual(metrics.innerWidth + 1);

        // On Storage Boxes at >= 2560px, verify > 2 boxes per row & bounded right inspector
        if (tab.name.source.includes('Storage Boxes') && vp.width >= 2560) {
          await expect(page.locator('[data-testid="box-card-1"]')).toBeVisible();
          const boxLayout = await page.evaluate(() => {
            const boxCards = Array.from(document.querySelectorAll('[data-testid^="box-card-"]'));
            const firstOffsetTop = boxCards.length ? (boxCards[0] as HTMLElement).offsetTop : 0;
            const firstRowXs = new Set(
              boxCards
                .filter((el) => Math.abs((el as HTMLElement).offsetTop - firstOffsetTop) < 8)
                .map((el) => (el as HTMLElement).offsetLeft)
            );
            const stickyPanel = document.querySelector('main .sticky');
            return {
              boxesPerRow: firstRowXs.size,
              inspectorWidth: stickyPanel ? (stickyPanel as HTMLElement).offsetWidth : 0,
            };
          });
          expect(boxLayout.boxesPerRow).toBeGreaterThanOrEqual(3);
          expect(boxLayout.inspectorWidth).toBeLessThanOrEqual(560);
        }
      }
    });
  }

  test('Style Studio Canvas Width toggle switches between Fluid, Wide (1920px), and Classic (1280px)', async ({ page }) => {
    await page.setViewportSize({ width: 2560, height: 1440 });
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'Comic Archive Pro' })).toBeVisible({ timeout: 15000 });

    const getMainWidth = async () => (await page.locator('main').boundingBox())!.width;

    // Default: Fluid
    expect(await getMainWidth()).toBeGreaterThan(2400);

    // Open Style Studio
    await page.getByRole('button', { name: 'Style Studio' }).click();
    await expect(page.getByTestId('layout-width-classic')).toBeVisible();

    // Switch to Classic (1280px)
    await page.getByTestId('layout-width-classic').click();
    await expect(page.locator('html')).toHaveAttribute('data-layout-width', 'classic');
    expect(await getMainWidth()).toBeLessThanOrEqual(1281);

    // Switch to Wide (1920px)
    await page.getByTestId('layout-width-wide').click();
    await expect(page.locator('html')).toHaveAttribute('data-layout-width', 'wide');
    const wideWidth = await getMainWidth();
    expect(wideWidth).toBeGreaterThan(1800);
    expect(wideWidth).toBeLessThanOrEqual(1921);

    // Switch back to Fluid
    await page.getByTestId('layout-width-fluid').click();
    await expect(page.locator('html')).toHaveAttribute('data-layout-width', 'fluid');
    expect(await getMainWidth()).toBeGreaterThan(2400);

    // Close modal and verify persistence across reload
    await page.getByRole('button', { name: 'Close Style Studio Modal' }).click();
    await page.reload();
    await expect(page.getByRole('heading', { name: 'Comic Archive Pro' })).toBeVisible({ timeout: 15000 });
    expect(await getMainWidth()).toBeGreaterThan(2400);
  });
});
