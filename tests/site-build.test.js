'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');

const { SITE_DIR } = require('./helpers/site-dir');
const REPO_ROOT = path.resolve(__dirname, '..');

function walkFiles(dir, base = dir) {
  const results = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkFiles(fullPath, base));
    } else {
      results.push(path.relative(base, fullPath).split(path.sep).join('/'));
    }
  }
  return results.sort();
}

test('built _site/ contains only allowlisted publishable files and no source leaks', () => {
  const files = walkFiles(SITE_DIR);
  assert.deepEqual(files, [
    '.well-known/site.standard.publication',
    'CNAME',
    'accessible.html',
    'articles/accessible.html',
    'articles/index.html',
    'articles/index.html.md',
    'articles/single-source-accessible-eleventy/accessible.html',
    'articles/single-source-accessible-eleventy/index.html',
    'articles/single-source-accessible-eleventy/index.html.md',
    'assets/site.css',
    'assets/site.js',
    'assets/theme.js',
    'docs/site/accessible.html',
    'docs/site/authoring/accessible.html',
    'docs/site/authoring/index.html',
    'docs/site/authoring/index.html.md',
    'docs/site/index.html',
    'docs/site/index.html.md',
    'index.html',
    'index.html.md',
    'llms-full.txt',
    'llms.txt',
    'pq-monitor/accessible.html',
    'pq-monitor/check-pq.sh',
    'pq-monitor/git-accessible.js',
    'pq-monitor/git-diagram.js',
    'pq-monitor/git-model.js',
    'pq-monitor/index.html',
    'pq-monitor/index.html.md',
    'pq-monitor/monitor.css',
    'pq-monitor/monitor.js',
    'pq-monitor/status-data.js',
    'projects/accessible.html',
    'projects/example-phase-workflow/accessible.html',
    'projects/example-phase-workflow/index.html',
    'projects/example-phase-workflow/index.html.md',
    'projects/getael/accessible.html',
    'projects/getael/index.html',
    'projects/getael/index.html.md',
    'projects/index.html',
    'projects/index.html.md',
    'projects/keytog/accessible.html',
    'projects/keytog/index.html',
    'projects/keytog/index.html.md',
    'projects/sothspell/accessible.html',
    'projects/sothspell/index.html',
    'projects/sothspell/index.html.md',
    'slide-rule/accessible.html',
    'slide-rule/app.js',
    'slide-rule/camera.js',
    'slide-rule/challenge.js',
    'slide-rule/geometry.js',
    'slide-rule/index.html',
    'slide-rule/index.html.md',
    'slide-rule/parser.js',
    'slide-rule/plan.js',
    'slide-rule/render.js',
    'slide-rule/rule669.js',
    'slide-rule/slide-rule.css',
    'slide-rule/tutorial/accessible.html',
    'slide-rule/tutorial/index.html',
    'slide-rule/tutorial/index.html.md',
    'slide-rule/tutorial/tutorial.css',
    'slide-rule/tutorial/tutorial.js',
    'slide-rule/tween.js',
    'telescope-calculator/accessible.html',
    'telescope-calculator/calc.css',
    'telescope-calculator/calc.js',
    'telescope-calculator/index.html',
    'telescope-calculator/index.html.md',
  ]);
});

test('legacy committed docs/ directory has been retired', () => {
  assert.equal(fs.existsSync(path.join(REPO_ROOT, 'docs')), false);
});

test('every generated HTML page enforces strict CSP and advertises its Markdown companion', () => {
  const htmlFiles = walkFiles(SITE_DIR).filter((file) => file.endsWith('.html'));
  assert.ok(htmlFiles.length >= 4);

  for (const relPath of htmlFiles) {
    const html = fs.readFileSync(path.join(SITE_DIR, relPath), 'utf8');
    const cspMatch = html.match(/<meta http-equiv="Content-Security-Policy"[^>]*>/);
    assert.ok(cspMatch, `${relPath} missing CSP meta tag`);
    assert.match(
      cspMatch[0],
      /default-src 'none'[^>]*style-src 'self'/,
      `${relPath} missing strict CSP`
    );
    assert.doesNotMatch(cspMatch[0], /unsafe-inline/, `${relPath} CSP must not allow unsafe-inline`);
    assert.doesNotMatch(html, /\sstyle\s*=/i, `${relPath} must not contain inline style=`);
    assert.doesNotMatch(html, /<script(?![^>]*\bsrc=)[^>]*>/i, `${relPath} must not contain inline <script>`);
    assert.match(
      html,
      /<link rel="alternate" type="text\/markdown" href="\.\/index\.html\.md">/,
      `${relPath} missing Markdown alternate link`
    );
  }
});

test('every accessible.html is zero-JS, semantic, and paired with index.html and index.html.md', () => {
  const files = new Set(walkFiles(SITE_DIR));
  const accessibleFiles = [...files].filter((file) => path.basename(file) === 'accessible.html');
  assert.ok(accessibleFiles.length >= 2);

  for (const relPath of accessibleFiles) {
    const dir = path.dirname(relPath);
    const prefix = dir === '.' ? '' : `${dir}/`;
    assert.ok(files.has(`${prefix}index.html`), `Missing ${prefix}index.html`);
    assert.ok(files.has(`${prefix}index.html.md`), `Missing ${prefix}index.html.md`);

    const html = fs.readFileSync(path.join(SITE_DIR, relPath), 'utf8');
    assert.match(html, /script-src 'none'/);
    assert.doesNotMatch(html, /<script[\s>]/i);
    assert.equal((html.match(/<h1[\s>]/g) || []).length, 1);
    assert.match(html, /<main[^>]*id="main-content"/);
  }
});

test('download instructions pin source, verify the shipped checksum and separate execution', () => {
  const script = path.join(SITE_DIR, 'pq-monitor/check-pq.sh');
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

test('each plain tool link identifies its own overview', () => {
  const home = fs.readFileSync(path.join(SITE_DIR, 'accessible.html'), 'utf8').replaceAll('&amp;', '&');
  const { tools } = require('../src/_data/landing.json');
  for (const tool of tools) {
    const row = home.split('<li>').find((li) => li.includes('href="' + tool.href + '"'));
    assert.ok(row?.includes('href="' + tool.href + 'accessible.html"'), tool.title);
    assert.ok(row.includes('aria-label="Accessible overview for ' + tool.title + '"'));
  }
});

test('local links, fragments, companion pairs and plain home destinations resolve', () => {
  const files = new Set(walkFiles(SITE_DIR));
  for (const file of files) {
    if (!file.endsWith('.html')) continue;
    const html = fs.readFileSync(path.join(SITE_DIR, file), 'utf8');
    const base = new URL(file, 'https://www.jarvisclark.com/');
    const footer = html.match(/<footer\b[^>]*>[\s\S]*?<a href="([^"]+)"/);
    const twin = file.endsWith('accessible.html') ? 'index.html' : 'accessible.html';
    const target = new URL(footer[1], base).pathname.replace(/\/$/, '/index.html');
    assert.equal(target, new URL(twin, base).pathname, file);
    for (const [, href, text] of html.matchAll(/<a\b[^>]*\bhref="([^"]+)"[^>]*>([\s\S]*?)<\/a>/g)) {
      const url = new URL(href, base);
      if (url.origin !== base.origin) continue;
      const dest = url.pathname.slice(1) + (url.pathname.endsWith('/') ? 'index.html' : '');
      assert.ok(files.has(dest), file + ' -> ' + dest);
      if (url.hash) {
        const id = decodeURIComponent(url.hash.slice(1));
        assert.ok(fs.readFileSync(path.join(SITE_DIR, dest), 'utf8').includes('id="' + id + '"'), href);
      }
      if (/^(Accessible home|Plain home|Return to accessible home)$/i.test(text.trim())) {
        assert.equal(dest, 'accessible.html', file);
      }
    }
  }
});

test('pq-monitor enforces connect-src none and zero runtime fetch() and includes all 5 domains', () => {
  const html = fs.readFileSync(path.join(SITE_DIR, 'pq-monitor/index.html'), 'utf8').replaceAll('&amp;', '&');
  assert.match(html, /connect-src 'none'/);
  const monitorJs = fs.readFileSync(path.join(SITE_DIR, 'pq-monitor/monitor.js'), 'utf8');
  assert.doesNotMatch(monitorJs, /\bfetch\s*\(/);

  const accHtml = fs.readFileSync(path.join(SITE_DIR, 'pq-monitor/accessible.html'), 'utf8').replaceAll('&amp;', '&');
  const md = fs.readFileSync(path.join(SITE_DIR, 'pq-monitor/index.html.md'), 'utf8');
  const dataJs = fs.readFileSync(path.join(SITE_DIR, 'pq-monitor/status-data.js'), 'utf8');
  for (const report of [accHtml, md, dataJs]) {
    for (const row of require('../src/_data/pqMonitor.js')().domains.email.domains) {
      assert.ok(report.includes(row.labels.dmarc), 'missing DMARC policy for ' + row.domain);
    }
  }
  for (const domainTitle of ['Git, SSH & YubiKey', 'TLS / HTTPS', 'DNS', 'Email', 'Messaging & VPNs']) {
    assert.ok(html.includes(domainTitle), `index.html missing ${domainTitle}`);
    assert.ok(accHtml.includes(domainTitle), `accessible.html missing ${domainTitle}`);
    assert.ok(md.includes(domainTitle), `index.html.md missing ${domainTitle}`);
    assert.ok(dataJs.includes(domainTitle), `status-data.js missing ${domainTitle}`);
  }
  for (const winTab of ['01 · Monitor Domains', '02 · Remote Host & Architecture', '04 · Check Results']) {
    assert.ok(html.includes(winTab), `index.html missing bento tab "${winTab}"`);
  }
  for (const iconId of ['#ic-key', '#ic-lock', '#ic-nodes', '#ic-comms', '#ic-shield']) {
    assert.ok(html.includes(iconId), `index.html missing icon ${iconId}`);
  }
});

test('telescope calculator accessible overview and Markdown include formulas, controls, and safe links', () => {
  const accHtml = fs.readFileSync(path.join(SITE_DIR, 'telescope-calculator/accessible.html'), 'utf8');
  const md = fs.readFileSync(path.join(SITE_DIR, 'telescope-calculator/index.html.md'), 'utf8');

  for (const content of [accHtml, md]) {
    assert.ok(content.includes('Interplanetary Telescope Resolution Calculator'));
    assert.ok(content.includes('θ = k · λ / D'));
    assert.ok(content.includes('B = (N − 1) · s'));
    assert.ok(content.includes('Aperture diameter D'));
  }

  assert.match(accHtml, /href="\.\/index\.html"/);
  assert.match(accHtml, /href="\.\.\/accessible\.html"/);
  const extLinks = accHtml.match(/<a\s+[^>]*href="https:\/\/[^"]+"[^>]*>/g) || [];
  assert.ok(extLinks.length >= 4);
  for (const tag of extLinks) {
    assert.match(tag, /rel="noopener noreferrer"/);
  }
});

test('/llms.txt and /llms-full.txt index valid Markdown pages and full content', () => {
  const llmsTxt = fs.readFileSync(path.join(SITE_DIR, 'llms.txt'), 'utf8');
  const llmsFull = fs.readFileSync(path.join(SITE_DIR, 'llms-full.txt'), 'utf8');

  assert.match(llmsTxt, /^# jarvisclark\.com/m);
  assert.match(llmsTxt, /^## Home/m);
  assert.match(llmsTxt, /^## Projects/m);
  assert.match(llmsTxt, /^## Documentation/m);
  assert.match(llmsTxt, /^## Articles/m);
  assert.match(llmsTxt, /^## Tools/m);
  assert.ok(llmsTxt.includes('https://www.jarvisclark.com/index.html.md'));
  assert.ok(llmsTxt.includes('https://www.jarvisclark.com/projects/keytog/index.html.md'));
  assert.ok(llmsTxt.includes('https://www.jarvisclark.com/docs/site/index.html.md'));
  assert.ok(llmsTxt.includes('https://www.jarvisclark.com/articles/single-source-accessible-eleventy/index.html.md'));
  assert.ok(llmsTxt.includes('https://www.jarvisclark.com/telescope-calculator/index.html.md'));

  const urls = llmsTxt.match(/https:\/\/www\.jarvisclark\.com\/[^\s)]+/g) || [];
  assert.ok(urls.length >= 2);
  for (const url of urls) {
    const rel = url.replace('https://www.jarvisclark.com/', '');
    assert.ok(fs.existsSync(path.join(SITE_DIR, rel)), `llms.txt target missing: ${rel}`);
  }

  assert.ok(llmsFull.includes('Anthony Clark'));
  assert.ok(llmsFull.includes('Interplanetary Telescope Resolution Calculator'));
  assert.ok(llmsFull.includes('θ = k · λ / D'));
});

test('src/_lib/markdown.js renders deterministic Markdown and llms index outputs', () => {
  const {
    renderLandingMarkdown,
    renderToolMarkdown,
    renderLlmsTxt,
    renderLlmsFullTxt,
  } = require(path.join(REPO_ROOT, 'src/_lib/markdown.js'));

  const site = { domain: 'jarvisclark.com', url: 'https://www.jarvisclark.com', location: 'Hampshire, UK' };
  const md = renderLandingMarkdown(
    {
      about: { name: 'Anthony Clark', bio: 'Sysadmin and DevOps engineer.' },
      tools: [{ title: 'Telescope Calc', description: 'Optics.', href: './telescope-calculator/' }],
      projects: [{ name: 'keytog', language: 'Rust', href: 'https://github.com/anthonyclarka2/keytog', description: 'Keybase in Rust.' }],
      contacts: [{ label: 'GitHub', sub: '· @anthonyclarka2', href: 'https://github.com/anthonyclarka2' }],
    },
    site
  );
  assert.match(md, /^# Anthony Clark/m);
  assert.ok(md.includes('https://www.jarvisclark.com/telescope-calculator/'));
  assert.ok(md.includes('[keytog](https://github.com/anthonyclarka2/keytog) (Rust)'));

  const toolMd = renderToolMarkdown(
    {
      slug: 'calc',
      title: 'Calc',
      description: 'Desc.',
      controls: [{ section: 'Target', items: ['Distance'] }],
      formulas: [{ eq: 'a = b', note: 'Simple.' }],
      references: [{ title: 'Wiki', href: 'https://example.com' }],
    },
    site
  );
  assert.match(toolMd, /^# Calc/m);
  assert.ok(toolMd.includes('`a = b`'));

  const llms = renderLlmsTxt(site, [{ title: 'Home', path: '/index.html.md', description: 'Bio.' }]);
  assert.ok(llms.includes('- [Home](https://www.jarvisclark.com/index.html.md): Bio.'));

  const full = renderLlmsFullTxt(site, [md, toolMd]);
  assert.ok(full.includes('\n---\n'));
});

test('pages.yml separates build-pages from deploy and scopes artifact name per run_attempt', () => {
  const workflow = fs.readFileSync(path.join(REPO_ROOT, '.github/workflows/pages.yml'), 'utf8');

  assert.match(workflow, /^\s*workflow_dispatch:/m);
  assert.match(workflow, /^\s*build-pages:/m);
  assert.match(workflow, /^\s*deploy:\s*\n[\s\S]*?needs:\s*build-pages/m);
  assert.match(workflow, /github-pages-\$\{\{\s*github\.run_attempt\s*\}\}/);
  assert.match(workflow, /uses:\s*actions\/upload-pages-artifact@v5[\s\S]*?path:\s*_site/);
  assert.match(workflow, /include-hidden-files:\s*true/);
  assert.match(
    workflow,
    /uses:\s*actions\/deploy-pages@v5[\s\S]*?artifact_name:\s*\$\{\{\s*needs\.build-pages\.outputs\.artifact_name\s*\}\}/
  );
});
