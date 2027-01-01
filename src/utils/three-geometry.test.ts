import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { getBoxDividerInfo } from './three-geometry';

describe('getBoxDividerInfo', () => {
  it('groups comics in the same Event under one Event divider regardless of title', () => {
    const c1 = getBoxDividerInfo({ event: 'Infinity Gauntlet', seriesName: 'Silver Surfer', title: 'Silver Surfer' });
    const c2 = getBoxDividerInfo({ event: 'Infinity Gauntlet', seriesName: 'Infinity Gauntlet', title: 'Infinity Gauntlet' });
    const c3 = getBoxDividerInfo({ event: '  infinity gauntlet ', seriesName: 'Doctor Strange', title: 'Doctor Strange' });

    assert.ok(c1 && c2 && c3);
    assert.equal(c1.isEvent, true);
    assert.equal(c1.label, 'Infinity Gauntlet');
    assert.equal(c1.key, c2.key);
    assert.equal(c2.key, c3.key);
  });

  it('groups non-event comics by seriesName (falling back to title)', () => {
    const s1 = getBoxDividerInfo({ event: '', seriesName: 'Uncanny X-Men', title: 'X-Men' });
    const s2 = getBoxDividerInfo({ event: undefined, seriesName: '', title: 'Amazing Spider-Man' });

    assert.ok(s1 && s2);
    assert.equal(s1.isEvent, false);
    assert.equal(s1.label, 'Uncanny X-Men');
    assert.equal(s2.isEvent, false);
    assert.equal(s2.label, 'Amazing Spider-Man');
    assert.notEqual(s1.key, s2.key);
  });

  it('distinguishes an Event from a Series that happens to share the same name', () => {
    const ev = getBoxDividerInfo({ event: 'Secret Wars', seriesName: 'Secret Wars', title: 'Secret Wars' });
    const ser = getBoxDividerInfo({ event: '', seriesName: 'Secret Wars', title: 'Secret Wars' });

    assert.ok(ev && ser);
    assert.equal(ev.isEvent, true);
    assert.equal(ser.isEvent, false);
    assert.notEqual(ev.key, ser.key);
  });

  it('keeps single-title events under their Series divider when keepSingleTitleEventsInline is true', () => {
    const crossoverSlugs = new Set(['infinity-gauntlet']);
    const opts = { keepSingleTitleEventsInline: true, crossoverEventSlugs: crossoverSlugs };

    const singleTitleArc = getBoxDividerInfo(
      { event: 'Dark Phoenix Saga', seriesName: 'Uncanny X-Men', title: 'Uncanny X-Men' },
      opts
    );
    const regularIssue = getBoxDividerInfo(
      { event: '', seriesName: 'Uncanny X-Men', title: 'Uncanny X-Men' },
      opts
    );
    const crossoverIssue = getBoxDividerInfo(
      { event: 'Infinity Gauntlet', seriesName: 'Silver Surfer', title: 'Silver Surfer' },
      opts
    );

    assert.ok(singleTitleArc && regularIssue && crossoverIssue);
    assert.equal(singleTitleArc.isEvent, false);
    assert.equal(singleTitleArc.key, regularIssue.key);
    assert.equal(crossoverIssue.isEvent, true);
  });
});
