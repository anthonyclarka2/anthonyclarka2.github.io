# Interactive Tools & Games Blueprint

New interactive tools and games (including planned `slide-rule` and `pq-monitor`) live under `src/tools/<slug>/` and stay outside `_site/` until built.

## Required Files per Tool

1. `src/tools/<slug>/index.njk` using `layout: layouts/tool.njk`, `permalink: /<slug>/index.html`, and strict CSP (`script-src 'self'; style-src 'self'`).
2. `src/tools/<slug>/accessible.njk` using `layout: layouts/base-accessible.njk` and `permalink: /<slug>/accessible.html` (zero-JS manual, controls, and formulas).
3. `src/tools/<slug>/index.html.md.njk` using `toolMarkdown(...)` and `permalink: /<slug>/index.html.md`.
4. External JS/CSS assets registered in `eleventy.config.js` via `addPassthroughCopy`.
5. Tool metadata in `src/_data/tools.json` with `standardSiteEligible: true`, `standardSiteRkey`, `description`, and `publishedAt` so it is indexed in `/llms.txt`, `/llms-full.txt`, and `.cache/standard-site-manifest.json`.
