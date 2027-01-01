'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { parseLocalAudit } = require('../../src/tools/pq-monitor/git-model.js');

const script = path.resolve(__dirname, '../../src/tools/pq-monitor/check-pq.sh');

test('the Mac diagnostic only queries a card on request and emits parseable JSON', (t) => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'pq-check-'));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  const env = { HOME: home, GNUPGHOME: home, PATH: home + ':/usr/bin:/bin' };
  const run = (...args) => {
    const json = execFileSync('/bin/sh', [script, ...args], { env, encoding: 'utf8' });
    assert.equal(parseLocalAudit(json).ok, true);
    return JSON.parse(json);
  };
  const log = path.join(home, 'card');
  fs.writeFileSync(
    path.join(home, 'gpg'),
    [
      '#!/bin/sh',
      'case "$1" in',
      '  --card-status) echo checked > "$HOME/card"; exit 1 ;;',
      '  --version) printf \'gpg (GnuPG) "example"\\t1\\n\' ;;',
      "  --with-colons) printf 'cfg:pubkeyname:RSA;A\\\\B\"C\\n' ;;",
      'esac',
    ].join('\n'),
    { mode: 0o755 }
  );
  const result = run();
  assert.equal(fs.existsSync(log), false);
  assert.match(result.yubikey.summary, /not checked/i);
  assert.deepEqual(result.gnupg.pubkeys, ['RSA', 'A\\B"C']);
  assert.equal(run('--card').yubikey.present, false);
  assert.equal(fs.existsSync(log), true);
  env.PATH = home;
  for (const name of ['awk', 'grep', 'sed', 'tr', 'head']) {
    fs.symlinkSync(
      execFileSync('/bin/sh', ['-c', 'command -v ' + name], { encoding: 'utf8' }).trim(),
      path.join(home, name)
    );
  }
  fs.unlinkSync(path.join(home, 'gpg'));
  assert.equal(run().gnupg.present, false);
});
