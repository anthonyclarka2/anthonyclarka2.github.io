'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { spawnSync } = require('node:child_process');

function fixture(t) {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'pq-verify-'));
  t.after(() => fs.rmSync(cwd, { recursive: true, force: true }));
  fs.cpSync('scripts', path.join(cwd, 'scripts'), { recursive: true });
  const data = path.join(cwd, 'src/_data/pq-monitor');
  fs.mkdirSync(data, { recursive: true });
  fs.writeFileSync(
    path.join(cwd, 'offline.js'),
    [
      "const { EventEmitter } = require('node:events');",
      "require('node:net').connect = () => {",
      '  const socket = new EventEmitter();',
      '  socket.destroy = () => {};',
      "  queueMicrotask(() => socket.emit('close'));",
      '  return socket;',
      '};',
      "global.fetch = async (url) => url === 'https://pending.test' ? new Promise(() => {}) : new Response(null, {status: 403});",
    ].join('\n')
  );
  return {
    data,
    run(domain) {
      return spawnSync(
        process.execPath,
        ['--require', './offline.js', 'scripts/verify-pq-monitor.js', '--domain', domain, '--write'],
        {
          cwd,
          encoding: 'utf8',
          timeout: 5000,
        }
      );
    },
  };
}

test('an incomplete run reports every domain and leaves failed snapshots alone', (t) => {
  const { data, run } = fixture(t);
  const file = path.join(data, 'git.json');
  const original = JSON.stringify({ hosts: [{ sshHost: 'example.test', kex: { supported: true } }] });
  fs.writeFileSync(file, original);
  fs.writeFileSync(path.join(data, 'tls.json'), '{');
  fs.writeFileSync(
    path.join(data, 'messaging.json'),
    '{"entries":[{"docUrl":"https://example.test","docReachable":true}]}'
  );
  const result = run('all');
  assert.equal(result.status, 1, result.stderr);
  for (const domain of ['git', 'tls', 'dns', 'email', 'messaging']) {
    assert.ok(result.stderr.includes('[' + domain + '] ERROR'), result.stderr);
  }
  assert.match(result.stdout, /SEMANTIC_CHANGED=false/);
  assert.equal(fs.readFileSync(file, 'utf8'), original);
  assert.equal(JSON.parse(fs.readFileSync(path.join(data, 'messaging.json'))).entries[0].docReachable, true);
});

test('a missing snapshot cannot count as a successful check', (t) => {
  const { run } = fixture(t);
  const result = run('all');
  assert.equal(result.status, 1);
  assert.match(result.stderr, /\[email\] ERROR/);
});

test('the CLI cannot silently succeed when Node exits before the final summary', (t) => {
  const { data, run } = fixture(t);
  fs.writeFileSync(path.join(data, 'messaging.json'), '{"entries":[{"docUrl":"https://pending.test"}]}');
  const result = run('messaging');
  assert.equal(result.status, 1);
  assert.match(result.stderr, /incomplete.*messaging/i);
});

test('a valid selection only requires its own snapshot', (t) => {
  const { data, run } = fixture(t);
  fs.writeFileSync(path.join(data, 'messaging.json'), '{"entries":[{"skipLinkCheck":true}]}');
  const result = run('messaging');
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /SEMANTIC_CHANGED=false/);
});
