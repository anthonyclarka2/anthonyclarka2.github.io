'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  runWithConcurrency,
  fetchPolite,
  stripVolatileFields,
  semanticEqual,
} = require('../../scripts/pq-probes/polite.js');

test('runWithConcurrency caps concurrent workers at <= 2 and paces per host', async () => {
  let active = 0;
  let maxActive = 0;
  const timestamps = [];
  let fakeClock = 1000;
  const sleeps = [];

  const items = [
    { host: 'a.example', id: 1 },
    { host: 'a.example', id: 2 },
    { host: 'b.example', id: 3 },
    { host: 'a.example', id: 4 },
  ];

  const results = await runWithConcurrency(
    items,
    async (item) => {
      active += 1;
      maxActive = Math.max(maxActive, active);
      timestamps.push({ host: item.host, t: fakeClock });
      await new Promise((r) => setTimeout(r, 5));
      active -= 1;
      return item.id;
    },
    {
      maxConcurrency: 5, // should clamp to 2
      minDelayMs: 500,
      getHost: (item) => item.host,
      now: () => fakeClock,
      sleep: async (ms) => {
        sleeps.push(ms);
        fakeClock += ms;
      },
    }
  );

  assert.deepEqual(results, [1, 2, 3, 4]);
  assert.ok(maxActive <= 2, `Expected maxActive <= 2, got ${maxActive}`);
  assert.ok(sleeps.some((ms) => ms >= 500), 'Expected per-host pacing sleep >= 500ms');
});

test('fetchPolite sends User-Agent, ETag validator, falls back to GET on 405, and never retries 429/403', async () => {
  const calls = [];
  const mockFetch = async (url, init) => {
    calls.push({ url, method: init.method, headers: init.headers });
    if (url.includes('/head-405')) {
      return {
        status: init.method === 'HEAD' ? 405 : 200,
        headers: new Map([['etag', '"v2"']]),
      };
    }
    if (url.includes('/rate-limited')) {
      return { status: 429, headers: new Map() };
    }
    if (url.includes('/cached')) {
      return { status: 304, headers: new Map([['etag', '"v1"']]) };
    }
    return { status: 200, headers: new Map() };
  };

  const r1 = await fetchPolite('https://example.com/head-405', { fetchImpl: mockFetch });
  assert.equal(r1.ok, true);
  assert.equal(r1.etag, '"v2"');
  assert.equal(calls.length, 2);
  assert.equal(calls[0].method, 'HEAD');
  assert.equal(calls[1].method, 'GET');
  assert.match(calls[0].headers['User-Agent'], /jarvisclark-pq-monitor/);

  const callsBefore429 = calls.length;
  const r2 = await fetchPolite('https://example.com/rate-limited', { fetchImpl: mockFetch });
  assert.equal(r2.ok, false);
  assert.equal(r2.status, 429);
  assert.equal(calls.length - callsBefore429, 1, 'Must never retry HTTP 429');

  const r3 = await fetchPolite('https://example.com/cached', {
    fetchImpl: mockFetch,
    validator: { etag: '"v1"' },
  });
  assert.equal(r3.ok, true);
  assert.equal(r3.notModified, true);
});

test('semanticEqual ignores lastChecked and lastChanged heartbeat timestamps', () => {
  const a = { domain: 'git', lastChanged: '2026-12-01', lastChecked: '2026-12-01', hosts: [{ id: 'gh', compliant: false }] };
  const b = { domain: 'git', lastChanged: '2026-12-06', lastChecked: '2026-12-06', hosts: [{ id: 'gh', compliant: false }] };
  assert.equal(semanticEqual(a, b), true);

  const c = { domain: 'git', lastChanged: '2026-12-06', hosts: [{ id: 'gh', compliant: true }] };
  assert.equal(semanticEqual(a, c), false);
  assert.equal('lastChanged' in stripVolatileFields(a), false);
});
