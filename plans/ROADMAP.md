# Roadmap: Eleventy Static Site Pipeline for jarvisclark.com

This roadmap defines the migration of `jarvisclark.com` from hand-maintained files in `docs/` to an Eleventy (11ty) static site pipeline.

---

## 1. Goal and Non-Goals

**Goal.** Author each piece of site content once under `src/` and compile it deterministically into four synchronized outputs:

1. Visual Bento HTML (`/<path>/index.html`) matching the Hybrid C Wayfinder Windowed Bento design.
2. Zero-JavaScript accessible HTML (`/<path>/accessible.html`).
3. Machine-readable Markdown (`/<path>/index.md`) indexed from a root `/llms.txt`.
4. ATProto Standard.site (`site.standard.document`) record payloads for remote PDS synchronization.

The pipeline supports project description pages, multi-page project documentation, technical articles with inline SVGs and syntax-highlighted code, and interactive tools or games.

**Non-Goals.**

- No client-side SPA framework or hydration runtime.
- No relaxation of the strict Content Security Policy (`default-src 'none'`, zero `unsafe-inline` styles or scripts).
- No source, draft, or internal build metadata in the published directory.
- No remote ATProto PDS writes during local builds or pull request checks.

---

## 2. Publish Boundary and Zero-Leak Isolation

Authoring files stay strictly outside the published artifact so unwanted content cannot leak onto the live website:

- **Separated source tree:** All authoring inputs live in `src/` (`src/_data/`, `src/_includes/`, `src/pages/`, `src/projects/`, `src/docs/`, `src/articles/`, `src/tools/`, `src/assets/`, `src/static/`), alongside `scripts/`, `tests/`, and `plans/`.
- **Clean build output:** Eleventy compiles into `_site/` (already listed in `.gitignore`), which is wiped before each build.
- **Explicit allowlist passthrough:** Only rendered outputs and explicit `addPassthroughCopy` entries (`CNAME`, `.well-known/site.standard.publication`, `assets/`, and tool static assets) enter `_site/`.
- **Externalized build metadata:** Internal manifests (such as the Standard.site sync payload) are written to `.cache/standard-site-manifest.json`, never inside `_site/`.
- **Draft suppression:** Unpublished pages with `draft: true` set `permalink: false` and `eleventyExcludeFromCollections: true` in production builds, preventing HTML, Markdown, `/llms.txt`, and Standard.site emission.
- **CI build and leak gate:** `.github/workflows/pages.yml` runs `npm ci`, `npm run build`, and `node --test "tests/**/*.test.js"` (including a publish-directory allowlist test that fails if any `.njk`, draft, `src/`, `plans/`, or unexpected file appears in `_site/`), then uploads `_site/` via `actions/upload-pages-artifact@v5` with `include-hidden-files: true`.
- **Retiring `docs/`:** Once Phase 1 parity is verified, remove committed `docs/` from Git so CI-built `_site/` is the sole published directory.

---

## 3. Content Model and Multi-Output Contract

### `content` Pages

Applies to the landing page, project descriptions, project documentation, and technical articles. Authored once in Markdown with YAML frontmatter (or `src/_data/landing.json` for structured landing cards). Every published `content` page emits:

1. `/<path>/index.html` — Hybrid C Wayfinder Windowed Bento visual layout (`script-src 'self'`, `style-src 'self'`, theme cycling, and Low-Vision Mode controls).
2. `/<path>/accessible.html` — Zero-JS plain HTML (`script-src 'none'`, `style-src 'self'`), linear reading order, decorative SVGs omitted, and non-decorative SVG `<title>` and `<desc>` rendered as visible text/captions.
3. `/<path>/index.md` — Clean machine-readable Markdown companion linked from root `/llms.txt`.
4. An entry in `.cache/standard-site-manifest.json` for ATProto `site.standard.document` synchronization.

### `tool` Pages

Applies to interactive calculators and games (`telescope-calculator`, planned `slide-rule`, `pq-git`, and future tools). Interactive tools keep bespoke HTML, CSS, and JavaScript wrapped in a shared Eleventy `tool` layout (strict CSP, topbar, `theme.js`, and CSS `data-a11y-mode="accessible"`). Because interactive tools cannot execute without JavaScript, each tool provides:

1. Built-in accessibility: full keyboard operation, ARIA live regions, semantic inputs, and Low-Vision Mode support.
2. An auto-generated zero-JS `/<tool>/accessible.html` overview, manual, controls, and formulas page, plus `/<tool>/index.md` linked in `/llms.txt`.

---

## 4. Technical Guardrails

### Strict CSP vs. Syntax Highlighting

`style-src 'self'` forbids inline `style="..."` attributes, which breaks Shiki's default inline-styled output. Use build-time class-based highlighting (`highlight.js` or `prismjs`) via `markdown-it`, styled from external CSS (`assets/site.css` or `assets/code.css`) using `light-dark()` color tokens.

### Strict CSP vs. Article SVGs

The current CSP sets `img-src 'none'`. Inline article SVGs at build time via a custom `svgFigure` shortcode or transform so `img-src 'none'` stays intact and diagrams inherit `light-dark()` and `currentColor`. Fail the build if any non-decorative SVG lacks `<title>` and `<desc>`, and automatically render `<title>` + `<desc>` as readable prose in `accessible.html`, `index.md`, and `textContent`.

### Standard.site (`site.standard.document`) Contract

- **Publication AT-URI:** `at://did:plc:lp2lwdajhchgtga2hcrros26/site.standard.publication/3n3wlm72pb42n` (verified via `/.well-known/site.standard.publication` and `tests/standard-site.test.js`).
- **Required lexicon fields:** `site`, `title` (max 500 graphemes), `publishedAt` (ISO-8601 datetime).
- **Additional fields:** `path` (leading `/`), `description` (max 3000 graphemes), `textContent` (plain text without Markdown or HTML), `updatedAt`, and `tags` (no leading `#`).
- **`rkey` lifecycle:** Assign a stable ATProto TID `rkey` once in page frontmatter (`standardSiteRkey`) via `scripts/assign-rkey.js`. Eleventy bakes `<link rel="site.standard.document" href="at://did:plc:lp2lwdajhchgtga2hcrros26/site.standard.document/<rkey>">` into built HTML offline.
- **Remote PDS sync:** `scripts/sync-standard-site.js` reads `.cache/standard-site-manifest.json`, diffs changed records, and calls `com.atproto.repo.putRecord`. It runs in `.github/workflows/pages.yml` **only on `push` to `main` after `deploy-pages` succeeds**, ensuring live PDS records never point to 404s.

### Verification Gates (`node:test`)

- Adapt `tests/landing.test.js`, `tests/standard-site.test.js`, and `tests/telescope-calculator.test.js` to target `SITE_DIR` (defaulting to `_site`).
- Add automated assertions covering strict CSP across every generated HTML page, zero `<script>` tags or `style=` attributes on every `accessible.html`, paired `accessible.html` and `index.md` coverage, valid `/llms.txt` links, SVG `<title>`/`<desc>` presence, and the `_site/` publish-directory allowlist.

---

## 5. Phased Delivery Plan

### Phase 1: Eleventy Foundation and Landing Page Migration

- **Tasks:**
  - Add `package.json` (`@11ty/eleventy`), `eleventy.config.js`, and the `src/` directory layout.
  - Migrate `docs/index.html` and `docs/accessible.html` into `src/_data/landing.json` plus shared visual and accessible Nunjucks layouts.
  - Generate `/index.html`, `/accessible.html`, `/index.md`, and root `/llms.txt`.
  - Migrate `docs/telescope-calculator/` to `src/tools/telescope-calculator/` using the shared `tool` layout and auto-generated zero-JS `accessible.html` overview.
  - Update `.github/workflows/pages.yml` to build `_site/`, run `node --test "tests/**/*.test.js"`, and upload `_site/` with `include-hidden-files: true`.
  - Retire legacy committed `docs/` once output parity and tests pass.
- **Exit criteria:** Full visual/content parity with the existing landing page and calculator; all existing and new `node:test` gates pass against `_site/`.

### Phase 2: Project Description Pages and Documentation Sections

- **Tasks:**
  - Add `src/projects/<slug>.md` collection feeding both homepage Open Source Bento cards and `/projects/<slug>/` (`index.html`, `accessible.html`, `index.md`).
  - Add `src/docs/<project>/*.md` nested collection with ordered sidebar navigation, breadcrumbs, previous/next links, and heading anchors (linearized cleanly in `accessible.html`).
  - Expand `/llms.txt` into structured sections (Home, Projects, Docs, Tools).
- **Exit criteria:** Adding a Markdown file under `src/projects/` or `src/docs/<project>/` automatically produces all three page outputs and updates `/llms.txt` and homepage links.

### Phase 3: Technical Articles, Syntax Highlighting, and Accessible SVGs

- **Tasks:**
  - Add `src/articles/<slug>.md` collection and `/articles/` index (`index.html`, `accessible.html`, `index.md`).
  - Configure `markdown-it` with class-based `highlight.js` (or `prismjs`) and `light-dark()` CSS tokens.
  - Implement build-time `svgFigure` shortcode/transform enforcing `<title>`/`<desc>` and emitting text equivalents in `accessible.html` and `index.md`.
- **Exit criteria:** Sample article with code blocks and an inline SVG passes strict CSP (`style-src 'self'`, `img-src 'none'`), renders readable descriptions in `accessible.html` and `index.md`, and fails the build if SVG accessibility metadata is missing.

### Phase 4: Standard.site Document Generation and Remote PDS Sync

- **Tasks:**
  - Implement `scripts/assign-rkey.js` to mint stable ATProto TID `rkey` values into frontmatter.
  - Emit `<link rel="site.standard.document">` in page `<head>` and write `.cache/standard-site-manifest.json` with plain-text `textContent`.
  - Implement `scripts/sync-standard-site.js` (with `--dry-run` and `node:test` unit tests over mocked XRPC transport) and add the post-deploy CI job gated to `push` on `main`.
- **Exit criteria:** Manifest validates against the `site.standard.document` schema, `--dry-run` reports exact create/update diffs, and CI sync runs only after `deploy-pages` succeeds on `main`.

### Phase 5: Interactive Tools and Games Convention + Cross-Repo Docs (Future)

- **Tasks:**
  - Standardize the `src/tools/<slug>/` blueprint for `slide-rule`, `pq-git`, and future tools or games (shared shell, keyboard/ARIA checklist, auto-generated `accessible.html` manual).
  - Optional release automation to pull upstream `README.md` or `docs/` from project repositories (`keytog`, `sothspell`, `getael`) on release.
- **Exit criteria:** New tools/games drop into `src/tools/<slug>/` with zero boilerplate duplication and automatic `/llms.txt` + `accessible.html` registration.

---

## 6. Open Decisions Before Phase 1

1. **Retiring `docs/`:** Remove committed `docs/` in Phase 1 so CI-built `_site/` is the single source of truth (recommended), or keep `docs/` temporarily during transition.
2. **Per-page Markdown path convention:** Serve companions at `/<slug>/index.md` (recommended, aligns with `llms.txt` conventions) vs. `/<slug>/llms.txt`.
3. **Standard.site record scope:** Publish `site.standard.document` records for articles and project pages only, or also include documentation subpages and tool overview pages.
