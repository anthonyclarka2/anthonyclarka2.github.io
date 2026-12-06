'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { queryDohJson, reconcileDnsStatus } = require('../../scripts/pq-probes/dns-probe.js');

test('queryDohJson parses DNS-over-HTTPS JSON answers cleanly', async () => {
  const mockFetch = async () => ({
    ok: true,
    status: 200,
    async json() {
      return {
        Status: 0,
        AD: true,
        Answer: [{ name: 'example.com.', type: 15, TTL: 300, data: '10 mail.example.com.' }],
      };
    },
  });
  const res = await queryDohJson('example.com', 'MX', { fetchImpl: mockFetch });
  assert.equal(res.ok, true);
  assert.equal(res.ad, true);
  assert.equal(res.answers[0].data, '10 mail.example.com.');
});

test('reconcileDnsStatus updates DoT and DoH transport while preserving DNSSEC and failed probes', () => {
  const manifest = {
    domain: 'dns',
    resolvers: [
      { id: 'cf', dot: { selectedGroup: 'x25519', pqKexSupported: false }, doh: { selectedGroup: 'x25519', pqKexSupported: false } },
      { id: 'q9', dot: { selectedGroup: 'x25519', pqKexSupported: false }, doh: { selectedGroup: 'x25519', pqKexSupported: false } },
    ],
    dnssec: [{ id: 'root', compliant: false }],
  };
  const probeMap = new Map([
    ['cf', { dot: { ok: true, tlsVersion: 'TLS 1.3', selectedGroup: 'X25519MLKEM768', pqKexSupported: true }, doh: { ok: true, tlsVersion: 'TLS 1.3', selectedGroup: 'X25519MLKEM768', pqKexSupported: true } }],
    ['q9', { dot: { ok: false, error: 'timeout' }, doh: { ok: false, error: 'timeout' } }],
  ]);
  const next = reconcileDnsStatus(manifest, probeMap);
  assert.equal(next.resolvers[0].dot.pqKexSupported, true);
  assert.equal(next.resolvers[0].doh.pqKexSupported, true);
  assert.equal(next.resolvers[1].dot.pqKexSupported, false);
  assert.equal(next.dnssec[0].compliant, false);
});
