---
docProject: site
docProjectTitle: Site Architecture
docLanding: true
standardSiteEligible: true
order: 0
title: Site Architecture & Publishing
description: How jarvisclark.com compiles single-source Markdown into visual Bento HTML, zero-JS accessible pages, llms.txt companions, and Standard.site records.
publishedAt: "2026-12-06T09:00:00Z"
tags:
  - eleventy
  - accessibility
standardSiteRkey: 3n3yi7qjsd2gw
---
`jarvisclark.com` is built from a single authoring tree under `src/` into `_site/` using Eleventy.

## Design Goals

1. **Strict Content Security Policy:** Zero `unsafe-inline` scripts or styles across every generated page.
2. **Zero-JS Accessible Twins:** Every content page generates a plain `accessible.html` companion with `script-src 'none'`.
3. **Machine-Readable Companions:** Every page exposes `/<path>/index.html.md` linked from `/llms.txt` and `/llms-full.txt`.
4. **Zero-Leak Isolation:** Authoring files, drafts, and ATProto sync manifests never enter `_site/`.
