'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {
  validateManifest,
  stepHost,
  parseLocalAudit,
  resolveViewState,
} = require('../../src/tools/pq-monitor/git-model.js');

const GIT_JSON = JSON.parse(
  fs.readFileSync(path.resolve(__dirname, '../../src/_data/pq-monitor/git.json'), 'utf8')
);

test('git.json validates cleanly', () => {
  const res = validateManifest(GIT_JSON);
  assert.equal(res.ok, true, res.errors.join('; '));
});

test('stepHost cycles forward and backward with wrap-around', () => {
  const hosts = GIT_JSON.hosts;
  assert.equal(stepHost(hosts, hosts[0].id, -1).id, hosts[hosts.length - 1].id);
  assert.equal(stepHost(hosts, hosts[hosts.length - 1].id, 1).id, hosts[0].id);
});

test('parseLocalAudit validates and maps check-pq.sh JSON into overlay', () => {
  assert.equal(parseLocalAudit('').ok, false);
  assert.equal(parseLocalAudit('not json').ok, false);
  const res = parseLocalAudit(JSON.stringify({
    macosOpenSsh: {
      present: true,
      version: 'OpenSSH_10.5p1',
      pqKeyAlgorithms: ['ssh-mldsa44-ed25519@openssh.com'],
      pqKexAlgorithms: ['mlkem768x25519-sha256'],
      appleConfForcesClassicalKex: true,
    },
    gnupg: { present: true, version: '2.5.24', pubkeys: ['RSA', 'Kyber'], hasPqSigning: false },
  }));
  assert.equal(res.ok, true);
  assert.equal(res.overlay.nodes['macos-openssh'].compliant, true);
  assert.equal(res.overlay.nodes['gpg-agent'].compliant, false);

  const view = resolveViewState(GIT_JSON, { hostId: 'github', localOverlay: res.overlay });
  assert.equal(view.hasLocalOverlay, true);
  assert.equal(view.chains.commitSigningReady, false);
  assert.equal(view.chains.transportKexReady, true);
});
