import { test, expect } from '@playwright/test';

const MOCK_PUBLISHERS = [
  {
    slug: 'marvel-comics',
    name: 'Marvel Comics',
    aliases: ['Marvel'],
    logoUrl: '/publisher-logos/marvel-comics.webp',
    accentColor: '#ED1D24',
    blurb:
      'Originally founded as Timely Comics in 1939, Marvel sparked a storytelling revolution in the 1960s. Known as the House of Ideas, its interconnected universe spans decades of iconic creators.',
    foundedYear: 1939,
    headquarters: 'New York, NY',
  },
  {
    slug: 'dc-comics',
    name: 'DC Comics',
    aliases: ['DC'],
    logoUrl: '/publisher-logos/dc-comics.webp',
    accentColor: '#0476F2',
    blurb:
      'Tracing its roots to 1934, DC Comics pioneered the modern superhero genre with icons like Superman, Batman, and Wonder Woman.',
    foundedYear: 1934,
    headquarters: 'Burbank, CA',
  },
];

const MOCK_BOXES = [
  { id: 0, name: 'Box #0: Unallocated / Staging Queue', location: 'Desk', maxCapacity: 100, colorTag: '#64748b' },
  { id: 1, name: 'Box #1: Marvel Classics', location: 'Shelf A', maxCapacity: 150, colorTag: '#ED1D24' },
];

const MOCK_COMICS = [
  {
    id: 'test-pub-1',
    title: 'Uncanny X-Men',
    seriesName: 'Uncanny X-Men',
    issueNumber: '141',
    fullTitle: 'Uncanny X-Men #141',
    publisher: 'Marvel',
    publicationYear: 1981,
    genre: 'Superhero',
    writer: 'Chris Claremont',
    artist: 'John Byrne',
    coverImage: 'NoImage.webp',
    format: 'Single Issue',
    sizeThickness: 1,
    currentBoxId: 1,
    copiesOwned: 1,
    readingStatus: 'Read',
    readCount: 1,
    condition: 'Near Mint',
    estimatedValue: 185,
    tags: [],
    createdAt: '2025-01-01T00:00:00.000Z',
    updatedAt: '2025-01-01T00:00:00.000Z',
  },
  {
    id: 'test-pub-2',
    title: 'Uncanny X-Men',
    seriesName: 'Uncanny X-Men',
    issueNumber: '142',
    fullTitle: 'Uncanny X-Men #142',
    publisher: 'Marvel Comics',
    publicationYear: 1981,
    genre: 'Superhero',
    writer: 'Chris Claremont',
    artist: 'John Byrne',
    coverImage: 'NoImage.webp',
    format: 'Single Issue',
    sizeThickness: 1,
    currentBoxId: 1,
    copiesOwned: 1,
    readingStatus: 'Unread',
    readCount: 0,
    condition: 'Very Fine',
    estimatedValue: 95,
    tags: [],
    createdAt: '2025-01-02T00:00:00.000Z',
    updatedAt: '2025-01-02T00:00:00.000Z',
  },
  {
    id: 'test-pub-3',
    title: 'Batman',
    seriesName: 'Batman',
    issueNumber: '404',
    fullTitle: 'Batman #404',
    publisher: 'DC Comics',
    publicationYear: 1987,
    genre: 'Superhero',
    writer: 'Frank Miller',
    artist: 'David Mazzucchelli',
    coverImage: 'NoImage.webp',
    format: 'Single Issue',
    sizeThickness: 1,
    currentBoxId: 0,
    copiesOwned: 1,
    readingStatus: 'Read',
    readCount: 1,
    condition: 'Near Mint',
    estimatedValue: 110,
    tags: [],
    createdAt: '2025-01-03T00:00:00.000Z',
    updatedAt: '2025-01-03T00:00:00.000Z',
  },
];

const MOCK_SERIES_TOTALS = [
  { publisher: 'Marvel Comics', seriesName: 'Uncanny X-Men', volume: '', issueCount: 4, status: 'Completed' },
];

test.describe('Publisher Showcase & Archive Stats', () => {
  test.beforeEach(async ({ page }) => {
    // Isolate all API traffic per GEMINI.md Rule 15b
    await page.route('**/api/collection', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          comics: MOCK_COMICS,
          boxes: MOCK_BOXES,
          seriesTotals: MOCK_SERIES_TOTALS,
          creatorTypes: [],
        }),
      });
    });
    await page.route('**/api/publishers', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ publishers: MOCK_PUBLISHERS }),
      });
    });
    await page.route('**/api/sync', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          serverTimestamp: new Date().toISOString(),
          isFullSync: false,
          pushedCount: 0,
          comics: [],
          boxes: [],
          seriesTotals: [],
          creatorTypes: [],
          deletedComicIds: [],
          deletedBoxIds: [],
        }),
      });
    });
    await page.route('**/api/boxes/*/comics', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ box: { id: 1, name: 'Box #1' }, comics: [], count: 0 }),
      });
    });
  });

  test('Catalog publisher banner displays logo/blurb and jumps to Archive Stats Publisher Showcase', async ({ page }) => {
    await page.goto('/');

    // Verify top nav tab renamed to Archive Stats
    const archiveStatsTab = page.locator('header nav').getByRole('button', { name: /Archive Stats/i });
    await expect(archiveStatsTab).toBeVisible();

    // Open Catalog filter drawer and select Marvel Comics
    const filterToggle = page.getByTestId('catalog-filter-drawer-toggle');
    await filterToggle.click();

    const publisherSelect = page.locator('select').filter({ has: page.locator('option', { hasText: 'All Publishers' }) });
    await expect(publisherSelect).toBeVisible();
    await publisherSelect.selectOption('Marvel Comics');

    // Verify Publisher Spotlight Banner appears with canonical blurb & logo
    const banner = page.getByTestId('catalog-publisher-banner');
    await expect(banner).toBeVisible();
    await expect(banner).toContainText('Marvel Comics');
    await expect(banner).toContainText('House of Ideas');

    // Jump straight into Publisher Showcase deep-dive
    await page.getByTestId('catalog-publisher-showcase-btn').click();
    const detail = page.getByTestId('publisher-showcase-detail');
    await expect(detail).toBeVisible({ timeout: 15000 });
    await expect(detail).toContainText('Marvel Comics');
    await expect(detail).toContainText('House of Ideas');
    await expect(detail).toContainText('Uncanny X-Men');
    await expect(detail).toContainText('John Byrne');
    await expect(detail).toContainText('Chris Claremont');

    // Navigate back to All Publishers directory
    await page.getByRole('button', { name: /All Publishers/i }).click();
    const directory = page.getByTestId('publisher-showcase-directory');
    await expect(directory).toBeVisible();
    await expect(page.getByTestId('publisher-card-marvel-comics')).toBeVisible();
    await expect(page.getByTestId('publisher-card-dc-comics')).toBeVisible();

    // Click DC Comics card and verify deep-dive + Browse in Catalog jump
    await page.getByTestId('publisher-card-dc-comics').click();
    await expect(page.getByTestId('publisher-showcase-detail')).toContainText('DC Comics');
    await expect(page.getByTestId('publisher-showcase-detail')).toContainText('David Mazzucchelli');
    await page.getByTestId('publisher-browse-catalog-btn').click();
    await expect(page.getByTestId('catalog-publisher-banner')).toContainText('DC Comics');
  });
});
