'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {
  parsePrimaryMx,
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
    { data: '20 alt2.example.com.' },
    { data: '5 alt1.example.com.' },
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
    ['gmail', { ok: true, primaryMx: 'gmail-smtp-in.l.google.com', mtaStsEnabled: true, daneSupported: false, dmarcEnforced: true }],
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
