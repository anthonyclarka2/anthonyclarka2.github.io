'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const { SITE_DIR } = require('./helpers/site-dir');

const CALC_HTML_PATH = path.resolve(SITE_DIR, 'telescope-calculator/index.html');
const CALC_CSS_PATH = path.resolve(SITE_DIR, 'telescope-calculator/calc.css');
const CALC_JS_PATH = path.resolve(SITE_DIR, 'telescope-calculator/calc.js');

test('telescope calculator index.html enforces strict CSP and zero inline styles or scripts', () => {
  const html = fs.readFileSync(CALC_HTML_PATH, 'utf8');

  assert.match(
    html,
    /<meta http-equiv="Content-Security-Policy"[^>]*default-src 'none'[^>]*script-src 'self'[^>]*style-src 'self'/
  );
  assert.doesNotMatch(html, /unsafe-inline/);
  assert.doesNotMatch(html, /\sstyle\s*=/i);
  assert.doesNotMatch(html, /<script(?![^>]*\bsrc=)[^>]*>/i);
});

test('telescope calculator reuses landing page shell, theme/a11y controls, and Wayfinder windows', () => {
  const html = fs.readFileSync(CALC_HTML_PATH, 'utf8');

  assert.match(html, /src="\.\.\/assets\/theme\.js"/);
  assert.match(html, /href="\.\.\/assets\/site\.css"/);
  assert.match(html, /src="\.\.\/assets\/site\.js"/);
  assert.match(html, /href="calc\.css"/);
  assert.match(html, /src="calc\.js"/);

  assert.match(html, /class="topbar"/);
  assert.match(html, /href="\.\.\/"/);
  assert.match(html, /href="\.\.\/accessible\.html"/);
  assert.match(html, /id="theme-toggle"/);
  assert.match(html, /id="a11y-toggle"[^>]*aria-pressed="false"/);
  assert.match(html, /class="win-tab /);
  assert.match(html, /class="win-card"/);

  const extLinks = html.match(/<a\s+[^>]*href="https:\/\/[^"]+"[^>]*>/g) || [];
  assert.ok(extLinks.length >= 5);
  for (const tag of extLinks) {
    assert.match(tag, /rel="noopener noreferrer"/);
  }
});

test('telescope calculator preserves accessibility landmarks, IDs, and live regions', () => {
  const html = fs.readFileSync(CALC_HTML_PATH, 'utf8');

  assert.equal((html.match(/<h1[\s>]/g) || []).length, 1);
  assert.match(html, /href="#results"/);
  assert.match(html, /id="err"[^>]*role="alert"/);
  assert.match(html, /id="announce"[^>]*role="status"[^>]*aria-live="polite"/);
  assert.match(html, /id="chart"[^>]*role="img"/);
  assert.match(html, /id="chart-title"/);
  assert.match(html, /id="chart-desc"/);
  assert.match(html, /id="chart-plot"/);

  for (const id of ['dist', 'dist-u', 'wl', 'wl-u', 'criterion', 'dia', 'dia-u', 'ifon', 'ntel', 'sep', 'sep-u', 'refsel']) {
    assert.match(html, new RegExp('id="' + id + '"'));
  }
});

test('calc.css defines light-dark chart tokens and accessible overrides; calc.js avoids inline style mutations', () => {
  const css = fs.readFileSync(CALC_CSS_PATH, 'utf8');
  const js = fs.readFileSync(CALC_JS_PATH, 'utf8');

  assert.match(css, /--chart-bg:\s*light-dark\(/);
  assert.match(css, /\.chart-bg\b/);
  assert.match(css, /\.chart-curve-single\b/);
  assert.match(css, /\.chart-curve-array\b/);
  assert.match(css, /\[data-a11y-mode="accessible"\]/);

  assert.doesNotMatch(js, /#0e1116/);
  assert.doesNotMatch(js, /\.style\.display\b/);
});

test('computeResolution, fmtLen, sig, and decadeLabel compute exact Rayleigh values', () => {
  const { computeResolution, fmtLen, sig, decadeLabel } = require(CALC_JS_PATH);

  const AU = 1.495978707e11;
  const res = computeResolution({
    d: AU,
    lam: 550e-9,
    D: 8,
    k: 1.22,
    on: true,
    n: 4,
    s: 50,
  });

  const expectedTh1 = (1.22 * 550e-9) / 8;
  assert.ok(Math.abs(res.th1 - expectedTh1) < 1e-18);
  assert.ok(Math.abs(res.sz1 - expectedTh1 * AU) < 1e-6);
  assert.equal(res.B, 150);
  assert.ok(Math.abs(res.sz1 / res.sz2 - 18.75) < 1e-9);

  assert.equal(sig(18.75, 4), '18.75');
  assert.equal(fmtLen(1500), '1.5 km');
  assert.equal(decadeLabel(3), '1 km');
});
