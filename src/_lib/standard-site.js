'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { isValidTid } = require('./tid.js');
const { inspectPng } = require('./png-utils.js');

const MAX_BLOB_BYTES = 1_000_000;
const segmenter = new Intl.Segmenter('en', { granularity: 'grapheme' });

function graphemeLength(str) {
  let count = 0;
  for (const _ of segmenter.segment(String(str || ''))) {
    count += 1;
  }
  return count;
}

function sha256Hex(buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

function mimeTypeForPath(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === '.png') return 'image/png';
  if (ext === '.jpg' || ext === '.jpeg') return 'image/jpeg';
  if (ext === '.webp') return 'image/webp';
  throw new Error(`Unsupported image extension "${ext}" for ${filePath}`);
}

/**
 * Strip Markdown syntax and HTML tags to produce clean plaintext for
 * site.standard.document.textContent.
 */
function stripMarkdownToPlainText(markdown) {
  return String(markdown || '')
    .replace(/```[\s\S]*?```/g, (block) => {
      return block.replace(/^```[^\n]*\n?/, '').replace(/\n?```$/, '');
    })
    .replace(/`([^`]+)`/g, '$1')
    .replace(/!\[([^\]]*)\]\([^)]+\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/^>\s?/gm, '')
    .replace(/^[-*+]\s+/gm, '')
    .replace(/^\d+\.\s+/gm, '')
    .replace(/[*_~]{1,3}([^*_~]+)[*_~]{1,3}/g, '$1')
    .replace(/<[^>]+>/g, ' ')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function validateRgbColor(color, label) {
  if (!color || typeof color !== 'object') {
    throw new Error(`Missing ${label} color object`);
  }
  if (color.$type !== 'site.standard.theme.color#rgb') {
    throw new Error(`${label}.$type must be "site.standard.theme.color#rgb"`);
  }
  for (const channel of ['r', 'g', 'b']) {
    const val = color[channel];
    if (!Number.isInteger(val) || val < 0 || val > 255) {
      throw new Error(`${label}.${channel} must be an integer between 0 and 255`);
    }
  }
}

function validateImageAsset(relPath, repoRoot, opts) {
  if (!relPath || typeof relPath !== 'string') {
    throw new Error('Missing image asset path');
  }
  const absPath = path.resolve(repoRoot, relPath);
  if (!fs.existsSync(absPath)) {
    throw new Error(`Image asset not found: ${relPath}`);
  }
  const buffer = fs.readFileSync(absPath);
  if (buffer.length > MAX_BLOB_BYTES) {
    throw new Error(`Image asset ${relPath} exceeds 1 MB limit (${buffer.length} bytes)`);
  }
  const mimeType = mimeTypeForPath(absPath);
  if (mimeType === 'image/png') {
    const info = inspectPng(buffer);
    if (opts && opts.requireSquareMin256) {
      if (info.width !== info.height || info.width < 256) {
        throw new Error(
          `Publication icon ${relPath} must be square and at least 256x256 (got ${info.width}x${info.height})`
        );
      }
    }
  }
  return {
    path: relPath,
    mimeType,
    size: buffer.length,
    sha256: sha256Hex(buffer),
  };
}

/**
 * Validate site.standard.publication metadata and icon/theme constraints.
 */
function validatePublication(pub, { repoRoot }) {
  if (!pub || typeof pub !== 'object') {
    throw new Error('Publication config is required');
  }
  if (!/^at:\/\/did:[a-z0-9]+:[^/]+\/site\.standard\.publication\/[234567a-z]{13}$/.test(pub.uri || '')) {
    throw new Error(`Invalid publication AT-URI: ${pub.uri}`);
  }
  if (!pub.url || !/^https?:\/\//.test(pub.url)) {
    throw new Error(`Invalid publication url: ${pub.url}`);
  }
  if (!pub.name || graphemeLength(pub.name) > 500) {
    throw new Error('Publication name must be non-empty and <= 500 graphemes');
  }
  if (!pub.description || graphemeLength(pub.description) > 3000) {
    throw new Error('Publication description must be non-empty and <= 3000 graphemes');
  }

  const theme = pub.basicTheme;
  if (!theme || theme.$type !== 'site.standard.theme.basic') {
    throw new Error('publication.basicTheme.$type must be "site.standard.theme.basic"');
  }
  for (const key of ['background', 'foreground', 'accent', 'accentForeground']) {
    validateRgbColor(theme[key], `basicTheme.${key}`);
  }

  const icon = validateImageAsset(pub.icon, repoRoot, { requireSquareMin256: true });

  return {
    uri: pub.uri,
    record: {
      $type: 'site.standard.publication',
      url: pub.url.replace(/\/+$/, ''),
      name: pub.name,
      description: pub.description,
      basicTheme: theme,
    },
    blobs: {
      icon,
    },
  };
}

/**
 * Validate a single site.standard.document entry and its coverImage blob.
 */
function validateDocument(doc, { publicationUri, defaultCoverImage, repoRoot }) {
  if (!doc || typeof doc !== 'object') {
    throw new Error('Document entry must be an object');
  }
  if (!isValidTid(doc.rkey)) {
    throw new Error(`Document ${doc.path || doc.title} has invalid or missing standardSiteRkey: "${doc.rkey}"`);
  }
  if (!doc.path || !String(doc.path).startsWith('/')) {
    throw new Error(`Document ${doc.rkey} path must start with "/" (got "${doc.path}")`);
  }
  if (!doc.title || graphemeLength(doc.title) > 500) {
    throw new Error(`Document ${doc.path} title must be non-empty and <= 500 graphemes`);
  }
  if (!doc.description || graphemeLength(doc.description) > 3000) {
    throw new Error(`Document ${doc.path} description must be non-empty and <= 3000 graphemes`);
  }
  if (!doc.publishedAt || Number.isNaN(Date.parse(doc.publishedAt))) {
    throw new Error(`Document ${doc.path} publishedAt must be a valid ISO-8601 datetime`);
  }
  if (doc.updatedAt && Number.isNaN(Date.parse(doc.updatedAt))) {
    throw new Error(`Document ${doc.path} updatedAt must be a valid ISO-8601 datetime`);
  }
  const textContent = String(doc.textContent || '').trim();
  if (!textContent) {
    throw new Error(`Document ${doc.path} textContent must be non-empty`);
  }

  const tags = Array.isArray(doc.tags)
    ? doc.tags.map((t) => String(t).replace(/^#+/, '').trim()).filter(Boolean)
    : [];

  const coverPath = doc.coverImage || defaultCoverImage;
  const coverImage = validateImageAsset(coverPath, repoRoot, { requireSquareMin256: false });

  const record = {
    $type: 'site.standard.document',
    site: publicationUri,
    path: doc.path,
    title: doc.title,
    description: doc.description,
    publishedAt: new Date(doc.publishedAt).toISOString(),
    textContent,
  };
  if (doc.updatedAt) {
    record.updatedAt = new Date(doc.updatedAt).toISOString();
  }
  if (tags.length > 0) {
    record.tags = tags;
  }

  return {
    rkey: doc.rkey,
    record,
    blobs: {
      coverImage,
    },
  };
}

/**
 * Build and validate the full Standard.site manifest for publication + all
 * eligible documents, enforcing unique rkeys and paths.
 */
function buildStandardSiteManifest({ publication, documents, repoRoot }) {
  const validatedPub = validatePublication(publication, { repoRoot });
  const seenRkeys = new Set();
  const seenPaths = new Set();

  const validatedDocs = (documents || []).map((doc) => {
    const validated = validateDocument(doc, {
      publicationUri: validatedPub.uri,
      defaultCoverImage: publication.defaultCoverImage,
      repoRoot,
    });
    if (seenRkeys.has(validated.rkey)) {
      throw new Error(`Duplicate standardSiteRkey "${validated.rkey}"`);
    }
    if (seenPaths.has(validated.record.path)) {
      throw new Error(`Duplicate document path "${validated.record.path}"`);
    }
    seenRkeys.add(validated.rkey);
    seenPaths.add(validated.record.path);
    return validated;
  });

  validatedDocs.sort((a, b) => a.record.path.localeCompare(b.record.path));

  return {
    version: 1,
    publication: validatedPub,
    documents: validatedDocs,
  };
}

function writeStandardSiteManifest(manifest, outPath) {
  const dir = path.dirname(outPath);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(outPath, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
}

module.exports = {
  MAX_BLOB_BYTES,
  graphemeLength,
  stripMarkdownToPlainText,
  validatePublication,
  validateDocument,
  buildStandardSiteManifest,
  writeStandardSiteManifest,
};
