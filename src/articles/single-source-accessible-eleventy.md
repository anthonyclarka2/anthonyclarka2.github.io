---
order: 1
slug: single-source-accessible-eleventy
title: Single-Source Accessible Publishing with Eleventy
description: Compiling one Markdown source into visual Bento HTML, zero-JS accessible pages, llms.txt companions, and Standard.site records under strict CSP.
publishedAt: "2026-12-06T09:00:00Z"
tags:
  - eleventy
  - accessibility
  - csp
standardSiteRkey: 3n3yi7qjsd2qp
---
Every content page on this site is authored once in Markdown and compiled into four synchronized representations.

{% svgFigure "pipeline-flow", "Single-source build outputs from src/." %}

## Why Class-Based Highlighting Matters

Our Content Security Policy forbids `unsafe-inline` styles (`style-src 'self'`). Highlighters that emit inline `style="..."` attributes fail that check, so code blocks are highlighted at build time with `highlight.js` using semantic CSS classes:

```js
const highlighted = hljs.highlight(source, { language: 'js' }).value;
return `<pre class="code-block"><code class="hljs language-js">${highlighted}</code></pre>`;
```

All colors live in external CSS using `light-dark()` tokens:

```css
.hljs-keyword {
  color: light-dark(#8b2635, #ff9e8a);
}
```

## Accessible Inline SVGs

Because `img-src 'none'` blocks external image fetches, diagrams are inlined as SVG with `<title>` and `<desc>` required at build time. The zero-JS `accessible.html` build replaces each visual diagram with its title and description as plain prose.
