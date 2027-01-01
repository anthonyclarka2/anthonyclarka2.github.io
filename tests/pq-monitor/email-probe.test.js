'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {
  parsePrimaryMx,
  probeEmailDomainPolicy,
  probeMailEndpoint,
  reconcileEmailStatus,
} = require('../../scripts/pq-probes/email-probe.js');

const EMAIL_JSON = JSON.parse(
  fs.readFileSync(path.resolve(__dirname, '../../src/_data/pq-monitor/email.json'), 'utf8')
);

test('email.json never configures port 25 endpoints and probeMailEndpoint rejects port 25', async () => {
  for (const ep of EMAIL_JSON.endpoints) {
    assert.notEqual(ep.port, 25);
  }
  await assert.rejects(
    () => probeMailEndpoint({ id: 'bad', host: 'mx.example', port: 25 }),
    /port 25 is intentionally disabled/i
  );
});

test('parsePrimaryMx selects lowest-priority MX host without trailing dot', () => {
  const mx = parsePrimaryMx([
    { type: 5, data: 'alias.example.com.' },
    { type: 15, data: '20 alt2.example.com.' },
    { type: 15, data: '0 alt1.example.com.' },
  ]);
  assert.equal(mx, 'alt1.example.com');
});

test('reconcileEmailStatus updates domain policies and endpoints while preserving failed probes', () => {
  const manifest = {
    domain: 'email',
    domains: [{ id: 'gmail', primaryMx: 'old', mtaSts: false, daneTlsa: false, dmarc: false }],
    endpoints: [
      { id: 'g1', selectedGroup: 'x25519', pqKexSupported: false },
      { id: 'g2', selectedGroup: 'x25519', pqKexSupported: false },
    ],
  };
  const domainMap = new Map([
    [
      'gmail',
      { ok: true, evidence: { primaryMx: 'gmail-smtp-in.l.google.com', mtaSts: true, daneTlsa: false, dmarc: true } },
    ],
  ]);
  const endpointMap = new Map([
    ['g1', { ok: true, tlsVersion: 'TLS 1.3', selectedGroup: 'X25519MLKEM768', pqKexSupported: true }],
    ['g2', { ok: false, error: 'timeout' }],
  ]);
  const next = reconcileEmailStatus(manifest, domainMap, endpointMap);
  assert.equal(next.domains[0].mtaSts, true);
  assert.equal(next.endpoints[0].pqKexSupported, true);
  assert.equal(next.endpoints[1].pqKexSupported, false);
});

const domain = { id: 'mail', domain: 'example.test', primaryMx: 'mail.example.test', dmarc: true, daneTlsa: true };

function probe(t, overrides = {}) {
  const answers = {
    MX: { Status: 0, AD: true, Answer: [{ type: 15, data: '0 mail.example.test.' }] },
    TLSA: { Status: 0, AD: false, Answer: [{ type: 52, data: '3 1 1 ' + 'ab'.repeat(32) }] },
    _dmarc: { Status: 0, Answer: [{ type: 16, data: '"v=DMARC1; p=none"' }] },
    '_mta-sts': { Status: 0, Answer: [{ type: 16, data: 'v=STSv1; id=123' }] },
    ...overrides,
  };
  t.mock.method(globalThis, 'fetch', async (url) => {
    const { searchParams, hostname } = new URL(url);
    if (hostname === 'mta-sts.example.test')
      return new Response('version: STSv1\nmode: testing\nmx: mail.example.test\nmax_age: 60');
    assert.equal(hostname, 'dns.google');
    const type = searchParams.get('type');
    const result = answers[type === 'TXT' ? searchParams.get('name').split('.')[0] : type];
    if (!result) throw new Error('timeout');
    return Response.json(result);
  });
  return probeEmailDomainPolicy(domain);
}

test('presence, policy mode and authenticated TLSA evidence are separate', async (t) => {
  const { evidence } = await probe(t);
  assert.equal(evidence.dmarc, true);
  assert.equal(evidence.dmarcPolicy, 'none');
  assert.equal(evidence.mtaSts, true);
  assert.equal(evidence.mtaStsMode, 'testing');
  assert.equal(evidence.daneTlsa, true);
  assert.equal(evidence.tlsaAuthenticated, false);
});

test('failed fields retain dated evidence, successful absence clears it and recovery clears stale flags', async (t) => {
  const result = await probe(t, { _dmarc: null, TLSA: { Status: 2 }, '_mta-sts': { Status: 0 } });
  const reconcile = (d, p, date) =>
    reconcileEmailStatus({ domains: [d] }, new Map([[d.id, p]]), new Map(), date).domains[0];
  const partial = reconcile(domain, result, '2027-01-02');
  assert.equal(partial.dmarc, true);
  assert.equal(partial.daneTlsa, true);
  assert.equal(partial.mtaSts, false);
  assert.equal(partial.staleSince.dmarc, '2027-01-02');
  assert.equal(partial.staleSince.daneTlsa, '2027-01-02');
  assert.deepEqual(reconcile(partial, result, '2027-01-03'), partial);
  const recovered = reconcile(partial, {
    evidence: { dmarc: false, dmarcPolicy: null, daneTlsa: false, tlsaAuthenticated: null },
  });
  assert.equal(recovered.dmarc, false);
  assert.equal(recovered.staleSince, undefined);
});

for (const [label, mx] of [
  ['empty', { Status: 0 }],
  ['null MX', { Status: 0, Answer: [{ type: 15, data: '0 .' }] }],
]) {
  test(label + ' clears the previous mail host and dependent TLSA data', async (t) => {
    const result = await probe(t, { MX: mx });
    const [row] = reconcileEmailStatus({ domains: [domain] }, new Map([[domain.id, result]]), new Map()).domains;
    assert.equal(row.primaryMx, null);
    assert.equal(row.daneTlsa, null);
    assert.equal(row.nullMx, label === 'null MX');
  });
}

test('a changed MX never inherits the previous TLSA result on timeout', async (t) => {
  const result = await probe(t, { MX: { Status: 0, Answer: [{ type: 15, data: '0 new.example.test.' }] }, TLSA: null });
  const [row] = reconcileEmailStatus({ domains: [domain] }, new Map([[domain.id, result]]), new Map()).domains;
  assert.equal(row.primaryMx, 'new.example.test');
  assert.equal(row.daneTlsa, undefined);
  assert.ok(row.staleSince.daneTlsa);
});

test('public mail rows distinguish unknown, stale, monitoring and unauthenticated records', () => {
  const { policyLabels } = require('../../src/_data/pqMonitor.js');
  const row = policyLabels({
    ...domain,
    dmarcPolicy: 'none',
    mtaSts: true,
    mtaStsMode: 'testing',
    tlsaAuthenticated: false,
    staleSince: { mtaStsMode: '2027-01-02' },
  });
  assert.equal(row.dmarc, 'Present · p=none');
  assert.equal(row.mtaSts, 'Discovered · testing (stale since 2027-01-02)');
  assert.equal(row.tlsa, 'Present · DNSSEC unconfirmed');
  assert.equal(policyLabels({}).dmarc, 'Unknown');
  assert.equal(policyLabels({ primaryMx: null, nullMx: true }).mx, 'Null MX');
});

test('truncation and malformed DNS values leave the affected fields unknown', async (t) => {
  const result = await probe(t, {
    _dmarc: { Status: 0, TC: true },
    '_mta-sts': { Status: 0, Answer: [{ type: 16 }] },
    MX: { Status: 0, Answer: [{ type: 15, data: 42 }] },
  });
  assert.equal(result.ok, false);
  assert.equal(result.evidence.dmarc, undefined);
  assert.equal(result.evidence.primaryMx, undefined);
  assert.equal(result.evidence.mtaSts, undefined);
});

test('authenticated TLSA needs both DNS answers and policy tags retain their values', async (t) => {
  const result = await probe(t, {
    TLSA: { Status: 0, AD: true, Answer: [{ type: 52, data: '3 1 1 ' + 'ab'.repeat(32) }] },
    _dmarc: { Status: 0, Answer: [{ type: 16, data: 'v=DMARC1; p=reject' }] },
  });
  assert.equal(result.evidence.tlsaAuthenticated, true);
  assert.equal(result.evidence.dmarcPolicy, 'reject');
});

test('an alias alone cannot establish TLSA support', async (t) => {
  const result = await probe(t, { TLSA: { Status: 0, AD: true, Answer: [{ type: 5, data: 'elsewhere.test.' }] } });
  assert.equal(result.evidence.daneTlsa, undefined);
});
