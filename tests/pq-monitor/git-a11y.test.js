'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { resolveViewState } = require('../../src/tools/pq-monitor/git-model.js');
const { renderAccessibleFlow, formatHostAnnouncement } = require('../../src/tools/pq-monitor/git-accessible.js');

const GIT_JSON = JSON.parse(
  fs.readFileSync(path.resolve(__dirname, '../../src/_data/pq-monitor/git.json'), 'utf8')
);

test('renderAccessibleFlow outputs linearized ordered list with explicit status text', () => {
  const view = resolveViewState(GIT_JSON, { hostId: 'github' });
  const html = renderAccessibleFlow(view);
  assert.match(html, /<ol class="a11y-flow-list">/);
  assert.match(html, /Step 1/);
  assert.match(html, /Step 8/);
  assert.match(html, /Not compliant/);
  assert.match(html, /Compliant/);
  assert.match(formatHostAnnouncement(view), /GitHub/);
});
