import { test, expect } from '@playwright/test';

const mockBoxes = [
  {
    id: 1,
    name: 'Box 01 - Modern Runs',
    location: 'Closet Shelf A',
    maxCapacity: 150,
    boxType: 'short_box',
    colorTag: '#3B82F6',
  },
];

const mockComics = [
  {
    id: 'test-meta-1',
    title: 'Saga',
    issueNumber: '1',
    volume: '1',
    seriesName: 'Saga (2012 - Present)',
    fullTitle: 'Saga #1',
    publisher: 'Image Comics',
    publicationYear: 2012,
    publicationMonth: 'March',
    genre: 'Sci-Fi',
    writer: 'Brian K. Vaughan',
    artist: 'Fiona Staples',
    coverArtist: 'Fiona Staples',
    creatorContributions: [
      { creatorName: 'Brian K. Vaughan', roleName: 'Writer' },
      { creatorName: 'Fiona Staples', roleName: 'Penciller' },
      { creatorName: 'Fiona Staples', roleName: 'Cover Artist' },
    ],
    characterAppearances: [],
    coverImage: 'NoImage.webp',
    format: 'Single Issue',
    sizeThickness: 1,
    currentBoxId: 1,
    readingStatus: 'Unread',
    readCount: 0,
    condition: 'Near Mint',
    tags: ['indie'],
    inCollection: true,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
];

const mockSeriesTotals = [
  {
    id: 101,
    publisher: 'Image Comics',
    seriesName: 'Saga (2012 - Present)',
    volume: '1',
    issueCount: 66,
    status: 'Ongoing',
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 102,
    publisher: 'DC Comics',
    seriesName: 'Watchmen (1986 - 1987)',
    volume: '1',
    issueCount: 12,
    status: 'Completed',
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
];

test.describe('Admin Series Totals & ComicDetailModal Metadata Editors', () => {
  test('updates series total count and status via Admin Portal Publisher -> Series workflow', async ({ page }) => {
    let capturedPostPayload: any = null;

    await page.route('**/api/auth/me', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          uid: 'admin-test',
          email: 'admin@comicvault.local',
          displayName: 'Creator Admin',
          avatarUrl: null,
          role: 'admin',
          vipTier: 'archivist',
          isBannedFromProposals: false,
          storageBytesUsed: 0,
          dailyUsage: { usageDate: '2026-12-29', readsCount: 0, writesCount: 0 },
        }),
      });
    });

    await page.route('**/api/collection', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          comics: mockComics,
          boxes: mockBoxes,
          seriesTotals: mockSeriesTotals,
          creatorTypes: ['Writer', 'Penciller', 'Cover Artist'],
          serverTimestamp: new Date().toISOString(),
        }),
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
          seriesTotals: mockSeriesTotals,
          creatorTypes: [],
          deletedComicIds: [],
          deletedBoxIds: [],
        }),
      });
    });

    await page.route('**/api/proposals*', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ proposals: [], count: 0 }),
      });
    });

    await page.route('**/api/series-totals**', async (route) => {
      const method = route.request().method();
      if (method === 'PUT') {
        capturedPostPayload = route.request().postDataJSON();
        const saved = {
          id: 101,
          publisher: capturedPostPayload.publisher,
          seriesName: capturedPostPayload.seriesName,
          volume: capturedPostPayload.volume || '',
          issueCount: capturedPostPayload.issueCount,
          status: capturedPostPayload.status,
          updatedAt: new Date().toISOString(),
        };
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ success: true, seriesTotal: saved, comicsUpdated: 0 }),
        });
      } else if (method === 'POST') {
        capturedPostPayload = route.request().postDataJSON();
        const saved = (capturedPostPayload?.seriesTotals || []).map((item: any) => ({
          ...item,
          id: item.id || 101,
          updatedAt: new Date().toISOString(),
        }));
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ success: true, count: saved.length, seriesTotals: saved }),
        });
      } else {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(mockSeriesTotals),
        });
      }
    });

    await page.goto('/');
    await expect(page.getByText('Saga').first()).toBeVisible();

    // Open Admin Portal via Navbar icon button
    await page.getByRole('button', { name: 'Admin Portal' }).click();
    await expect(page.getByText('Creator Admin Moderation Portal')).toBeVisible();

    // Switch to Series Totals tab
    await page.getByTestId('admin-tab-series_totals').click();

    // Step 1: Select Publisher
    const pubSelect = page.getByTestId('admin-series-publisher-select');
    await pubSelect.selectOption('Image Comics');

    // Step 2: Select Series
    const seriesSelect = page.getByTestId('admin-series-select');
    await seriesSelect.selectOption('saga (2012 - present)||1');

    // Step 3: Update count and mark Completed
    const countInput = page.getByTestId('admin-series-issue-count');
    await expect(countInput).toHaveValue('66');
    await countInput.fill('72');

    const statusSelect = page.getByTestId('admin-series-status-select');
    await statusSelect.selectOption('Completed');

    await page.getByTestId('admin-series-save-btn').click();

    await expect(page.getByText(/Saved "Saga \(2012 - Present\)" \(72 issues, Completed\)/i)).toBeVisible();
    expect(capturedPostPayload).toBeTruthy();
    expect(capturedPostPayload.publisher).toBe('Image Comics');
    expect(capturedPostPayload.issueCount).toBe(72);
    expect(capturedPostPayload.status).toBe('Completed');
  });

  test('renames an existing series in place without leaving a duplicate entry', async ({ page }) => {
    let capturedPutUrl = '';
    let capturedPutPayload: any = null;
    const boneTotals = [
      {
        id: 201,
        publisher: 'Cartoon Books',
        seriesName: 'Bone',
        volume: '1',
        issueCount: 1,
        status: 'Completed',
        updatedAt: '2026-01-01T00:00:00.000Z',
      },
    ];

    await page.route('**/api/auth/me', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          uid: 'admin-test',
          email: 'admin@comicvault.local',
          displayName: 'Creator Admin',
          avatarUrl: null,
          role: 'admin',
          vipTier: 'archivist',
          isBannedFromProposals: false,
          storageBytesUsed: 0,
          dailyUsage: { usageDate: '2026-12-29', readsCount: 0, writesCount: 0 },
        }),
      });
    });

    await page.route('**/api/collection', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          comics: [],
          boxes: mockBoxes,
          seriesTotals: boneTotals,
          creatorTypes: [],
          serverTimestamp: new Date().toISOString(),
        }),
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
          seriesTotals: boneTotals,
          creatorTypes: [],
          deletedComicIds: [],
          deletedBoxIds: [],
        }),
      });
    });

    await page.route('**/api/proposals*', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ proposals: [], count: 0 }),
      });
    });

    await page.route('**/api/series-totals/*', async (route) => {
      if (route.request().method() === 'PUT') {
        capturedPutUrl = route.request().url();
        capturedPutPayload = route.request().postDataJSON();
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            success: true,
            comicsUpdated: 0,
            seriesTotal: {
              id: 201,
              publisher: capturedPutPayload.publisher,
              seriesName: capturedPutPayload.seriesName,
              volume: capturedPutPayload.volume || '',
              issueCount: capturedPutPayload.issueCount,
              status: capturedPutPayload.status,
              updatedAt: new Date().toISOString(),
            },
          }),
        });
      } else {
        await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true }) });
      }
    });

    await page.goto('/');
    await page.getByRole('button', { name: 'Admin Portal' }).click();
    await page.getByTestId('admin-tab-series_totals').click();

    await page.getByTestId('admin-series-publisher-select').selectOption('Cartoon Books');
    await page.getByTestId('admin-series-select').selectOption('bone||1');

    const nameInput = page.getByTestId('admin-series-name-input');
    await expect(nameInput).toHaveValue('Bone');
    await nameInput.fill('Bone: Holiday Special');
    await page.getByTestId('admin-series-save-btn').click();

    await expect(page.getByText(/Saved "Bone: Holiday Special"/i)).toBeVisible();
    expect(capturedPutUrl).toContain('/api/series-totals/201');
    expect(capturedPutPayload.originalSeriesName).toBe('Bone');
    expect(capturedPutPayload.seriesName).toBe('Bone: Holiday Special');

    // Old "Bone" option must be gone, leaving only the renamed entry
    const optionTexts = await page.getByTestId('admin-series-select').locator('option').allTextContents();
    expect(optionTexts.some((t) => t.startsWith('Bone: Holiday Special'))).toBe(true);
    expect(optionTexts.some((t) => t.startsWith('Bone ('))).toBe(false);
  });

  test('edits publisher, genre, notes, readCount, and lastReadDate in ComicDetailModal', async ({ page }) => {
    let savedComicPayload: any = null;

    await page.route('**/api/collection', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          comics: mockComics,
          boxes: mockBoxes,
          seriesTotals: mockSeriesTotals,
          creatorTypes: ['Writer', 'Penciller', 'Cover Artist'],
          serverTimestamp: new Date().toISOString(),
        }),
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

    await page.route('**/api/comics/*', async (route) => {
      if (route.request().method() === 'PUT') {
        savedComicPayload = route.request().postDataJSON();
        await route.fulfill({ status: 204 });
      } else {
        await route.fulfill({ status: 204 });
      }
    });

    await page.goto('/');
    await expect(page.getByText('Saga').first()).toBeVisible();

    // Open ComicDetailModal
    await page.getByText('Saga').first().click();
    await expect(page.getByRole('button', { name: 'Edit Values' })).toBeVisible();
    await page.getByRole('button', { name: 'Edit Values' }).click();

    await page.getByTestId('edit-publisher-input').fill('Image Comics (Updated)');
    await page.getByTestId('edit-genre-input').fill('Space Opera');
    await page.getByTestId('edit-read-count-input').fill('3');
    await page.getByTestId('edit-last-read-date-input').fill('2026-12-20');
    await page.getByTestId('edit-notes-textarea').fill('First printing, signed by creator.');

    await page.getByRole('button', { name: 'Save Changes' }).click();

    // Verify updated metadata renders in View Mode
    await expect(page.getByText('Space Opera')).toBeVisible();
    await expect(page.getByText('First printing, signed by creator.')).toBeVisible();
    await expect(page.getByText('Read 2026-12-20')).toBeVisible();
    await expect(page.getByText('(3×)')).toBeVisible();

    expect(savedComicPayload).toBeTruthy();
    expect(savedComicPayload.publisher).toBe('Image Comics (Updated)');
    expect(savedComicPayload.genre).toBe('Space Opera');
    expect(savedComicPayload.readCount).toBe(3);
    expect(savedComicPayload.lastReadDate).toBe('2026-12-20');
    expect(savedComicPayload.notes).toBe('First printing, signed by creator.');
  });
});
