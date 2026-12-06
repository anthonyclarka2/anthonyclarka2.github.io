'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

const { SITE_DIR } = require('./helpers/site-dir');

const THEME_JS_PATH = path.resolve(SITE_DIR, 'assets/theme.js');
const SITE_JS_PATH = path.resolve(SITE_DIR, 'assets/site.js');

test('resolveInitialPreferences honors query params, saved settings, and prefers-contrast', () => {
  const { resolveInitialPreferences } = require(THEME_JS_PATH);

  // Query param ?view=accessible overrides saved visual preference so shared links work deterministically.
  assert.deepEqual(
    resolveInitialPreferences({
      search: '?view=accessible',
      savedTheme: 'dark',
      savedA11y: 'visual',
      prefersContrast: false,
    }),
    { theme: 'dark', a11yMode: 'accessible' }
  );

  // Query param ?view=visual overrides saved accessible preference.
  assert.deepEqual(
    resolveInitialPreferences({
      search: '?view=visual',
      savedTheme: 'light',
      savedA11y: 'accessible',
      prefersContrast: true,
    }),
    { theme: 'light', a11yMode: 'visual' }
  );

  // When no query or saved a11y preference exists, prefers-contrast: more activates accessible mode.
  assert.deepEqual(
    resolveInitialPreferences({
      search: '',
      savedTheme: null,
      savedA11y: null,
      prefersContrast: true,
    }),
    { theme: 'auto', a11yMode: 'accessible' }
  );

  // Invalid or missing savedTheme falls back cleanly to auto.
  assert.deepEqual(
    resolveInitialPreferences({
      search: '',
      savedTheme: 'neon-purple',
      savedA11y: null,
      prefersContrast: false,
    }),
    { theme: 'auto', a11yMode: 'visual' }
  );
});

test('nextThemeMode cycles auto -> light -> dark -> auto and formatRepoStatus formats readout', () => {
  const { nextThemeMode, formatRepoStatus } = require(SITE_JS_PATH);

  assert.equal(nextThemeMode('auto'), 'light');
  assert.equal(nextThemeMode('light'), 'dark');
  assert.equal(nextThemeMode('dark'), 'auto');
  assert.equal(nextThemeMode('unknown'), 'auto');

  const line = formatRepoStatus('keytog', 'Rust', 'https://github.com/anthonyclarka2/keytog');
  assert.equal(line, 'github.com/anthonyclarka2/keytog — Rust');

  const tangledLine = formatRepoStatus('getael', 'Rust', 'https://tangled.org/zip.mu.social/getael');
  assert.equal(tangledLine, 'tangled.org/zip.mu.social/getael — Rust');
});

const fs = require('node:fs');

const INDEX_HTML_PATH = path.resolve(SITE_DIR, 'index.html');
const ACCESSIBLE_HTML_PATH = path.resolve(SITE_DIR, 'accessible.html');
const SITE_CSS_PATH = path.resolve(SITE_DIR, 'assets/site.css');

test('docs/index.html and docs/accessible.html enforce strict CSP with zero inline styles or scripts', () => {
  const indexHtml = fs.readFileSync(INDEX_HTML_PATH, 'utf8');
  const accessibleHtml = fs.readFileSync(ACCESSIBLE_HTML_PATH, 'utf8');

  assert.match(
    indexHtml,
    /<meta http-equiv="Content-Security-Policy"[^>]*default-src 'none'[^>]*script-src 'self'[^>]*style-src 'self'/
  );
  assert.doesNotMatch(indexHtml, /unsafe-inline/);
  assert.doesNotMatch(indexHtml, /\sstyle\s*=/i);
  assert.doesNotMatch(indexHtml, /<script(?![^>]*\bsrc=)[^>]*>/i);

  assert.match(
    accessibleHtml,
    /<meta http-equiv="Content-Security-Policy"[^>]*default-src 'none'[^>]*script-src 'none'[^>]*style-src 'self'/
  );
  assert.doesNotMatch(accessibleHtml, /unsafe-inline/);
  assert.doesNotMatch(accessibleHtml, /\sstyle\s*=/i);
  assert.doesNotMatch(accessibleHtml, /<script[\s>]/i);
});

test('both pages provide semantic landmarks, skip links, accessible SVGs, and safe external links', () => {
  const indexHtml = fs.readFileSync(INDEX_HTML_PATH, 'utf8');
  const accessibleHtml = fs.readFileSync(ACCESSIBLE_HTML_PATH, 'utf8');

  for (const html of [indexHtml, accessibleHtml]) {
    assert.equal((html.match(/<h1[\s>]/g) || []).length, 1);
    assert.match(html, /<h1[^>]*>Anthony Clark<\/h1>/);
    assert.match(html, /<header[\s>]/);
    assert.match(html, /<nav[\s>]/);
    assert.match(html, /<main[^>]*id="main-content"/);
    assert.match(html, /<footer[\s>]/);
    assert.match(html, /href="#main-content"/);

    // Every external https link must include rel="noopener noreferrer".
    const extLinks = html.match(/<a\s+[^>]*href="https:\/\/[^"]+"[^>]*>/g) || [];
    assert.equal(extLinks.length, 8);
    for (const tag of extLinks) {
      assert.match(tag, /rel="noopener noreferrer"/);
    }
  }

  assert.match(indexHtml, /href="\.\/accessible\.html"/);
  assert.match(indexHtml, /id="theme-toggle"/);
  assert.match(indexHtml, /id="a11y-toggle"[^>]*aria-pressed="false"/);
  assert.match(indexHtml, /id="oss-status"[^>]*aria-live="polite"/);
  assert.match(accessibleHtml, /href="\.\/index\.html"/);

  // Decorative SVGs must be hidden from screen readers.
  const svgs = indexHtml.match(/<svg\b[^>]*>/g) || [];
  assert.ok(svgs.length > 0);
  for (const svgTag of svgs) {
    assert.match(svgTag, /aria-hidden="true"/);
  }
});

test('both pages share exact required content and exclude unbuilt or removed items', () => {
  const indexHtml = fs.readFileSync(INDEX_HTML_PATH, 'utf8');
  const accessibleHtml = fs.readFileSync(ACCESSIBLE_HTML_PATH, 'utf8');

  const requiredStrings = [
    'Anthony Clark',
    "Hello, I'm Anthony. I'm a Sysadmin and DevOps engineer who codes, and I'm based in Hampshire in the UK. I'm currently exploring LLMs and building all the ideas I've had over the years. I'm looking for work, let's connect!",
    'https://github.com/anthonyclarka2',
    'mailto:anthonyclarka2@gmail.com',
    'https://bsky.app/profile/zip.mu.social',
    'https://www.linkedin.com/in/anthonyclarka2/',
    'https://sifa.id/p/zip.mu.social',
    './telescope-calculator/',
    './pq-monitor/',
    'https://github.com/anthonyclarka2/keytog',
    'https://github.com/anthonyclarka2/sothspell',
    'https://github.com/anthonyclarka2/example-phase-workflow',
    'https://tangled.org/zip.mu.social/getael',
  ];

  const forbiddenPatterns = [
    /neutral warm/i,
    /Hampshire,\s*UK\s*·\s*Accessible/i,
    /docs\.j7k6\.org/i,
    /emacsnavsheet/i,
    /slide-rule/i,
    /slide rule/i,
    /pq-git/i,
    /PQ tracker/i,
  ];

  assert.match(
    indexHtml,
    /<h1 class="about-title">Anthony Clark<\/h1>\s*<div class="rb-rule" aria-hidden="true"><\/div>\s*<p class="about-bio">/
  );

  for (const html of [indexHtml, accessibleHtml]) {
    for (const expected of requiredStrings) {
      assert.ok(html.includes(expected), `Expected "${expected}" to appear in page`);
    }
    for (const forbidden of forbiddenPatterns) {
      assert.doesNotMatch(html, forbidden);
    }
  }
});

test('docs/assets/site.css supports auto light/dark, low-vision mode, reduced-motion, and forced-colors', () => {
  const css = fs.readFileSync(SITE_CSS_PATH, 'utf8');

  assert.match(css, /color-scheme:\s*light dark/);
  assert.match(css, /light-dark\(/);
  assert.match(css, /\[data-a11y-mode="accessible"\]/);
  assert.match(css, /\.plain-accessible/);
  assert.match(css, /@media\s*\(prefers-reduced-motion:\s*reduce\)/);
  assert.match(css, /@media\s*\(forced-colors:\s*active\)/);
});
