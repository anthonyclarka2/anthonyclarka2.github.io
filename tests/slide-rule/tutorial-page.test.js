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
  assert.equal((visual.match(/<svg\b/g) || []).length, 8);
  assert.equal((plain.match(/<h2\b/g) || []).length, 3);
  assert.equal((markdown.match(/^### /gm) || []).length, 7);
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

test('the overview tells the reader to click labels and move the parts', () => {
  const read = (file) =>
    fs.readFileSync(path.join(SITE_DIR, 'slide-rule/tutorial', file), 'utf8');
  const sentence =
    'Click each label for more information. Move the slide and cursor to see how C and D interact.';
  for (const content of [read('index.html'), read('accessible.html'), read('index.html.md')]) {
    assert.ok(content.includes(sentence), 'overview sentence is missing');
    assert.ok(!content.includes('Follow the arrows'), 'old overview sentence remains');
  }
});

test('the tutorial introduces the rule and groups lessons into Basics and Advanced', () => {
  const read = (file) =>
    fs.readFileSync(path.join(SITE_DIR, 'slide-rule/tutorial', file), 'utf8');
  const visual = read('index.html');
  const plain = read('accessible.html');
  const markdown = read('index.html.md');

  assert.match(visual, /class="tutorial-overview win-card"/);
  assert.match(visual, /<svg[^>]+class="tutorial-overview-diagram"/);
  assert.equal((visual.match(/class="tutorial-overview-arrow"/g) || []).length, 6);
  assert.match(visual, /class="tutorial-feature-list"[^>]*hidden/);
  assert.match(visual, /<input name="slide" type="range"/);
  assert.match(visual, /<input name="cursor" type="range"/);
  assert.match(visual, /class="tutorial-feature-panel"[^>]*hidden/);
  assert.equal(
    (visual.match(/class="tutorial-(?:overview|group) win-card"/g) || [])
      .length,
    3
  );
  for (const [id, label, detail] of [
    ['stock', 'Stock', 'The fixed body holds the stationary scales.'],
    ['slide', 'Slide', 'The movable strip carries the C scale.'],
    ['scales', 'Scales', 'Equal ratios occupy equal distances.'],
    ['cursor', 'Cursor', 'The clear frame lines up values.'],
    ['hairline', 'Hairline', 'The fine vertical line marks one position.'],
    ['index', 'Index', 'The right index stands for ten.'],
  ]) {
    assert.match(visual, new RegExp(`data-feature="${id}"`));
    assert.match(
      visual,
      new RegExp(`<button[^>]+aria-controls="tutorial-feature-${id}"`)
    );
    assert.match(visual, new RegExp(`>${label}</button>`));
    assert.ok(visual.includes(detail), `Missing ${label} description`);
    assert.ok(plain.includes(detail), `Plain page omits ${label} description`);
    assert.ok(markdown.includes(detail), `Markdown omits ${label} description`);
  }

  for (const group of ['Basics', 'Advanced']) {
    assert.match(visual, new RegExp(`<h2[^>]*>${group}</h2>`));
    assert.match(
      visual,
      new RegExp(
        `class="tutorial-group win-card" data-group="${group.toLowerCase()}"`
      )
    );
    assert.match(plain, new RegExp(`<h2[^>]*>${group}</h2>`));
    assert.match(markdown, new RegExp(`^## ${group}$`, 'm'));
  }
  assert.equal((visual.match(/class="tutorial-lesson"/g) || []).length, 7);
  assert.equal((plain.match(/class="tutorial-lesson"/g) || []).length, 7);
  assert.equal((markdown.match(/^### /gm) || []).length, 7);
  assert.doesNotMatch(plain, /<svg\b|<button\b|<script\b/);
});
