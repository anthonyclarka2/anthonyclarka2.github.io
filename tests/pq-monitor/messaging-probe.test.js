'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { reconcileMessagingStatus } = require('../../scripts/pq-probes/messaging-probe.js');

const MSG_JSON = JSON.parse(
  fs.readFileSync(path.resolve(__dirname, '../../src/_data/pq-monitor/messaging.json'), 'utf8')
);

test('messaging.json marks every entry as spec-and-release', () => {
  assert.ok(MSG_JSON.entries.length >= 4);
  for (const entry of MSG_JSON.entries) {
    assert.equal(entry.verificationMethod, 'spec-and-release');
    assert.equal(typeof entry.compliant, 'boolean');
    assert.match(entry.docUrl, /^https:\/\//);
  }
});

test('reconcileMessagingStatus updates docReachable without mutating input', () => {
  const map = new Map([[MSG_JSON.entries[0].docUrl, { ok: true, status: 200 }]]);
  const next = reconcileMessagingStatus(MSG_JSON, map);
  assert.equal(next.entries[0].docReachable, true);
  assert.notEqual(next, MSG_JSON);
});
