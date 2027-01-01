'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { SITE_DIR } = require('../helpers/site-dir');
const { parseLocalAudit } = require('../../src/tools/pq-monitor/git-model.js');

const script = path.join(SITE_DIR, 'pq-monitor/check-pq.sh');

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

test('download instructions pin source, verify the shipped checksum and separate execution', () => {
  const html = fs.readFileSync(path.join(SITE_DIR, 'pq-monitor/index.html'), 'utf8');
  for (const file of fs.readdirSync(SITE_DIR, { recursive: true })) {
    if (!/\.(html|md|txt)$/.test(file)) continue;
    const text = fs.readFileSync(path.join(SITE_DIR, file), 'utf8');
    assert.doesNotMatch(text, /(?:curl|wget)[^<\n]*\|\s*(?:ba)?sh\b/i, file);
  }
  const hash = createHash('sha256').update(fs.readFileSync(script)).digest('hex');
  assert.equal(fs.readFileSync('scripts/check-pq.sha256', 'utf8').trim(), hash + '  check-pq.sh');
  assert.ok(html.includes(hash));
  if (/^[a-f0-9]{40}$/.test(process.env.GITHUB_SHA)) {
    for (const url of ['src/tools/pq-monitor/check-pq.sh', 'scripts/check-pq.sha256']) {
      assert.ok(html.includes('/' + process.env.GITHUB_SHA + '/' + url));
    }
  }
  assert.match(
    html,
    /github\.com\/anthonyclarka2\/anthonyclarka2\.github\.io\/blob\/(?:[a-f0-9]{40}|main)\/scripts\/check-pq\.sha256/
  );
  assert.match(html, /shasum -a 256[\s\S]*less check-pq\.sh[\s\S]*sh check-pq\.sh/);
});
