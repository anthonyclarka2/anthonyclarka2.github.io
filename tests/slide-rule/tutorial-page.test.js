'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { SITE_DIR } = require('../helpers/site-dir');

test('the tutorial publishes seven worked lessons in three formats', () => {
  const read = (file) =>
    fs.readFileSync(path.join(SITE_DIR, 'slide-rule/tutorial', file), 'utf8');
  const visual = read('index.html');
  const plain = read('accessible.html');
  const markdown = read('index.html.md');

  assert.equal((visual.match(/data-diagram=/g) || []).length, 7);
  assert.equal((visual.match(/<svg\b/g) || []).length, 7);
  assert.equal((plain.match(/<h2\b/g) || []).length, 7);
  assert.equal((markdown.match(/^## /gm) || []).length, 7);
  for (const content of [visual, plain, markdown]) {
    for (const reading of [
      '2 × 3',
      '1.2',
      '8 ÷ 2',
      '4²',
      '30°',
      '7.2 metres',
    ]) {
      assert.ok(content.includes(reading), `Missing worked reading ${reading}`);
    }
  }
  assert.match(visual, /src="\.\.\/geometry\.js"/);
  assert.match(visual, /href="\.\/accessible\.html"/);
  const simulator = fs.readFileSync(
    path.join(SITE_DIR, 'slide-rule/index.html'),
    'utf8'
  );
  assert.match(simulator, /href="\.\/tutorial\/"/);
  assert.ok(
    fs
      .readFileSync(path.join(SITE_DIR, 'llms.txt'), 'utf8')
      .includes('/slide-rule/tutorial/index.html.md')
  );
  assert.ok(
    fs
      .readFileSync(path.join(SITE_DIR, 'llms-full.txt'), 'utf8')
      .includes('7.2 metres')
  );
  assert.doesNotMatch(plain, /<svg\b|<button\b|<script\b/);
});
