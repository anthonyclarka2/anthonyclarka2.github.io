# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

- **Primary audience:** Engineers, hiring managers, and technical peers evaluating Anthony Clark's work and using the site's interactive tools, open-source project pages, documentation, and technical articles. "Looking for work" (Sysadmin/DevOps/engineering) is a current, updateable status rather than a permanently fixed identity.
- **Secondary audiences:**
  - Low-vision and screen-reader visitors using the zero-JavaScript `accessible.html` companion pages and Low-Vision Mode.
  - AI agents and federated readers consuming `/llms.txt`, `/llms-full.txt`, per-page `index.html.md` companions, and ATProto Standard.site records.

## Product Purpose

Independent engineering workbench and personal publication for Anthony Clark (`jarvisclark.com`) — hosting practical static tools, open-source project pages and documentation, technical writing, and direct contact details. Success means visitors can immediately use accurate, self-contained tools, inspect real engineering work without tracking or bloat, and connect with Anthony directly.

## Positioning

A static engineering workbench and publication built to high privacy, accessibility, and craft standards: zero trackers, zero third-party network requests (`connect-src 'none'`), and zero inline scripts or styles. Practical, self-contained tools — such as visitor-isolated post-quantum cryptography readiness snapshots collected weekly out-of-band via GitHub Actions and physics-accurate optical calculators — sit alongside direct, verifiable technical writing.

## Operating Context

- **Build & verification:** Eleventy 3 (`@11ty/eleventy`) static site on Node `>=24` (`npm run build` → `_site/`, `npm start` → `eleventy --serve`, `npm test` → `node --test "tests/**/*.test.js"`).
- **Hosting & publish boundary:** Deployed via `.github/workflows/pages.yml` to GitHub Pages (`https://www.jarvisclark.com`, `src/static/CNAME`). All authoring lives under `src/`; `_site/` is rebuilt cleanly and gated by a CI publish-directory allowlist test.
- **Scheduled data collection:** `.github/workflows/verify-pq-monitor.yml` runs weekly probes (SSH, TLS, DoT/DoH, SMTPS/IMAPS, and spec checks) and opens PRs to `dev` only on semantic status changes.
- **ATProto synchronization:** On pushes to `main` after `deploy-pages` succeeds, `scripts/sync-standard-site.js` reads `.cache/standard-site-manifest.json` and syncs `site.standard.publication` (`at://did:plc:lp2lwdajhchgtga2hcrros26/site.standard.publication/3n3wlm72pb42n`) and `site.standard.document` records.

## Capabilities and Constraints

- **Confirmed permanent non-negotiables:**
  - Strict privacy and Content Security Policy: zero trackers, zero third-party or external network requests (`connect-src 'none'`), and zero inline scripts or styles (`unsafe-inline` forbidden).
  - Static HTML/CSS/JS architecture — no client-side SPA framework or hydration runtime.
- **Current implemented capabilities (enforced by existing codebase and tests):**
  - Four-output single-source Eleventy pipeline (`/<path>/index.html`, zero-JS `/<path>/accessible.html`, `/<path>/index.html.md` indexed in `/llms.txt` and `/llms-full.txt`, and ATProto Standard.site manifest entries for eligible pages).
  - Strict meta-tag CSP (`default-src 'none'`, `script-src 'self'`, `style-src 'self'`, `img-src 'none'`, `font-src 'none'`, `connect-src 'none'`), build-time inline SVGs with required `<title>` and `<desc>`, and class-based `highlight.js` syntax highlighting.
  - Interactive tools: Interplanetary Telescope Resolution Calculator (`/telescope-calculator/`), Post-Quantum Cryptography Monitor (`/pq-monitor/`), and planned Slide Rule Simulator (`plans/SLIDERULE.md`).
  - Open-source project pages (`keytog`, `sothspell`, `example-phase-workflow`, `getael`), technical articles, and site documentation.
- **Explicitly undecided / not locked as permanent:**
  - Whether `img-src 'none'`, `font-src 'none'`, the four-output pipeline, or zero-JS `accessible.html` twins could be relaxed for specific future surfaces remains open to per-feature decisions. Note that `tests/site-build.test.js` currently enforces these invariants across `_site/` until intentionally updated.

## Brand Commitments

- **Name & domain:** Anthony Clark · `jarvisclark.com` (`https://www.jarvisclark.com`), Hampshire, UK.
- **Voice:** Direct, plain, matter-of-fact technical prose.
- **Confirmed identity & contact links** (`src/_data/landing.json`, `src/_data/site.json`):
  - Email: `anthonyclarka2@gmail.com`
  - GitHub: `@anthonyclarka2` (`https://github.com/anthonyclarka2`)
  - Bluesky: `@zip.mu.social` (`https://bsky.app/profile/zip.mu.social`)
  - LinkedIn: `/in/anthonyclarka2` (`https://www.linkedin.com/in/anthonyclarka2/`)
  - sifa.id: `zip.mu.social` (`https://sifa.id/p/zip.mu.social`)
  - ATProto DID: `did:plc:lp2lwdajhchgtga2hcrros26`
- **Visual implementation:** An incumbent visual implementation exists in code; no new visual constraints were imposed during `init`.

## Evidence on Hand

- **Site & structured data:** `src/_data/site.json`, `src/_data/landing.json`, `src/_data/tools.json`, `src/_data/publication.json`, `src/_data/pq-monitor/*.json`.
- **Content & diagrams:** `src/projects/*.md`, `src/articles/single-source-accessible-eleventy.md`, `src/docs/site/*.md`, `src/diagrams/pipeline-flow.svg`.
- **Standard.site media assets (external to `_site/`):** `src/standard-site/publication-icon.png`, `src/standard-site/default-cover.png`.
- **Absences future work must not fabricate:** No testimonials, employer or client logos, visitor/user counts, pricing, unverified benchmarks, or unverified security/PQC claims.

## Product Principles

1. **Privacy by architecture, not policy:** Enforce zero tracking and zero external requests structurally via CSP and static build-time snapshots.
2. **Accuracy over decoration:** Interactive tools and technical claims model real physical or protocol behavior and surface limits honestly.
3. **Accessible and inspectable by default:** Provide zero-JS linear equivalents, keyboard-operable tools, and machine-readable Markdown companions alongside the visual interface.
4. **Single-source, zero-leak publishing:** Author once in `src/` and verify `_site/` against an explicit publish allowlist.
5. **Direct, grounded voice:** Keep copy concise, technical, and free of hype or fabricated proof.

## Accessibility & Inclusion

- Every content page and tool overview pairs with a zero-JavaScript `accessible.html` twin (`script-src 'none'`, linear reading order, SVG `<title>`/`<desc>` rendered as visible prose).
- Visual pages include skip links, semantic landmarks, Low-Vision Mode (`data-a11y-mode="accessible"`), keyboard-operable controls, and ARIA live regions where dynamic updates occur.
- No formal external accessibility compliance certification tier (e.g., WCAG level) was mandated during `init`.
