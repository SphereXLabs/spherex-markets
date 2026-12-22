import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { analyzeTextSentiment, mentions } from '../data/analysis.js';
import { estimatedTurkishReleases } from '../../shared/calendar.js';
import { createStore } from '../lib/respond.js';
import { safeUrl } from '../lib/news.js';

describe('sentiment keywords', () => {
  it('matches whole words, with Turkish suffixes for longer ones', () => {
    assert.equal(analyzeTextSentiment('Mahkeme kararı açıklandı').bull, 0);
    assert.equal(analyzeTextSentiment('A warning towards deadline').geo, 0);
    assert.ok(mentions('Borsa yükselişle kapandı', 'yükseliş'));
    assert.ok(mentions('İRAN gerilimi', 'iran'));
    assert.ok(!mentions('they said', 'ai'));
  });
});

describe('estimated calendar', () => {
  it('uses fixed dates that do not slide with today', () => {
    const titles = (iso) => estimatedTurkishReleases(new Date(iso)).map((e) => e.date);
    assert.ok(titles('2026-12-22T00:00:00Z').includes('2027-01-04T07:00:00.000Z')); // the 3rd is a Sunday
    assert.ok(titles('2026-12-25T00:00:00Z').includes('2027-01-04T07:00:00.000Z'));
  });
});

describe('store', () => {
  const response = () => ({ headers: {}, setHeader(k, v) { this.headers[k] = v; }, json(b) { this.body = b; } });
  it('serves stale data after a failure and 503 without any', async () => {
    const store = createStore();
    await store.load('k', 0.01, async () => 'good');
    await new Promise((r) => { setTimeout(r, 30); });
    const res = response();
    await store.send(res, 'k', 1, async () => { throw new Error('down'); });
    assert.equal(res.body, 'good');
    assert.equal(res.headers['X-SphereX-Data'], 'stale');
    await assert.rejects(store.send(response(), 'other', 1, async () => { throw new Error('down'); }), { status: 503 });
  });
  it('survives a full cache', async () => {
    const store = createStore({ maxKeys: 1 });
    assert.equal(await store.load('a', 5, async () => 1), 1);
    assert.equal(await store.load('b', 5, async () => 2), 2);
  });
});

describe('safeUrl', () => {
  it('allows only http(s)', () => {
    assert.equal(safeUrl('javascript:alert(1)'), null);
    assert.equal(safeUrl('https://a.b/c'), 'https://a.b/c');
  });
});
