'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { resolveViewState } = require('../../src/tools/pq-monitor/git-model.js');
const { renderSvg } = require('../../src/tools/pq-monitor/git-diagram.js');

const GIT_JSON = JSON.parse(
  fs.readFileSync(path.resolve(__dirname, '../../src/_data/pq-monitor/git.json'), 'utf8')
);

test('renderSvg emits accessible title/desc, host switcher, badges, and zero inline styles', () => {
  const view = resolveViewState(GIT_JSON, { hostId: 'tangled' });
  const svg = renderSvg(view);
  assert.match(svg, /<title id="svg-title">/);
  assert.match(svg, /<desc id="svg-desc">/);
  assert.match(svg, /Tangled\.org/);
  assert.match(svg, /badge-noncompliant/);
  assert.match(svg, /badge-compliant/);
  assert.doesNotMatch(svg, /\sstyle=/i);
});
