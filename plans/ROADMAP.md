# Roadmap: Eleventy Static Site Pipeline for jarvisclark.com

This roadmap defines the migration of `jarvisclark.com` from hand-maintained files in `docs/` to an Eleventy (11ty) static site pipeline.

---

## 1. Goal and Non-Goals

**Goal.** Author each piece of site content once under `src/` and compile it deterministically into four synchronized outputs:

1. Visual Bento HTML (`/<path>/index.html`) matching the Hybrid C Wayfinder Windowed Bento design.
2. Zero-JavaScript accessible HTML (`/<path>/accessible.html`).
3. Machine-readable Markdown (`/<path>/index.html.md`) linked via `<link rel="alternate" type="text/markdown" href="./index.html.md">` and indexed from root `/llms.txt` and `/llms-full.txt`.
4. ATProto Standard.site (`site.standard.publication` and `site.standard.document`) record payloads for remote PDS synchronization.

The pipeline supports project description pages, multi-page project documentation, technical articles with inline SVGs and syntax-highlighted code, and interactive tools or games.

**Non-Goals.**

- No client-side SPA framework or hydration runtime.
- No relaxation of the strict Content Security Policy (`default-src 'none'`, zero `unsafe-inline` styles or scripts).
- No source, draft, or internal build metadata in the published directory.
- No remote ATProto PDS writes during local builds or pull request checks.

---

## 2. Publish Boundary and Zero-Leak Isolation

Authoring files stay strictly outside the published artifact so unwanted content cannot leak onto the live website:

- **Separated source tree:** All authoring inputs live in `src/` (`src/_data/`, `src/_includes/`, `src/pages/`, `src/projects/`, `src/docs/`, `src/articles/`, `src/tools/`, `src/assets/`, `src/static/`, `src/standard-site/`), alongside `scripts/`, `tests/`, and `plans/`.
- **Clean build output:** Eleventy compiles into `_site/` (already listed in `.gitignore`), which is wiped before each build.
- **Explicit allowlist passthrough:** Only rendered outputs and explicit `addPassthroughCopy` entries (`CNAME`, `.well-known/site.standard.publication`, `assets/`, and tool static assets) enter `_site/`.
- **Externalized build metadata and Standard.site blobs:** Internal manifests (such as the Standard.site sync payload) are written to `.cache/standard-site-manifest.json`, and Standard.site blob source images (`icon`, `coverImage`) live under `src/standard-site/` outside `_site/`. Neither enters the published site directory, keeping `img-src 'none'` intact.
- **Draft suppression:** Unpublished pages with `draft: true` set `permalink: false` and `eleventyExcludeFromCollections: true` in production builds, preventing HTML, Markdown, `/llms.txt`, `/llms-full.txt`, and Standard.site emission.
- **CI build and leak gate:** `.github/workflows/pages.yml` runs `npm ci`, `npm run build`, and `node --test "tests/**/*.test.js"` (including a publish-directory allowlist test that fails if any `.njk`, draft, `src/`, `plans/`, or unexpected file appears in `_site/`), then uploads `_site/` via `actions/upload-pages-artifact@v5` with `include-hidden-files: true`.
- **Retiring `docs/`:** Remove committed `docs/` in Phase 1 once `_site/` parity is verified, making CI-built `_site/` the sole published directory.

---

## 3. Content Model and Multi-Output Contract

### `content` Pages

Applies to the landing page, project descriptions, project documentation, and technical articles. Authored once in Markdown with YAML frontmatter (or `src/_data/landing.json` for structured landing cards). Every published `content` page emits:

1. `/<path>/index.html` — Hybrid C Wayfinder Windowed Bento visual layout (`script-src 'self'`, `style-src 'self'`, theme cycling, Low-Vision Mode controls, and `<link rel="alternate" type="text/markdown" href="./index.html.md">`).
2. `/<path>/accessible.html` — Zero-JS plain HTML (`script-src 'none'`, `style-src 'self'`), linear reading order, decorative SVGs omitted, non-decorative SVG `<title>` and `<desc>` rendered as visible text/captions, and `<link rel="alternate" type="text/markdown" href="./index.html.md">`.
3. `/<path>/index.html.md` — Clean machine-readable Markdown companion linked from root `/llms.txt` and included in `/llms-full.txt`.
4. An entry in `.cache/standard-site-manifest.json` for ATProto `site.standard.document` synchronization **when the page is an article, project page, or documentation landing page** (nested documentation leaf subpages are excluded from Standard.site records).

### `tool` Pages

Applies to interactive calculators and games (`telescope-calculator`, planned `slide-rule`, `pq-monitor`, and future tools). Interactive tools keep bespoke HTML, CSS, and JavaScript wrapped in a shared Eleventy `tool` layout (strict CSP, topbar, `theme.js`, CSS `data-a11y-mode="accessible"`, and `<link rel="alternate" type="text/markdown" href="./index.html.md">`). Because interactive tools cannot execute without JavaScript, each tool provides:

1. Built-in accessibility: full keyboard operation, ARIA live regions, semantic inputs, and Low-Vision Mode support.
2. An auto-generated zero-JS `/<tool>/accessible.html` overview, manual, controls, and formulas page, `/<tool>/index.html.md` linked in `/llms.txt`, and an entry in `.cache/standard-site-manifest.json` for the tool overview.

---

## 4. Technical Guardrails

### Strict CSP vs. Syntax Highlighting

`style-src 'self'` forbids inline `style="..."` attributes, which breaks Shiki's default inline-styled output. Use build-time class-based highlighting (`highlight.js` or `prismjs`) via `markdown-it`, styled from external CSS (`assets/site.css` or `assets/code.css`) using `light-dark()` color tokens.

### Strict CSP vs. Article SVGs

The current CSP sets `img-src 'none'`. Inline article SVGs at build time via a custom `svgFigure` shortcode or transform so `img-src 'none'` stays intact and diagrams inherit `light-dark()` and `currentColor`. Fail the build if any non-decorative SVG lacks `<title>` and `<desc>`, and automatically render `<title>` + `<desc>` as readable prose in `accessible.html`, `index.html.md`, and `textContent`.

### Standard.site Contract (`site.standard.publication` and `site.standard.document`)

- **Publication record (`site.standard.publication`):**
  - Canonical AT-URI: `at://did:plc:lp2lwdajhchgtga2hcrros26/site.standard.publication/3n3wlm72pb42n` (verified via `/.well-known/site.standard.publication` and `tests/standard-site.test.js`).
  - Authored in `src/_data/publication.json`.
  - Required lexicon fields: `url`, `name`.
  - Required site contract fields:
    - `description`: brief publication description (max 3000 graphemes / 30000 bytes).
    - `icon`: `blob` (`accept: ["image/*"]`, `< 1 MB`, square image at least 256×256) sourced from `src/standard-site/`.
    - `basicTheme`: `ref` to `site.standard.theme.basic` with `background`, `foreground`, `accent`, and `accentForeground` (each a `site.standard.theme.color#rgb` `{ r, g, b }` 0–255 derived from `site.css` palette tokens).
- **Document records (`site.standard.document`):**
  - Scope: **articles, project pages, documentation landing pages, and tool overviews** (nested documentation subpages excluded).
  - Required lexicon fields: `site`, `title` (max 500 graphemes), `publishedAt` (ISO-8601 datetime).
  - Required site contract and additional fields:
    - `path` (leading `/`).
    - `description`: brief document excerpt/summary in frontmatter (max 3000 graphemes).
    - `coverImage`: `blob` (`accept: ["image/*"]`, `< 1 MB`) from per-page frontmatter or a default fallback image under `src/standard-site/`.
    - `textContent`: plain text representation without Markdown or HTML.
    - `updatedAt` and `tags` (no leading `#`).
- **`rkey` lifecycle:** Assign a stable ATProto TID `rkey` once in page frontmatter (`standardSiteRkey`) via `scripts/assign-rkey.js`. Eleventy bakes `<link rel="site.standard.document" href="at://did:plc:lp2lwdajhchgtga2hcrros26/site.standard.document/<rkey>">` into built HTML offline.
- **Blob and remote PDS sync:**
  - Build validates `description` presence/length, `icon` and `coverImage` file existence and `< 1 MB` size limit (plus ≥256×256 square dimensions for `icon`), and writes both publication and document payloads to `.cache/standard-site-manifest.json`.
  - `scripts/sync-standard-site.js` reads `.cache/standard-site-manifest.json`, uploads blobs via `com.atproto.repo.uploadBlob` only when missing or content-hashed differently from the live record, and upserts `site.standard.publication` and changed `site.standard.document` records via `com.atproto.repo.putRecord`.
  - Sync runs in `.github/workflows/pages.yml` **only on `push` to `main` after `deploy-pages` succeeds**, ensuring live PDS records never point to 404s.

### Verification Gates (`node:test`)

- Adapt `tests/landing.test.js`, `tests/standard-site.test.js`, and `tests/telescope-calculator.test.js` to target `SITE_DIR` (defaulting to `_site`).
- Add automated assertions covering:
  - Strict CSP across every generated HTML page.
  - Zero `<script>` tags or `style=` attributes on every `accessible.html`.
  - Paired `accessible.html` and `index.html.md` coverage, `<link rel="alternate" type="text/markdown" href="./index.html.md">` in every HTML `<head>`, and valid `/llms.txt` and `/llms-full.txt` links.
  - SVG `<title>`/`<desc>` presence.
  - Standard.site publication (`icon`, `description`, `basicTheme`) and document (`coverImage`, `description`, `textContent`, `rkey`) schema/asset validation.
  - The `_site/` publish-directory allowlist.

---

## 5. Phased Delivery Plan

### Phase 1: Eleventy Foundation and Landing Page Migration (Complete)

- **Tasks:**
  - Add `package.json` (`@11ty/eleventy`), `eleventy.config.js`, and the `src/` directory layout.
  - Migrate `docs/index.html` and `docs/accessible.html` into `src/_data/landing.json` plus shared visual and accessible Nunjucks layouts.
  - Generate `/index.html`, `/accessible.html`, `/index.html.md`, `/llms.txt`, `/llms-full.txt`, and `<link rel="alternate" type="text/markdown" href="./index.html.md">`.
  - Migrate `docs/telescope-calculator/` to `src/tools/telescope-calculator/` using the shared `tool` layout and auto-generated zero-JS `accessible.html` overview + `index.html.md`.
  - Update `.github/workflows/pages.yml` to build `_site/`, run `node --test "tests/**/*.test.js"`, and upload `_site/` with `include-hidden-files: true`.
  - Remove committed `docs/` once output parity and tests pass against `_site/`.
- **Exit criteria:** Full visual/content parity with the existing landing page and calculator; `docs/` retired; all existing and new `node:test` gates pass against `_site/`.

### Phase 2: Project Description Pages and Documentation Sections (Complete)

- **Tasks:**
  - Add `src/projects/<slug>.md` collection feeding both homepage Open Source Bento cards and `/projects/<slug>/` (`index.html`, `accessible.html`, `index.html.md`).
  - Add `src/docs/<project>/*.md` nested collection with ordered sidebar navigation, breadcrumbs, previous/next links, and heading anchors (linearized cleanly in `accessible.html`). Mark documentation landing pages (`/docs/<project>/`) as Standard.site-eligible while excluding nested docs leaf subpages.
  - Expand `/llms.txt` and `/llms-full.txt` into structured sections (Home, Projects, Docs, Tools).
- **Exit criteria:** Adding a Markdown file under `src/projects/` or `src/docs/<project>/` automatically produces all three page outputs and updates `/llms.txt`, `/llms-full.txt`, and homepage links.

### Phase 3: Technical Articles, Syntax Highlighting, and Accessible SVGs (Complete)

- **Tasks:**
  - Add `src/articles/<slug>.md` collection and `/articles/` index (`index.html`, `accessible.html`, `index.html.md`).
  - Configure `markdown-it` with class-based `highlight.js` (or `prismjs`) and `light-dark()` CSS tokens.
  - Implement build-time `svgFigure` shortcode/transform enforcing `<title>`/`<desc>` and emitting text equivalents in `accessible.html` and `index.html.md`.
- **Exit criteria:** Sample article with code blocks and an inline SVG passes strict CSP (`style-src 'self'`, `img-src 'none'`), renders readable descriptions in `accessible.html` and `index.html.md`, and fails the build if SVG accessibility metadata is missing.

### Phase 4: Standard.site Publication, Document Generation, and Remote PDS Sync (Complete)

- **Tasks:**
  - Add `src/_data/publication.json` (`description`, `icon`, `basicTheme`) and `src/standard-site/` blob assets (`icon` ≥256×256 square, default/per-page `coverImage` <1 MB).
  - Implement `scripts/assign-rkey.js` to mint stable ATProto TID `rkey` values into frontmatter for articles, project pages, documentation landing pages, and tool overviews.
  - Emit `<link rel="site.standard.document">` in eligible page `<head>` tags and write `.cache/standard-site-manifest.json` with validated publication and document records (including `description`, `coverImage`, and plain-text `textContent`).
  - Implement `scripts/sync-standard-site.js` (uploading blobs via `com.atproto.repo.uploadBlob` on content-hash change, upserting publication and document records via `com.atproto.repo.putRecord`, supporting `--dry-run`, with `node:test` unit tests over mocked XRPC transport) and add the post-deploy CI job gated to `push` on `main`.
- **Exit criteria:** Manifest validates `site.standard.publication` (`icon`, `description`, `basicTheme`) and `site.standard.document` (`coverImage`, `description`, `textContent`) schemas, `--dry-run` reports exact blob/record diffs, and CI sync runs only after `deploy-pages` succeeds on `main`.

### Phase 5: Interactive Tools and Games Convention + Cross-Repo Docs (Future)

- **Tasks:**
  - Standardize the `src/tools/<slug>/` blueprint for `slide-rule`, `pq-monitor` (complete — see `plans/PQ-MONITOR.md` for the scheduled GitHub Actions collector and `connect-src 'none'` static snapshot), and future tools or games (shared shell, keyboard/ARIA checklist, auto-generated `accessible.html` manual and `index.html.md`).
  - Build the [slide rule tutorial](SLIDE-RULE-TUTORIAL.md) as an Eleventy companion with shared simulator geometry and visual, plain HTML, and Markdown views (implemented on `codex/slide-rule-tutorial`).
  - Optional release automation to pull upstream `README.md` or `docs/` from project repositories (`keytog`, `sothspell`, `getael`) on release.
- **Exit criteria:** New tools/games drop into `src/tools/<slug>/` with zero boilerplate duplication and automatic `/llms.txt`, `/llms-full.txt`, `accessible.html`, and Standard.site overview registration.

---

### Phase 6. Site review and repairs

The [review backlog](PHASE-6.md) records the 2027-01-01 findings against `dev` at `c74855f`. SITE-T1 through SITE-T6 passed local verification on `codex-site-review`. SITE-T7 starts the next repair cycle with telescope and array models.

## 6. Locked Decisions

1. **Retire `docs/` in Phase 1:** Committed `docs/` is removed once Phase 1 parity passes; CI-built `_site/` is the sole published output.
2. **Markdown companions:** Every page emits `/<path>/index.html.md` uniformly, paired with `<link rel="alternate" type="text/markdown" href="./index.html.md">` in `<head>`, plus site-wide `/llms.txt` and `/llms-full.txt`.
3. **Standard.site document scope:** Emitted for articles, project pages, documentation landing pages, and tool overviews (nested docs leaf subpages excluded).
4. **Standard.site media and metadata:** `site.standard.publication` includes `icon`, `description`, and `basicTheme`; `site.standard.document` includes `coverImage` and `description`, with blob source images stored under `src/standard-site/` outside `_site/`.
