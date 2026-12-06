---
docProject: site
docProjectTitle: Site Architecture
docLanding: false
standardSiteEligible: false
order: 1
title: Authoring Projects, Docs, Articles & SVGs
description: Conventions for frontmatter, drafts, class-based code blocks, and accessible inline SVGs.
publishedAt: "2026-12-06T09:00:00Z"
tags:
  - authoring
  - markdown
---
Content pages live in `src/projects/`, `src/docs/`, and `src/articles/`.

## Draft Suppression

Setting `draft: true` in frontmatter sets `permalink: false` and `eleventyExcludeFromCollections: true`, preventing any output in `_site/`, `/llms.txt`, or Standard.site manifests.

## Accessibility & CSP Rules

- Fenced code blocks use class-based highlighting (`highlight.js`) styled from `src/assets/site.css` with zero inline `style=` attributes.
- External links automatically receive `rel="noopener noreferrer"`.
- Non-decorative inline SVGs require both `<title>` and `<desc>`.
