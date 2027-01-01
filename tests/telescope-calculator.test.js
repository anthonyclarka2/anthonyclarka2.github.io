'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const { SITE_DIR } = require('./helpers/site-dir');

const CALC_HTML_PATH = path.resolve(SITE_DIR, 'telescope-calculator/index.html');
const CALC_CSS_PATH = path.resolve(SITE_DIR, 'telescope-calculator/calc.css');
const CALC_JS_PATH = path.resolve(SITE_DIR, 'telescope-calculator/calc.js');

// Exercise the published input handlers with a deadline even if a grid loop regresses.
function calculator() {
  const vm = require('node:vm');
  const fields = {};
  function element() {
    return {
      validity: {}, value: '', textContent: '',
      appendChild() {},
      addEventListener(type, fn) { this[type] = fn; },
      setAttribute(name, value) { this[name] = value; },
      removeAttribute(name) { delete this[name]; },
    };
  }
  const document = {
    ...element(),
    createElement: element,
    getElementById(id) { return (fields[id] ??= element()); },
  };
  const defaults = {
    dist: '1', 'dist-u': 'au', wl: '550', 'wl-u': 'nm', dia: '8', 'dia-u': 'm',
    ntel: '4', sep: '50', 'sep-u': 'm', criterion: '1.22', refsel: '0',
  };
  for (const [id, value] of Object.entries(defaults)) document.getElementById(id).value = value;
  document.getElementById('ifon').checked = true;
  const context = vm.createContext({ document, fields, setTimeout: (fn) => fn(), clearTimeout() {} });
  vm.runInContext(fs.readFileSync(CALC_JS_PATH, 'utf8'), context);
  document.DOMContentLoaded();
  return {
    fields,
    input(id, value) {
      fields[id].value = value;
      context.id = id;
      vm.runInContext('fields[id].input()', context, { timeout: 500 });
    },
  };
}

test('invalid lengths clear the plot, report an error and recover with or without a reference', () => {
  for (const ref of ['0', '4.5']) {
    const { fields, input } = calculator();
    input('refsel', ref);
    for (const [id, value] of [['wl', '0'], ['wl', '1e-320'], ['dist', '0'], ['dist', '1e308'], ['wl', '1e308']]) {
      input(id, value);
      assert.equal(fields.err.hidden, false, id + value);
      assert.match(fields.err.textContent, /positive|range/i);
      assert.doesNotMatch(fields['chart-plot'].innerHTML, /path|Infinity|NaN/);
      input(id, id === 'wl' ? '550' : '1');
      assert.equal(fields.err.hidden, true);
      assert.match(fields['chart-plot'].innerHTML, /chart-curve-single/);
    }
  }
});

test('distance units, reference distance and dish areas agree with the selected controls', () => {
  const { fields, input } = calculator();
  for (const [unit, label] of [['lm', 'light-min'], ['lh', 'light-hr'], ['au', 'AU']]) {
    input('dist-u', unit);
    assert.ok(fields['single-sub'].textContent.includes('at 1 ' + label));
    assert.ok(fields.announce.textContent.includes('(1 ' + label + ')'));
  }
  input('refsel', '4.5');
  assert.match(fields['chart-desc'].textContent, /Car 4\.5 m.*53\.65 Mm/);
  assert.match(fields.cards.innerHTML, /per dish.*50\.27.*array.*201\.1/i);
  input('ntel', '2');
  assert.match(fields.note.innerHTML, /100\.5 m²/);
  assert.match(fields.announce.textContent, /100\.5 m²/);
  fields.ifon.checked = false;
  input('ifon', 'off');
  assert.doesNotMatch(fields.cards.innerHTML, /100\.5/);
});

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
  assert.equal(decadeLabel(-6), '1 µm');
  assert.equal(decadeLabel(-9), '1 nm');
  assert.equal(decadeLabel(-12), '1 pm');
});
