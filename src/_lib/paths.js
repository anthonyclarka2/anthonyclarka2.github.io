'use strict';

/**
 * Compute relative prefix from a trailing-slash basePath (e.g. "/projects/keytog/")
 * back to the site root so assets/ links stay relative under strict CSP.
 */
function assetPrefixFor(basePath) {
  const clean = String(basePath || '/').replace(/^\/+|\/+$/g, '');
  if (!clean) {
    return '.';
  }
  const depth = clean.split('/').length;
  return Array.from({ length: depth }, () => '..').join('/');
}

/**
 * Strip leading YAML frontmatter block from a Markdown source file so raw
 * body text can be emitted cleanly into /<path>/index.html.md.
 */
function stripFrontmatter(raw) {
  const text = String(raw || '');
  const match = text.match(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/);
  if (!match) {
    return text.trimStart();
  }
  return text.slice(match[0].length).trimStart();
}

/**
 * Generate a URL-safe heading ID for in-page section anchors.
 */
function slugifyHeading(text) {
  return String(text || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-');
}

module.exports = {
  assetPrefixFor,
  stripFrontmatter,
  slugifyHeading,
};
