'use strict';

const MarkdownIt = require('markdown-it');
const hljs = require('highlight.js');
const { slugifyHeading } = require('./paths.js');

/**
 * Create a markdown-it instance configured for strict CSP:
 * - html: false (no raw inline HTML injection in Markdown prose)
 * - class-based highlight.js syntax highlighting (zero inline style=)
 * - automatic rel="noopener noreferrer" on external https:// links
 * - deterministic id="" attributes on h2-h4 headings
 */
function createMarkdownEngine() {
  const md = new MarkdownIt({
    html: false,
    linkify: true,
    typographer: false,
    highlight(str, lang) {
      const cleanLang = String(lang || '').trim().toLowerCase();
      if (cleanLang && hljs.getLanguage(cleanLang)) {
        const highlighted = hljs.highlight(str, { language: cleanLang, ignoreIllegals: true }).value;
        return `<pre class="code-block"><code class="hljs language-${md.utils.escapeHtml(cleanLang)}">${highlighted}</code></pre>`;
      }
      return `<pre class="code-block"><code class="hljs">${md.utils.escapeHtml(str)}</code></pre>`;
    },
  });

  const defaultHeadingOpen =
    md.renderer.rules.heading_open ||
    ((tokens, idx, options, env, self) => self.renderToken(tokens, idx, options));

  md.renderer.rules.heading_open = (tokens, idx, options, env, self) => {
    const token = tokens[idx];
    if (/^h[2-4]$/.test(token.tag)) {
      const inline = tokens[idx + 1];
      const text = inline && inline.content ? inline.content : '';
      const id = slugifyHeading(text);
      if (id && !token.attrGet('id')) {
        token.attrSet('id', id);
      }
    }
    return defaultHeadingOpen(tokens, idx, options, env, self);
  };

  const defaultLinkOpen =
    md.renderer.rules.link_open ||
    ((tokens, idx, options, env, self) => self.renderToken(tokens, idx, options));

  md.renderer.rules.link_open = (tokens, idx, options, env, self) => {
    const token = tokens[idx];
    const href = token.attrGet('href') || '';
    if (/^https:\/\//i.test(href)) {
      token.attrSet('rel', 'noopener noreferrer');
    }
    return defaultLinkOpen(tokens, idx, options, env, self);
  };

  return md;
}

module.exports = {
  createMarkdownEngine,
};
