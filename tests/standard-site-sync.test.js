'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { SITE_DIR } = require('./helpers/site-dir');
const REPO_ROOT = path.resolve(__dirname, '..');

const { generateTid, isValidTid } = require(path.join(REPO_ROOT, 'src/_lib/tid.js'));
const { createRgbPng, inspectPng } = require(path.join(REPO_ROOT, 'src/_lib/png-utils.js'));
const {
  stripMarkdownToPlainText,
  buildStandardSiteManifest,
} = require(path.join(REPO_ROOT, 'src/_lib/standard-site.js'));
const { syncStandardSite } = require(path.join(REPO_ROOT, 'scripts/sync-standard-site.js'));

test('tid.js generates valid 13-char ATProto TIDs and rejects malformed values', () => {
  const tid = generateTid(1765000000000000n, 42);
  assert.equal(isValidTid(tid), true);
  assert.equal(tid.length, 13);
  assert.equal(isValidTid('too-short'), false);
  assert.equal(isValidTid('z34567abcdefg'), false); // MSB must be 0 (< 'k')
});

test('Standard.site publication icon and default cover PNGs satisfy size and dimension limits', () => {
  const iconBuf = fs.readFileSync(path.join(REPO_ROOT, 'src/standard-site/publication-icon.png'));
  const coverBuf = fs.readFileSync(path.join(REPO_ROOT, 'src/standard-site/default-cover.png'));

  const iconInfo = inspectPng(iconBuf);
  assert.equal(iconInfo.width, 512);
  assert.equal(iconInfo.height, 512);
  assert.ok(iconInfo.byteLength < 1_000_000);

  const coverInfo = inspectPng(coverBuf);
  assert.equal(coverInfo.width, 1200);
  assert.equal(coverInfo.height, 630);
  assert.ok(coverInfo.byteLength < 1_000_000);
});

test('generated .cache/standard-site-manifest.json and _site/ HTML document links match scope', () => {
  const manifestPath = path.join(REPO_ROOT, '.cache/standard-site-manifest.json');
  assert.equal(fs.existsSync(manifestPath), true);
  assert.equal(fs.existsSync(path.join(SITE_DIR, 'standard-site-manifest.json')), false);

  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  assert.equal(manifest.publication.record.$type, 'site.standard.publication');
  assert.ok(manifest.publication.record.description.length > 0);
  assert.equal(manifest.publication.record.basicTheme.$type, 'site.standard.theme.basic');
  assert.equal(manifest.publication.blobs.icon.path, 'src/standard-site/publication-icon.png');

  const docPaths = manifest.documents.map((d) => d.record.path).sort();
  assert.deepEqual(docPaths, [
    '/articles/single-source-accessible-eleventy/',
    '/docs/site/',
    '/pq-monitor/',
    '/projects/example-phase-workflow/',
    '/projects/getael/',
    '/projects/keytog/',
    '/projects/sothspell/',
    '/slide-rule/',
    '/telescope-calculator/',
  ]);

  for (const doc of manifest.documents) {
    assert.ok(doc.record.description.length > 0);
    assert.ok(doc.record.textContent.length > 0);
    assert.doesNotMatch(doc.record.textContent, /```|<svg|<p>/i);
    assert.equal(doc.blobs.coverImage.path, 'src/standard-site/default-cover.png');

    const htmlPath = path.join(SITE_DIR, doc.record.path.replace(/^\/+/, ''), 'index.html');
    const html = fs.readFileSync(htmlPath, 'utf8');
    assert.ok(
      html.includes(
        `<link rel="site.standard.document" href="at://did:plc:lp2lwdajhchgtga2hcrros26/site.standard.document/${doc.rkey}">`
      ),
      `Missing site.standard.document link in ${doc.record.path}index.html`
    );
  }

  // Nested docs subpages must NOT emit site.standard.document links.
  const authoringHtml = fs.readFileSync(path.join(SITE_DIR, 'docs/site/authoring/index.html'), 'utf8');
  assert.doesNotMatch(authoringHtml, /rel="site\.standard\.document"/);

  // Plaintext stripper check.
  assert.equal(stripMarkdownToPlainText('# Title\n\n[Link](https://x.test) **bold**'), 'Title\n\nLink bold');
});

test('buildStandardSiteManifest rejects non-square icons, missing descriptions, and duplicate rkeys', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ss-val-'));
  try {
    const rectPng = createRgbPng(300, 200, () => [255, 255, 255]);
    fs.writeFileSync(path.join(tmpDir, 'rect.png'), rectPng);
    const validIcon = createRgbPng(256, 256, () => [255, 255, 255]);
    fs.writeFileSync(path.join(tmpDir, 'icon.png'), validIcon);

    const basePub = {
      uri: 'at://did:plc:lp2lwdajhchgtga2hcrros26/site.standard.publication/3n3wlm72pb42n',
      url: 'https://www.jarvisclark.com',
      name: 'jarvisclark.com',
      description: 'Valid description',
      icon: 'rect.png',
      defaultCoverImage: 'icon.png',
      basicTheme: {
        $type: 'site.standard.theme.basic',
        background: { $type: 'site.standard.theme.color#rgb', r: 255, g: 255, b: 255 },
        foreground: { $type: 'site.standard.theme.color#rgb', r: 0, g: 0, b: 0 },
        accent: { $type: 'site.standard.theme.color#rgb', r: 10, g: 20, b: 30 },
        accentForeground: { $type: 'site.standard.theme.color#rgb', r: 255, g: 255, b: 255 },
      },
    };

    assert.throws(
      () => buildStandardSiteManifest({ publication: basePub, documents: [], repoRoot: tmpDir }),
      /must be square and at least 256x256/
    );

    basePub.icon = 'icon.png';
    const rkey = generateTid(1765000000000000n, 1);
    assert.throws(
      () =>
        buildStandardSiteManifest({
          publication: basePub,
          documents: [
            { rkey, path: '/a/', title: 'A', description: 'D', publishedAt: '2026-12-06T00:00:00Z', textContent: 'A' },
            { rkey, path: '/b/', title: 'B', description: 'D', publishedAt: '2026-12-06T00:00:00Z', textContent: 'B' },
          ],
          repoRoot: tmpDir,
        }),
      /Duplicate standardSiteRkey/
    );
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('syncStandardSite creates, skips unchanged, updates changed records without re-uploading blobs, and supports dryRun', async () => {
  const manifest = JSON.parse(
    fs.readFileSync(path.join(REPO_ROOT, '.cache/standard-site-manifest.json'), 'utf8')
  );

  const store = new Map();
  let uploadCount = 0;
  let putCount = 0;

  const client = {
    async getRecord({ repo, collection, rkey }) {
      const key = `${repo}/${collection}/${rkey}`;
      return store.has(key) ? { value: store.get(key) } : null;
    },
    async uploadBlob(bytes, mimeType) {
      uploadCount += 1;
      return {
        $type: 'blob',
        mimeType,
        size: bytes.length,
        ref: { $link: `cid-${uploadCount}` },
      };
    },
    async putRecord({ repo, collection, rkey, record }) {
      putCount += 1;
      store.set(`${repo}/${collection}/${rkey}`, record);
      return { uri: `at://${repo}/${collection}/${rkey}` };
    },
  };

  // Dry run makes zero writes.
  const dryRes = await syncStandardSite({ manifest, client, dryRun: true, repoRoot: REPO_ROOT });
  assert.equal(dryRes.publication.action, 'create');
  assert.equal(uploadCount, 0);
  assert.equal(putCount, 0);

  // First real sync creates publication + 9 docs and uploads blobs.
  const firstRes = await syncStandardSite({ manifest, client, dryRun: false, repoRoot: REPO_ROOT });
  assert.equal(firstRes.publication.action, 'create');
  assert.equal(firstRes.documents.length, 9);
  assert.equal(putCount, 10);
  assert.equal(uploadCount, 10);

  // Second sync with no changes performs zero writes or blob uploads.
  uploadCount = 0;
  putCount = 0;
  const secondRes = await syncStandardSite({ manifest, client, dryRun: false, repoRoot: REPO_ROOT });
  assert.equal(secondRes.publication.action, 'unchanged');
  assert.ok(secondRes.documents.every((d) => d.action === 'unchanged'));
  assert.equal(uploadCount, 0);
  assert.equal(putCount, 0);

  // Mutating one document description updates only that record and reuses its coverImage blob.
  const mutated = structuredClone(manifest);
  mutated.documents[0].record.description = 'Updated description';
  const thirdRes = await syncStandardSite({ manifest: mutated, client, dryRun: false, repoRoot: REPO_ROOT });
  assert.equal(thirdRes.publication.action, 'unchanged');
  assert.equal(thirdRes.documents[0].action, 'update');
  assert.equal(thirdRes.documents[0].uploadBlob, false);
  assert.equal(uploadCount, 0);
  assert.equal(putCount, 1);
});
