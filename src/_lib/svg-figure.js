'use strict';

const fs = require('node:fs');
const path = require('node:path');

const DEFAULT_DIAGRAMS_DIR = path.resolve(__dirname, '../diagrams');

function escapeHtml(value) {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function decodeXmlEntities(value) {
  return String(value || '')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&')
    .trim();
}

/**
 * Load and validate an inline SVG diagram from src/diagrams/<name>.svg.
 * Enforces strict CSP (no <script>, inline event handlers, or style=) and
 * requires non-empty <title> and <desc> accessibility metadata.
 */
function loadSvgFigure(name, opts) {
  const safeName = String(name || '').trim();
  if (!/^[a-z0-9-]+$/i.test(safeName)) {
    throw new Error(`Invalid SVG diagram name "${name}": use alphanumeric and hyphen characters only.`);
  }

  const diagramsDir = (opts && opts.diagramsDir) || DEFAULT_DIAGRAMS_DIR;
  const svgPath = path.join(diagramsDir, `${safeName}.svg`);
  const raw = fs.readFileSync(svgPath, 'utf8').trim();

  if (/<script[\s>]/i.test(raw) || /\son[a-z]+\s*=/i.test(raw) || /\sstyle\s*=/i.test(raw)) {
    throw new Error(`SVG "${safeName}" violates strict CSP (script, on* handler, or inline style= is forbidden).`);
  }

  const titleMatch = raw.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i);
  const descMatch = raw.match(/<desc\b[^>]*>([\s\S]*?)<\/desc>/i);
  const title = titleMatch ? decodeXmlEntities(titleMatch[1]) : '';
  const desc = descMatch ? decodeXmlEntities(descMatch[1]) : '';

  if (!title) {
    throw new Error(`SVG "${safeName}" is missing a non-empty <title> element.`);
  }
  if (!desc) {
    throw new Error(`SVG "${safeName}" is missing a non-empty <desc> element.`);
  }

  const titleId = `svg-title-${safeName}`;
  const descId = `svg-desc-${safeName}`;

  let normalized = raw
    .replace(/<title\b[^>]*>/i, `<title id="${titleId}">`)
    .replace(/<desc\b[^>]*>/i, `<desc id="${descId}">`)
    .replace(/<svg\b([^>]*)>/i, (full, attrs) => {
      const cleaned = attrs
        .replace(/\srole\s*=\s*"[^"]*"/gi, '')
        .replace(/\saria-labelledby\s*=\s*"[^"]*"/gi, '');
      return `<svg${cleaned} role="img" aria-labelledby="${titleId} ${descId}">`;
    });

  return {
    name: safeName,
    title,
    desc,
    svg: normalized,
  };
}

/**
 * Emit a safe plain-text marker during Nunjucks pre-processing so markdown-it
 * can stay configured with html: false, then expand after Markdown rendering.
 */
function renderSvgFigureMarker(name, caption) {
  const fig = loadSvgFigure(name);
  const encodedCaption = Buffer.from(String(caption || ''), 'utf8').toString('base64url');
  return `[[SVG_FIGURE:${fig.name}:${encodedCaption}]]`;
}

/**
 * Expand [[SVG_FIGURE:name:base64Caption]] markers in rendered HTML into
 * <figure class="svg-figure"> blocks.
 */
function expandSvgFigurePlaceholders(html, opts) {
  return String(html || '').replace(
    /(?:<p>)?\[\[SVG_FIGURE:([a-z0-9-]+):([A-Za-z0-9_-]*)\]\](?:<\/p>)?/g,
    (_, name, encodedCaption) => {
      const caption = encodedCaption
        ? Buffer.from(encodedCaption, 'base64url').toString('utf8')
        : '';
      return renderVisualSvgFigure(name, caption, opts);
    }
  );
}

/**
 * Render an inline <figure class="svg-figure"> for visual HTML pages.
 */
function renderVisualSvgFigure(name, caption, opts) {
  const fig = loadSvgFigure(name, opts);
  const captionHtml = caption
    ? `<figcaption class="svg-caption">${escapeHtml(caption)}</figcaption>`
    : '';
  return `<figure class="svg-figure" data-svg-name="${fig.name}">${fig.svg}${captionHtml}</figure>`;
}

/**
 * Convert visual <figure class="svg-figure"> blocks into readable prose blocks
 * for zero-JS accessible.html pages so screen-reader and low-vision users
 * receive the full diagram title, description, and caption without SVG clutter.
 */
function toAccessibleHtml(html, opts) {
  return String(html || '').replace(
    /<figure class="svg-figure" data-svg-name="([^"]+)">[\s\S]*?(?:<figcaption class="svg-caption">([\s\S]*?)<\/figcaption>)?<\/figure>/g,
    (_, name, captionHtml) => {
      const fig = loadSvgFigure(name, opts);
      const captionNote = captionHtml ? `<p class="a11y-diagram-caption">${captionHtml}</p>` : '';
      return `<figure class="a11y-diagram"><figcaption><strong>Diagram: ${escapeHtml(fig.title)}</strong></figcaption><p>${escapeHtml(fig.desc)}</p>${captionNote}</figure>`;
    }
  );
}

/**
 * Expand {% svgFigure "name", "caption" %} shortcodes inside raw Markdown into
 * clean Markdown blockquotes for /<path>/index.html.md and Standard.site textContent.
 */
function expandSvgShortcodesInMarkdown(rawMarkdown, opts) {
  return String(rawMarkdown || '').replace(
    /\{%-?\s*svgFigure\s+"([^"]+)"(?:\s*,\s*"([^"]*)")?\s*-?%\}/g,
    (_, name, caption) => {
      const fig = loadSvgFigure(name, opts);
      const lines = [`> **Diagram — ${fig.title}:** ${fig.desc}`];
      if (caption) {
        lines.push(`> *Caption:* ${caption}`);
      }
      return lines.join('\n');
    }
  );
}

module.exports = {
  DEFAULT_DIAGRAMS_DIR,
  loadSvgFigure,
  renderSvgFigureMarker,
  expandSvgFigurePlaceholders,
  renderVisualSvgFigure,
  toAccessibleHtml,
  expandSvgShortcodesInMarkdown,
};
