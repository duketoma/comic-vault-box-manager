import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { parseEbayBrowseItems, type EbayBrowseItemSummary } from '../services/valuationEngine';

describe('parseEbayBrowseItems', () => {
  const baseParams = {
    cleanTitle: 'Amazing Spider-Man',
    cleanIssue: '300',
    year: 1988,
    volumeNumber: 1,
    sourceUrl: 'https://www.ebay.com/sch/i.html?_nkw=test',
  };

  it('filters out reprints, lots, wrong issues, and non-USD listings, then computes 30th-percentile raw NM value', () => {
    const items: EbayBrowseItemSummary[] = [
      // Valid raw comps: 420, 480, 520, 600, 750 -> sorted index floor(5 * 0.3) = 1 -> 480
      { title: 'Amazing Spider-Man #300 1988 First Venom NM', price: { value: '520.00', currency: 'USD' } },
      { title: 'Amazing Spider-Man #300 (1988) VF/NM Raw', price: { value: '420.00', currency: 'USD' } },
      { title: 'Amazing Spider-Man #300 1988 Key Issue', price: { value: '480.00', currency: 'USD' } },
      { title: 'Amazing Spider-Man #300 1988 High Grade', price: { value: '600.00', currency: 'USD' } },
      { title: 'Amazing Spider-Man #300 1988 Overpriced Ask', price: { value: '750.00', currency: 'USD' } },
      // Graded comps: 900, 1200, 1800 -> median 1200
      { title: 'Amazing Spider-Man #300 1988 CGC 9.4', price: { value: '900.00', currency: 'USD' } },
      { title: 'Amazing Spider-Man #300 1988 CGC 9.6', price: { value: '1200.00', currency: 'USD' } },
      { title: 'Amazing Spider-Man #300 1988 CGC 9.8', price: { value: '1800.00', currency: 'USD' } },
      // Junk / mismatched items that must be ignored
      { title: 'Amazing Spider-Man #300 Facsimile Edition 2023', price: { value: '9.99', currency: 'USD' } },
      { title: 'Amazing Spider-Man #300 Reprint Marvel Tales', price: { value: '15.00', currency: 'USD' } },
      { title: 'Amazing Spider-Man Lot #298 #299 #300 Full Run', price: { value: '1500.00', currency: 'USD' } },
      { title: 'Amazing Spider-Man #301 1988', price: { value: '45.00', currency: 'USD' } },
      { title: 'Amazing Spider-Man #300 1988', price: { value: '400.00', currency: 'GBP' } },
      { title: 'Unrelated Batman Comic #300', price: { value: '25.00', currency: 'USD' } },
    ];

    const quote = parseEbayBrowseItems(items, baseParams);
    assert.ok(quote);
    assert.equal(quote.source, 'eBay Browse API');
    assert.equal(quote.baseNearMintValue, 480);
    assert.equal(quote.graded92Value, 1200);
    assert.equal(quote.confidence, 'high');
  });

  it('derives raw estimate from graded comps when only slabbed copies exist', () => {
    const items: EbayBrowseItemSummary[] = [
      { title: 'Amazing Spider-Man #300 1988 CGC 9.2', price: { value: '1000.00', currency: 'USD' } },
      { title: 'Amazing Spider-Man #300 1988 CGC 9.4', price: { value: '1200.00', currency: 'USD' } },
    ];

    const quote = parseEbayBrowseItems(items, baseParams);
    assert.ok(quote);
    assert.equal(quote.source, 'eBay Browse API');
    assert.equal(quote.baseNearMintValue, 350); // 1000 * 0.35
    assert.equal(quote.confidence, 'medium');
  });

  it('returns null when no valid matching listings remain', () => {
    const items: EbayBrowseItemSummary[] = [
      { title: 'Amazing Spider-Man #300 Facsimile Edition', price: { value: '7.99', currency: 'USD' } },
      { title: 'Amazing Spider-Man #300 Poster Print Only', price: { value: '14.99', currency: 'USD' } },
    ];

    const quote = parseEbayBrowseItems(items, baseParams);
    assert.equal(quote, null);
  });
});
