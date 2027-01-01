# Plan: Scheduled Multi-Domain Post-Quantum Cryptography Monitor

This plan defines `/pq-monitor/`, a visitor-isolated, statically compiled post-quantum cryptography (PQC) readiness dashboard for `jarvisclark.com` backed by a polite, scheduled GitHub Actions collector.

---

## 1. Goal, Visitor-Isolation Invariant, and Non-Goals

**Goal.** Track post-quantum cryptography readiness across five domains—Git/SSH/YubiKey, TLS/HTTPS endpoints, DNS, Email, and Messaging/VPNs—and publish the verified snapshot as a unified `/pq-monitor/` tool (`index.html`, `accessible.html`, `index.html.md`, and Standard.site overview).

**Visitor-Isolation Invariant.**
Visitors loading or refreshing `/pq-monitor/` can **never** trigger any probe, webhook, or upstream network request:

- **Strict CSP:** `/pq-monitor/index.html` enforces `connect-src 'none'` (matching `src/_includes/layouts/tool.njk`), alongside `default-src 'none'`, `script-src 'self'`, `style-src 'self'`, and `img-src 'none'`.
- **Compile-time data baking:** Verified snapshots live in `src/_data/pq-monitor/` and are compiled by Eleventy into static HTML, `accessible.html`, `index.html.md`, and build-generated JS data. There is no runtime `fetch('./status.json')` on page load or refresh.
- **Zero visitor-reachable triggers:** All upstream checks run strictly out-of-band on a scheduled GitHub Actions workflow (with maintainer-only `workflow_dispatch`).

**Why GitHub Actions over Cloudflare Workers Cron.**
GitHub Actions on this public repository costs \$0/month (unlimited standard `ubuntu-latest` minutes) and provides full Node 24, `openssl`, raw TCP/22, and DNS tooling. Cloudflare Workers Free was ruled out due to its 10 ms CPU cap per invocation, blanket block on TCP connections into Cloudflare's own IP ranges, port 25 block, and lack of native TLS `ServerHello` key-share inspection tools.

**Non-Goals.**

- No live backend API, serverless proxy, or visitor-triggered refresh endpoint.
- No outbound TCP port 25 (SMTP MX) probing on GitHub-hosted runners (blocked by Azure runner egress policy; reserved for optional local/self-hosted checks).
- No noisy timestamp-only heartbeat PRs when PQ status has not changed.
- No client-side SPA framework or relaxation of the strict Content Security Policy.

---

## 2. Scheduled Verification Architecture

All automated probing lives in `scripts/verify-pq-monitor.js` and runs via `.github/workflows/verify-pq-monitor.yml`.

### Triggers and Concurrency

- **Schedule:** Weekly cron (`0 9 * * 1`, Monday 09:00 UTC).
- **Manual:** Maintainer-only `workflow_dispatch` with an optional `domain` input (`all`, `git`, `tls`, `dns`, `email`, `messaging`).
- **Concurrency:** `group: verify-pq-monitor`, `cancel-in-progress: false` so overlapping manual/scheduled runs serialize cleanly.

### Source-Protection and Politeness Guardrails

To ensure the monitor never overwhelms upstream servers:

- **Bounded execution:** Domains run sequentially; within a domain, target concurrency is capped at `<= 2` with `>= 500–1000 ms` per-host pacing between requests (no unbounded `Promise.all` bursts).
- **Explicit identification and strict timeouts:** HTTP requests send `User-Agent: jarvisclark-pq-monitor/1.0 (+https://jarvisclark.com/pq-monitor/)`. All TCP, TLS, DNS, and HTTP operations use strict `6–8 s` timeouts.
- **Conservative retries:** At most `1` retry on transient socket reset; **never** retry HTTP `429` or `403` responses.
- **Conditional HTTP checks:** Documentation and release checks use `HEAD` (falling back to `GET` only when `HEAD` returns `405`/`501`) and cache `ETag` / `Last-Modified` validators to minimize payload transfer.
- **Failure isolation:** If a transient network error or timeout occurs for a target, preserve the last-known-good state in `src/_data/pq-monitor/` and emit diagnostics in the GitHub Actions job summary rather than corrupting committed data.

### Diff-Only PR Policy

- Separate **semantic PQ payload** (algorithms, compliance flags, banners, versions, doc availability) from run heartbeat metadata (`lastChecked`).
- Maintain `lastChanged` per domain/dataset; update it **only** when the semantic payload differs from the committed snapshot.
- If the semantic payload is unchanged, exit `0` with no commit and no PR.
- If the semantic payload changed:
  1. Update `lastChanged` and the affected domain JSON under `src/_data/pq-monitor/`.
  2. Run `npm run build && npm test`.
  3. Create or update a single rolling PR (`chore/pq-monitor-update`) targeting `dev`.

---

## 3. Unified Data Model and Eleventy Multi-Output Contract

### Source Data (`src/_data/pq-monitor/`)

Authoring data stays outside `_site/` under `src/_data/pq-monitor/`:

- Per-domain JSON manifests (e.g., `git.json`, `tls.json`, `dns.json`, `email.json`, `messaging.json`) plus `src/_data/pqMonitor.js` to aggregate and normalize views for Eleventy templates.
- Every tracked item carries an explicit `verificationMethod`:
  - `"live-probe"` — verified directly over TCP/TLS/DNS/SSH by `scripts/verify-pq-monitor.js`.
  - `"spec-and-release"` — tracked via conditional HTTP checks against official vendor documentation, changelogs, or release advisories (never presented as a wire probe).

### Tool Files (`src/tools/pq-monitor/`)

Structured per `src/tools/README.md`:

- `src/tools/pq-monitor/index.njk` — uses `layout: layouts/tool.njk`, `permalink: /pq-monitor/index.html`, strict CSP (`connect-src 'none'`), domain tabs, interactive visual view, and Screen Reader & Low-Vision Mode (`>= 44 px` targets, linearized semantic flow, WCAG AAA contrast).
- `src/tools/pq-monitor/accessible.njk` — uses `layout: layouts/base-accessible.njk`, `permalink: /pq-monitor/accessible.html`, rendering a zero-JS semantic report across all domains at build time.
- `src/tools/pq-monitor/index.html.md.njk` — uses `toolMarkdown(...)`, `permalink: /pq-monitor/index.html.md`, including Markdown status summary tables.
- `src/tools/pq-monitor/status-data.js.njk` — compiles `src/_data/pq-monitor/` into `/pq-monitor/status-data.js` at build time so interactive client JS reads one single source of truth with zero runtime `fetch()` and zero manual `status.json`/`data.js` drift.
- `src/tools/pq-monitor/check-pq.sh` checks local SSH and GnuPG capabilities. Card access requires `--card`. GnuPG can start helpers and write local state. Update `scripts/check-pq.sha256` after reviewing script changes. The Pages build pins the source and checksum links to `GITHUB_SHA`.

### Eleventy and Site Integration Notes

- Register `pqMonitor` in `src/_data/tools.json` with `standardSiteEligible: true` and a minted TID `standardSiteRkey` via `scripts/assign-rkey.js`.
- Update `eleventy.config.js`:
  - Generalize `buildStructuredLlmsTxt` and `buildStructuredLlmsFullTxt` to iterate `Object.values(tools)` instead of hardcoding `tools.telescopeCalculator`.
  - Add explicit `addPassthroughCopy` entries for `src/tools/pq-monitor/` static JS/CSS and `check-pq.sh`.
- Update `tests/site-build.test.js` explicit `_site/` allowlist and assert `connect-src 'none'` on `/pq-monitor/index.html`.
- Note: `tests/landing.test.js` currently forbids `/pq-git/i` and `/PQ tracker/i` on the landing page until `/pq-monitor/` is ready to be linked from `src/_data/landing.json`.

---

## 4. Phased Delivery Plan

### Phase 1: Collector Foundation + Domain 1 (Git, SSH & YubiKey) (Complete)

- **Tasks:**
  - Build `scripts/verify-pq-monitor.js` with polite concurrency/pacing, conditional HTTP (`HEAD`/validator caching), semantic diff comparator, and `.github/workflows/verify-pq-monitor.yml` (weekly cron + maintainer `workflow_dispatch`, rolling PR `chore/pq-monitor-update` to `dev`).
  - Port `.worktrees/pq-git-tracker` into `src/tools/pq-monitor/` and `src/_data/pq-monitor/git.json` (YubiKey OpenPGP/FIDO2, GnuPG `gpg-agent`, macOS & Homebrew OpenSSH, 6 Git hosts via raw TCP/22 SSH `KEXINIT` + Homebrew OpenSSH API + doc checks, plus `check-pq.sh` local macOS overlay).
  - Remove `fetch('./status.json')`; wire build-generated `status-data.js` under `connect-src 'none'`.
  - Update `eleventy.config.js`, `src/_data/tools.json`, and `tests/site-build.test.js`; retire `.worktrees/pq-git-tracker` once merged to `dev`.
- **Exit criteria:** `npm run build && npm test` passes with zero leaks and `connect-src 'none'`; mocked unit tests cover SSH `KEXINIT`, pacing, and diff-only PR gating; `/pq-monitor/` renders Domain 1 in visual, accessible, and Markdown forms.

### Phase 2: Domain 2 (TLS / HTTPS Endpoints) (Complete)

- **Tasks:**
  - Add TLS 1.3 handshake probe module inspecting `X25519MLKEM768` / `MLKEM` key shares, negotiated cipher/group, and certificate chain algorithm readiness across curated web and cloud targets.
  - Add `src/_data/pq-monitor/tls.json` and the TLS tab/section in `/pq-monitor/`.
- **Exit criteria:** Mocked TLS probe unit tests pass; Domain 2 renders in visual, accessible, and Markdown outputs under `connect-src 'none'`.

### Phase 3: Domain 3 (DNS) (Complete)

- **Tasks:**
  - Add DoT (port `853`) and DoH (port `443`) PQ TLS transport probes for major resolvers (e.g., Cloudflare, Google, Quad9).
  - Add `spec-and-release` tracking for DNSSEC post-quantum algorithm standardization/readiness.
  - Add `src/_data/pq-monitor/dns.json` and the DNS tab/section in `/pq-monitor/`.
- **Exit criteria:** Mocked DoT/DoH probe unit tests pass; Domain 3 renders with explicit `live-probe` vs. `spec-and-release` labels.

### Phase 4: Domain 4 (Email) (Complete)

- **Tasks:**
  - Add DNS checks for `MX`, `MTA-STS`, `TLSA`/DANE, `DKIM`, and `DMARC`, plus PQ TLS probes on submission/IMAPS ports (`465`, `587`, `993`).
  - Track OpenPGP RFC 9980 and S/MIME PQC readiness as `spec-and-release`.
  - Document outbound port `25` runner restriction clearly in UI/Markdown and keep any port-25 MX probing strictly optional for local/self-hosted runs.
  - Add `src/_data/pq-monitor/email.json` and the Email tab/section in `/pq-monitor/`.
- **Exit criteria:** Mocked DNS/submission/IMAPS probe unit tests pass; Domain 4 renders cleanly without attempting port-25 egress in GitHub Actions.

### Phase 5: Domain 5 (Messaging & VPNs) + Landing Integration (Complete)

- **Tasks:**
  - Add `spec-and-release` tracking for Signal (`PQXDH`/`SPQR`), Apple iMessage (`PQ3`), and WireGuard/Tailscale/Mullvad PQ tunnels via conditional HTTP checks against official docs/releases/advisories.
  - Add `src/_data/pq-monitor/messaging.json`, the Messaging & VPNs tab/section in `/pq-monitor/`, and link `/pq-monitor/` from `src/_data/landing.json` (updating `tests/landing.test.js` accordingly).
- **Exit criteria:** All 5 domains pass `npm run build && npm test`, scheduled dry-run via `workflow_dispatch` succeeds, and `/pq-monitor/` is linked from the homepage.

---

## 5. Verification Gates (`node:test`)

- **Collector unit tests:** Mocked probes for SSH `KEXINIT` parsing, TLS handshake parsing, DNS/DoH parsing, polite rate-limiter/pacing (`<= 2` concurrent, `>= 500 ms` gap), conditional HTTP (`HEAD`/`ETag`), and semantic diff comparator (verifying no PR when only `lastChecked` changes).
- **Site & CSP tests:** `npm run build && npm test` verifying `connect-src 'none'` on `/pq-monitor/index.html`, zero `<script>` or `style=` on `/pq-monitor/accessible.html`, valid `/pq-monitor/index.html.md` + `/llms.txt` + `/llms-full.txt`, Standard.site manifest entry, and strict `_site/` allowlist.
- **Workflow smoke test:** Maintainer `workflow_dispatch` dry-run confirming zero unhandled errors and clean no-op exit when status is unchanged.

---

## 6. Locked Decisions

1. **Scheduler:** GitHub Actions on this public repo (`$0/month`), chosen over Cloudflare Workers Cron.
2. **Visitor isolation:** `connect-src 'none'` + build-time compiled snapshots; visitors never trigger probes.
3. **Cadence & PRs:** Weekly cron (`0 9 * * 1`) + maintainer-only `workflow_dispatch`, opening/updating a rolling PR to `dev` only when semantic PQ status changes.
4. **Routing:** Unified `/pq-monitor/` tool under `src/tools/pq-monitor/` with Git/SSH/YubiKey ported first as Domain 1.
5. **Scope:** Five domains—Git/SSH/YubiKey, TLS/HTTPS, DNS, Email (without GitHub-hosted port-25 probing), and Messaging/VPNs (`spec-and-release`).
