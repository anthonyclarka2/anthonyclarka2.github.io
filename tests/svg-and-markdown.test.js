'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { SITE_DIR } = require('./helpers/site-dir');
const { createMarkdownEngine } = require(path.resolve(__dirname, '../src/_lib/markdown-engine.js'));
const {
  loadSvgFigure,
  renderVisualSvgFigure,
  toAccessibleHtml,
  expandSvgShortcodesInMarkdown,
} = require(path.resolve(__dirname, '../src/_lib/svg-figure.js'));

test('markdown-engine highlights code with CSS classes and zero inline style=', () => {
  const md = createMarkdownEngine();
  const html = md.render('```js\nconst x = 42;\n```\n\n[Link](https://example.com)');
  assert.match(html, /<pre class="code-block"><code class="hljs language-js">/);
  assert.match(html, /class="hljs-keyword"/);
  assert.doesNotMatch(html, /\sstyle\s*=/i);
  assert.match(html, /rel="noopener noreferrer"/);
});

test('loadSvgFigure rejects missing title, missing desc, and inline style/script', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'svg-test-'));
  try {
    fs.writeFileSync(path.join(tmpDir, 'no-title.svg'), '<svg><desc>Only desc</desc></svg>');
    assert.throws(() => loadSvgFigure('no-title', { diagramsDir: tmpDir }), /missing a non-empty <title>/);

    fs.writeFileSync(path.join(tmpDir, 'no-desc.svg'), '<svg><title>Only title</title></svg>');
    assert.throws(() => loadSvgFigure('no-desc', { diagramsDir: tmpDir }), /missing a non-empty <desc>/);

    fs.writeFileSync(
      path.join(tmpDir, 'bad-style.svg'),
      '<svg style="color:red"><title>T</title><desc>D</desc></svg>'
    );
    assert.throws(() => loadSvgFigure('bad-style', { diagramsDir: tmpDir }), /violates strict CSP/);

    fs.writeFileSync(
      path.join(tmpDir, 'bad-script.svg'),
      '<svg><title>T</title><desc>D</desc><script>alert(1)</script></svg>'
    );
    assert.throws(() => loadSvgFigure('bad-script', { diagramsDir: tmpDir }), /violates strict CSP/);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('svgFigure converts cleanly between visual SVG, accessible prose, and Markdown blockquote', () => {
  const visual = renderVisualSvgFigure('pipeline-flow', 'Pipeline overview');
  assert.match(visual, /<svg[^>]*role="img"/);
  assert.match(visual, /aria-labelledby="svg-title-pipeline-flow svg-desc-pipeline-flow"/);

  const accessible = toAccessibleHtml(visual);
  assert.doesNotMatch(accessible, /<svg[\s>]/i);
  assert.match(accessible, /Diagram: Single-source Eleventy build pipeline/);
  assert.match(accessible, /Pipeline overview/);

  const md = expandSvgShortcodesInMarkdown('Intro\n\n{% svgFigure "pipeline-flow", "Pipeline overview" %}\n');
  assert.match(md, /> \*\*Diagram — Single-source Eleventy build pipeline:\*\*/);
  assert.match(md, /> \*Caption:\* Pipeline overview/);
});

test('built article renders highlighted code, inline SVG, and accessible/Markdown equivalents', () => {
  const articleHtml = fs.readFileSync(
    path.join(SITE_DIR, 'articles/single-source-accessible-eleventy/index.html'),
    'utf8'
  );
  const articleAcc = fs.readFileSync(
    path.join(SITE_DIR, 'articles/single-source-accessible-eleventy/accessible.html'),
    'utf8'
  );
  const articleMd = fs.readFileSync(
    path.join(SITE_DIR, 'articles/single-source-accessible-eleventy/index.html.md'),
    'utf8'
  );

  assert.match(articleHtml, /<code class="hljs language-js">/);
  assert.match(articleHtml, /<svg[^>]*role="img"/);
  assert.doesNotMatch(articleAcc, /<svg[\s>]/i);
  assert.ok(articleAcc.includes('Single-source Eleventy build pipeline'));
  assert.ok(articleMd.includes('Diagram — Single-source Eleventy build pipeline'));
});
