import { test, expect } from '@playwright/test';
import dotenv from 'dotenv';
import { Pool } from 'pg';
import { cleanupFirestoreTestWishlist } from '../scripts/cleanup-test-wishlist';

dotenv.config({ path: ['.env.local', '.env'] });

test.describe('Add Wishlist Comic and Auto-Generate Missing Series Wishlist', () => {
  const cleanupTestData = async () => {
    try {
      await cleanupFirestoreTestWishlist();
    } catch (e) {
      console.error('Failed to cleanup Firestore test data:', e);
    }

    if (process.env.DATABASE_URL) {
      const pool = new Pool({ connectionString: process.env.DATABASE_URL });
      try {
        await pool.query(
          "DELETE FROM comic_books WHERE id LIKE 'c-wishlist-%' OR title LIKE 'Wishlist Hero%' OR (series_name = 'Captain America (Vol. 1)' AND reading_status = 'Wishlist')"
        );
      } catch (e) {
        console.error('Failed to cleanup Postgres test data:', e);
      } finally {
        await pool.end();
      }
    }
  };

  test.beforeEach(async ({ page }) => {
    test.setTimeout(60_000);
    await cleanupTestData();

    // Intercept comic write & sync endpoints so E2E tests verify the full UI flow without persisting synthetic comics to Firestore/PostgreSQL
    await page.route(/.*\/api\/comics(\/.*)?$/, async (route) => {
      const method = route.request().method();
      if (method === 'PUT' || method === 'DELETE') {
        await route.fulfill({ status: 204 });
      } else if (method === 'POST') {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ success: true }),
        });
      } else {
        await route.continue();
      }
    });

    await page.route('**/api/comics/batch', async (route) => {
      if (route.request().method() === 'POST') {
        const body = route.request().postDataJSON() || {};
        const count = Array.isArray(body.comics) ? body.comics.length : 0;
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ success: true, count }),
        });
      } else {
        await route.continue();
      }
    });

    await page.route('**/api/sync', async (route) => {
      if (route.request().method() === 'POST') {
        const body = route.request().postDataJSON() || {};
        const mutations = Array.isArray(body.mutations) ? body.mutations : [];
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
      } else {
        await route.continue();
      }
    });
  });

  test.afterAll(async () => {
    await cleanupTestData();
  });

  test('Add Comic modal allows 0 copies and Box -1 for Wishlist comics', async ({ page }) => {
    await page.goto('/');

    // Wait for the app and collection to load from database
    await expect(page.getByRole('heading', { name: 'Comic Archive Pro' })).toBeVisible({ timeout: 15000 });
    await expect(page.getByRole('button', { name: /Runs:?\s*[1-9]/i })).toBeVisible({ timeout: 45000 });

    // Open Add Comic modal
    const addComicBtn = page.getByRole('button', { name: 'Add Comic' });
    await expect(addComicBtn).toBeVisible({ timeout: 15000 });
    await addComicBtn.dispatchEvent('click');

    // Verify modal opened and scope to modal
    const modal = page.locator('.fixed.inset-0').filter({ hasText: /Add New Comic to (Archive|Vault)/ });
    await expect(modal).toBeVisible();

    // Verify Manual Entry Form is active (or switch to it)
    const manualBtn = modal.getByRole('button', { name: 'Manual Entry Form' });
    await expect(manualBtn).toBeVisible();
    if (await modal.locator('label:has-text("Reading Status") + select').count() === 0) {
      await manualBtn.click({ force: true });
    }

    // Check reading status dropdown and select 'Wishlist'
    const statusSelect = modal.locator('label:has-text("Reading Status") + select');
    await statusSelect.selectOption('Wishlist');

    // Verify Copies Owned input allows 0 and displays "(0 for Wishlist)" note
    const copiesLabel = modal.locator('label:has-text("Copies Owned (Qty)")');
    await expect(copiesLabel).toContainText('(0 for Wishlist)');

    const copiesInput = modal.locator('label:has-text("Copies Owned (Qty)") + input');
    await expect(copiesInput).toHaveValue('0');

    // Verify Proposed Box Location defaults to Box -1 (Wishlist, disabled)
    const boxSelect = modal.locator('label:has-text("Proposed Box Location") + select');
    await expect(boxSelect).toHaveValue('-1');
    await expect(boxSelect).toBeDisabled();

    // Fill in required title and issue number
    const uniqueTitle = `Wishlist Hero ${Date.now()}`;
    const titleInput = modal.locator('label:has-text("Comic Title *") + input');
    await titleInput.fill(uniqueTitle);

    const issueInput = modal.locator('label:has-text("Issue # *") + input');
    await issueInput.fill('77');

    // Submit form
    const submitBtn = modal.getByRole('button', { name: /Save Comic to Wishlist/i });
    await submitBtn.dispatchEvent('click');

    // Modal should close
    await expect(modal).not.toBeVisible({ timeout: 10000 });

    // Open collapsible Filter Drawer & filter by Wishlist Scope in Catalog View
    const filterToggle = page.getByTestId('catalog-filter-drawer-toggle');
    if ((await filterToggle.getAttribute('aria-expanded')) !== 'true') {
      await filterToggle.click();
    }
    const wishlistFilterSelect = page.locator('label:has-text("Wishlist Filter") + select');
    await wishlistFilterSelect.selectOption('only');

    // Search for the newly added wishlist comic
    const searchInput = page.locator('input[placeholder*="Search title"]');
    await searchInput.fill(uniqueTitle);

    // Verify card is rendered
    const card = page.locator('.grid > div.group').first();
    await expect(card).toBeVisible({ timeout: 10000 });
    await expect(card).toContainText(uniqueTitle);
    await expect(card).toContainText('#77');

    // Verify top-right red Wishlist badge with Bookmark icon
    const topRightBadge = card.locator('.absolute.top-2.right-2');
    await expect(topRightBadge).toContainText('Wishlist');
    await expect(topRightBadge).toHaveClass(/bg-rose-900/);
    await expect(topRightBadge.locator('svg.lucide-bookmark')).toBeVisible();

    // Verify no bottom-left status pill exists
    const bottomBar = card.locator('.absolute.bottom-2.left-2.right-2');
    await expect(bottomBar.locator('text=Wishlist')).toHaveCount(0);
  });

  test('Series Run Tracker provides Add Missing to Wishlist button and generates wishlist comics', async ({ page }) => {
    await page.goto('/');

    // Wait for the app and collection to load
    await expect(page.getByRole('heading', { name: 'Comic Archive Pro' })).toBeVisible({ timeout: 15000 });
    await expect(page.getByRole('button', { name: /Runs:?\s*[1-9]/i })).toBeVisible({ timeout: 45000 });

    // Navigate to Catalog
    const catalogTab = page.getByRole('button', { name: /Catalog/i }).first();
    await catalogTab.click();

    // Open collapsible Filter Drawer & select Captain America (Vol. 1) in the Series Run dropdown
    const filterToggle = page.getByTestId('catalog-filter-drawer-toggle');
    if ((await filterToggle.getAttribute('aria-expanded')) !== 'true') {
      await filterToggle.click();
    }
    const seriesSelect = page.locator('label:has-text("Series Run") + select');
    await expect(seriesSelect).toBeVisible();

    const capOption = seriesSelect.locator('option').filter({ hasText: 'Captain America (Vol. 1)' }).first();
    await expect(capOption).toBeAttached({ timeout: 15000 });
    const capValue = await capOption.getAttribute('value');
    if (capValue) {
      await seriesSelect.selectOption(capValue);
    }

    // Verify Series Run Tracker banner is rendered
    const trackerBanner = page.locator('text=Series Run Tracker');
    await expect(trackerBanner).toBeVisible({ timeout: 10000 });

    // Verify "Add Missing to Wishlist" button is visible
    const addMissingBtn = page.getByRole('button', { name: /Add Missing to Wishlist/i });
    await expect(addMissingBtn).toBeVisible();

    // Click "Add Missing to Wishlist" to open GenerateSeriesWishlistModal
    await addMissingBtn.click();

    // Verify Generate Series Wishlist modal opened
    const modalHeader = page.getByRole('heading', { name: 'Generate Series Wishlist' });
    await expect(modalHeader).toBeVisible();

    // Verify projected dates checkbox is present and checked
    const projectDatesCheckbox = page.locator('input[type="checkbox"]');
    await expect(projectDatesCheckbox).toBeChecked();

    // Verify projected dates preview exists
    await expect(page.locator('text=Projected Dates Preview:')).toBeVisible();

    // Verify generate button shows count
    const generateBtn = page.getByRole('button', { name: /Generate \d+ Wishlist Comics/i });
    await expect(generateBtn).toBeVisible();

    // Click generate button
    await generateBtn.click();

    // Verify success banner appears
    await expect(page.locator('text=Successfully generated')).toBeVisible({ timeout: 10000 });

    // Verify modal closes automatically
    await expect(modalHeader).not.toBeVisible({ timeout: 5000 });
  });

  test('Add Comic modal has quick action button to open Auto-Generate Series Wishlist modal', async ({ page }) => {
    await page.goto('/');

    await expect(page.getByRole('heading', { name: 'Comic Archive Pro' })).toBeVisible({ timeout: 15000 });
    await expect(page.getByRole('button', { name: /Runs:?\s*[1-9]/i })).toBeVisible({ timeout: 45000 });

    // Open Add Comic modal
    const addComicBtn = page.getByRole('button', { name: 'Add Comic' });
    await expect(addComicBtn).toBeVisible({ timeout: 15000 });
    await addComicBtn.dispatchEvent('click');

    // Verify "Auto-Generate Wishlist" button is in the mode switcher
    const autoGenBtn = page.getByRole('button', { name: /Auto-Generate.*Wishlist/i });
    await expect(autoGenBtn).toBeVisible();

    // Click Auto-Generate Wishlist button
    await autoGenBtn.dispatchEvent('click');

    // Verify GenerateSeriesWishlistModal opened
    await expect(page.getByRole('heading', { name: 'Generate Series Wishlist' })).toBeVisible();

    // Cancel modal
    const genModal = page.locator('.fixed.inset-0').filter({ hasText: 'Generate Series Wishlist' });
    const cancelBtn = genModal.getByRole('button', { name: 'Cancel' }).or(genModal.locator('button:has-text("Cancel")')).first();
    await cancelBtn.scrollIntoViewIfNeeded().catch(() => {});
    await cancelBtn.dispatchEvent('click');
    await expect(page.getByRole('heading', { name: 'Generate Series Wishlist' })).not.toBeVisible();
  });
});
