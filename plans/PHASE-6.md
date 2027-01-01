# Phase 6. Site review and repair backlog

Reviewed 2027-01-01 on `dev` at `c74855f`. The file tree matched `origin/main` at `0eeca12`. Line numbers refer to that revision. [PR #29](https://github.com/anthonyclarka2/anthonyclarka2.github.io/pull/29) was open against `dev`. It changes DNS, Git and TLS snapshots only. No open GitHub issues appeared.

**P0 complete locally.** SITE-T1 through SITE-T6 passed local verification on `codex-site-review`. The findings below describe the original revision. P1 starts with SITE-T7. P2 covers hardening, verification and optional content. Priority reflects user impact.

Each unchecked item describes future work. Start each behavior fix with a failing test. Use the existing Node suite for pure functions and build outputs. Use a browser for focus, layout and interaction. The [audit crosswalk](#attachment-crosswalk) accounts for all 24 items in `jarvisclark01.md`.

## P0. Verified locally

- [x] SITE-T1 Prevent an infinite chart loop at zero wavelength.

  `src/tools/telescope-calculator/index.njk:68` permits zero. With a positive reference and the default aperture, the plot includes zero and a positive value. In `calc.js:355-396`, the logarithm and padding produce bounds of negative and positive infinity. Incrementing negative infinity cannot advance the grid loop. I evaluated the bounds with `[0, 4.5]` without running the unbounded loop.

  Require positive wavelength and distance after unit conversion. Reject nonfinite results and underflow before plotting. Guard both axis bounds and cap grid iterations. Test zero with and without a reference, tiny inputs, overflow and recovery to 550 nm. The chart must stay responsive and announce invalid input.

- [x] SITE-T2 Replace the remote shell pipeline and qualify the Mac audit guarantees.

  `src/tools/pq-monitor/index.njk:154-155` pipes a mutable download directly to a shell. The reader cannot review the bytes first. `check-pq.sh:2-4,26-34,52-70` queries local binaries, configuration and a smart card. [GnuPG can start helper processes](https://gnupg.org/documentation/manuals/gnupg.pdf#page=161). ShellCheck passed. That result cannot establish zero writes or zero network access.

  Link to a versioned source and download. Show separate save, verify, inspect and run steps. Provide an independently authenticated digest or signature. Describe exactly which commands run. Make card inspection optional.

  Test with isolated homes and stub binaries, including missing tools, card errors and JSON escaping. Check the output with `parseLocalAudit`. Reject generated instructions that pipe a download into a shell.

- [x] SITE-T3 Route each plain link to its intended destination.

  `src/pages/accessible.njk:33-38` hardcodes the telescope overview inside the tool loop. Both the PQ and slide-rule links silently open the wrong manual. Chromium reproduced this on the local build. The [public homepage](https://www.jarvisclark.com/accessible.html) also lists the same target three times. Derive each destination from `tool.href` and give each link a unique accessible name.

  The secondary navigation in `src/generated/accessible-pages.njk:14-18` emits `../../accessible.html` for the authoring guide. It resolves to missing `/docs/accessible.html`. The breadcrumb correctly uses three parent segments. Render the nav from the current pagination item. Check both home links at each depth. Resolve all internal links and fragments and assert destination identity for all 14 page pairs. A successful HTTP response alone would miss the first bug.

- [x] SITE-T4 Preserve mail evidence across partial failures.

  `scripts/pq-probes/email-probe.js:7-19,35-58,79-85` maps MX priority zero to 999. A local fixture with priorities 0 and 10 selected the backup. A single successful lookup can mark the whole result good. Reconciliation then writes false for unrelated failures and retains an old MX when the new answer has none.

  Keep per-field outcomes for success, confirmed absence and unknown. Validate record types, handle null MX and prefer the lowest numeric priority. Separate DMARC presence from enforcement, MTA-STS discovery from policy mode, and TLSA presence from authenticated DANE. Date stale evidence. Test partial timeouts, empty answers, aliases and multiple MX hosts. Include `p=none`, testing mode and unauthenticated TLSA. See [SMTP](https://www.rfc-editor.org/rfc/rfc5321.html#section-5), [DMARC](https://www.rfc-editor.org/rfc/rfc9989.html), [MTA-STS](https://www.rfc-editor.org/rfc/rfc8461.html) and [DANE](https://www.rfc-editor.org/rfc/rfc7672.html).

- [x] SITE-T5 Finish every monitor run or report failure.

  `scripts/pq-probes/ssh-kex.js:56-98` and `tls-kex.js:228-305` handle timeout and error but omit early EOF and close. Both promises stayed pending when mock sockets emitted `end` and `close` before a complete response. An unfinished promise alone cannot keep Node running. CI can miss later domains and the final summary.

  Settle once on every terminal event. Bound accumulated input and total elapsed time. Require a final result for each selected domain in `scripts/verify-pq-monitor.js:338-389`. Test fragmented input, early close, timeout followed by close, and complete failure with fake sockets. Preserve prior values and make an incomplete run fail visibly.

- [x] SITE-T6 Correct telescope units and collecting area.

  In `src/tools/telescope-calculator/calc.js:471,481,511-513`, the subtitle divides by AU even with another unit selected. Chromium showed `0.1202 light-min` for one light-minute. The chart description formats a distance in AU as metres. With the default optics, the car reference announced `358.6 µm` instead of about 53.65 million metres. The label also says 4 m for a 4.5 m value at line 246.

  Lines 547-572 credit the array with one dish's area. Four unobstructed 8 m dishes collect about 201 m² geometrically. The note says 50.3 m². Convert SI values once at display time. Label per-dish and total area separately. Check all three distance units, chart text, live regions and changes to dish count.

## P1. Correctness and access

- [ ] SITE-T7 Separate the single aperture model from array fringe spacing.

  `src/tools/telescope-calculator/calc.js:146-149,350-351,452-463` uses the aperture coefficient for both instruments. `tests/telescope-calculator.test.js:81-99` locks in the resulting ratio. `index.njk:20-24,223-252` equates the array with a filled mirror and misstates the orientation.

  Keep the circular Rayleigh estimate at 1.22 λ/D. Label λ/B projected on the sky as fringe spacing along the projected baseline. The projection is longest perpendicular to the line of sight. Explain how sampling and weighting affect the synthesized beam. Distinguish feature separation from detection. Distinguish the effect of short baselines on recoverable scale from the grating lobes of periodic arrays.

  See [NJIT on projection](https://ovsa.njit.edu/data/web/radio%20astronomy.pdf#page=50) and [NRAO on angular scales](https://science.nrao.edu/facilities/vla/docs/manuals/oss/performance/resolution).

  Update `src/_data/tools.json:12-78`, the chart, ratios, text and all companions together. At 550 nm and 150 m projected baseline, expect 3.667 nanoradians regardless of aperture criterion. Test the inverse baseline relation. Replace the 800 m CHARA preset at `calc.js:238` with a documented example or label it hypothetical. [CHARA lists 331 m](https://chara.gsu.edu/instrumentation/chara-array) as its longest baseline.

- [ ] SITE-T8 Make invalid calculator states explicit.

  `calc.js:132-135,171-199,538-548,587-594` rounds 2.5 telescopes to three without an error. A distance of zero produced “0× better”. The existing 0.05 rad warning only covers a single aperture and wrongly equates approximation error with inability to resolve any pair.

  Honor integer steps. Distinguish disabled instruments from invalid input. Suppress affected results instead of silently substituting defaults. Compare angles directly. Warn separately for both models and distinguish approximate results from impossible values. Test 2, 2.5, 200, 201, a disabled array, empty inputs and both sides of the warning threshold.

- [ ] SITE-T9 Restore reflow at 320 CSS pixels.

  Nine documents exceeded the viewport on fresh Chromium loads. Plain widths were 333 px at home, 380 px in authoring, 388 to 436 px on four projects and 686 px on the monitor. The visual calculator reached 375 px and the simulator 576 px. Long URLs, code, tables, grid items and the rotated rule need separate treatment.

  Wrap prose and code in `src/assets/site.css:395-483`. Contain wide tables locally in `src/tools/pq-monitor/accessible.njk:55-214`. Allow tracks and result labels to shrink in `calc.css:76-95,283-314`. Rework the rotation and minimap bounds in `slide-rule.css:833,1006-1019`. Check the whole document at 320, 375, 760 and 1280 px, both themes and low vision. Keep required two-dimensional scrolling inside the diagram or table. See [WCAG reflow](https://www.w3.org/WAI/WCAG22/Understanding/reflow.html).

- [ ] SITE-T10 Keep keyboard focus visible in the simulator.

  At 320 px with the drawer closed, Tab reached Copy link at y = −373 and the expression at y = −346. `src/tools/slide-rule/slide-rule.css:1052-1077` moves the panel offscreen. `app.js:1162-1178` leaves its controls reachable. Synchronize visibility, inert state and focus. Restore focus on Escape and clear the mobile state on resize. Move the Copy link button outside the input label in `index.njk:49-57`.

  Provide non-drag controls for manual slide and cursor placement, as in the tutorial. Playback shortcuts at `app.js:1127-1152` only move between steps. Check a full challenge by keyboard and by discrete taps. Check pointer mapping after rotation. `clientToRule` at lines 882-890 uses the bounding rectangle without reversing the transform.

- [ ] SITE-T11 Retain focus after a PQ monitor selection.

  Enter on a focusable Git diagram node left focus on the document body in Chromium. `src/tools/pq-monitor/monitor.js:155-194,271-285` replaces the active subtree. Update in place or restore the equivalent control by stable ID within the active view. Test Enter, Space, repeated host changes and tab order in diagram and linear modes. Require one announcement per change.

- [ ] SITE-T12 Show exactly what the monitor verified.

  `src/_data/pqMonitor.js:10-27` returns the latest semantic change across domains or a fixed fallback date. `scripts/verify-pq-monitor.js:245-278,283-304,358-385` can finish with partial failures. GitHub reports success for the December 28 schedule. The built snapshot shows December 21. Neither establishes when each field last succeeded.

  Publish separate attempt, success, failure and stale states per domain. Keep the existing diff-only snapshot rule. A dated Actions summary linked from the static page can supply run health without heartbeat PRs. Never invent dates. Distinguish skipped, failed and unchanged checks.

  Test an unchanged run, one failed field, a missing input file and all probes failing. Make the job summary distinguish these outcomes.

- [ ] SITE-T13 Replace blanket compliance labels with evidence per capability.

  `src/tools/pq-monitor/accessible.njk:49-71,131,157` and `monitor.js:102-146,379-456` collapse distinct capabilities. `scripts/pq-probes/messaging-probe.js:6-13` checks document reachability only. `ssh-kex.js:134-139` inserts capability claims from a package version. `tls-kex.js:318-330` infers certificate support from a curve name and labels any public key RSA/ECC.

  Separate advertised exchange, observed server selection, authentication, certificate signature and document review. Report unknown when evidence is insufficient. Record the source and date for manually reviewed claims. Test a reachable document with unchanged evidence, an unknown certificate type, and mixed transport and signing support. Match visual, plain and Markdown labels. Keep a transient link error separate from a capability change.

- [ ] SITE-T14 Enforce the rate and cache contract for the monitor.

  `scripts/verify-pq-monitor.js:224-234` schedules by mail domain. Each worker launches three requests to the same DNS service in `email-probe.js:24-33`. Two domains can start six DNS calls together. `dns-probe.js:13,52-55` also bypasses per-destination scheduling. Workflow runners never restore the validators saved by the script.

  Pace individual requests by actual destination, including retries. Test the limits in `plans/PQ-MONITOR.md:40-48` with a fake clock and two domains. Persist only safe validators between trusted runs or narrow the caching claim. Check a second run with a 304 response.

- [ ] SITE-T15 Make scheduled PR updates repeatable.

  `.github/workflows/verify-pq-monitor.yml:53-70,99-117` starts on the event ref, normally `main`, and targets `dev`. The default [checkout](https://github.com/actions/checkout) fetches only the triggering commit. An existing branch can therefore fail the implicit [Git lease check](https://git-scm.com/docs/git-push#Documentation/git-push.txt---force-with-lease). This is a static risk. I did not push.

  Build the update from current `dev`. Fetch and verify the expected automation tip before any replacement. Preserve concurrent edits and refuse unexpected branch ownership. Test first creation, a second update to an open PR, a concurrent change and a no-op in a disposable local remote. Reconcile PR #29 before changing snapshot fields.

- [ ] SITE-T16 Deploy the tested artifact without competition from PR checks.

  `.github/workflows/pages.yml:10-19,38-81,100-120` puts PRs and production into one group. A newer PR can displace a pending deployment under [the default GitHub concurrency rules](https://docs.github.com/en/actions/concepts/workflows-and-actions/concurrency). Tests, artifact upload and sync also use three separate builds. The file allowlist runs only on the first.

  Isolate deployment concurrency. Upload the tested output and pass its exact manifest separately to sync after successful deployment. Keep the manifest outside Pages. Test overlapping PR and main events, a failed test, a failed deploy and a rerun. Reconcile manual main dispatch with the push-only promise in `ROADMAP.md:94`.

- [ ] SITE-T17 Compare Standard.site blobs by content and records by owned fields.

  `scripts/sync-standard-site.js:25-65` ignores the manifest digest. A dry run with a different mock blob reference, identical size and MIME type returned `unchanged`. Removed optional keys also escape comparison. Object key order can cause unnecessary writes.

  Compare the expected [blob CID](https://atproto.com/specs/blob) with the remote reference. Compare owned record fields structurally, including removed tags and dates. Test equal-sized different images, identical bytes, reordered keys, field removal and a second no-op sync. Dry-run decisions must match real writes against a mock client.

- [ ] SITE-T18 Fail safely when publication reads fail.

  `scripts/sync-standard-site.js:175-237` treats every 400 or 404 as absence, sends unconditional writes and includes raw remote errors in logs. It sets no explicit request deadline. Misclassified read errors can trigger writes, and a concurrent edit can disappear.

  Recognize only an explicit missing-record response. Stop on invalid requests, unexpected responses or identity mismatch. Bound requests, redact error bodies and use a record version precondition. Test missing versus malformed requests, timeouts, a changed remote version and safe retry after partial completion. Use mocks without credentials.

- [ ] SITE-T19 Separate slide-rule input errors from numeric error estimates.

  `src/tools/slide-rule/plan.js:2132-2170` stores relative error in the same field used for parse errors. `app.js:360-371,800-808` displays an empty alert for valid `2 / 8` and `sin(30)` in Chromium. `parser.js:294-308,346-395` accepts inherited function names and permits nonfinite arithmetic results. The planner threw a TypeError for `constructor(1)` and marked an overflowing product supported.

  Use an own-property check and distinct parse and measurement fields. Reject nonfinite intermediates. Clear old results after invalid input. Test valid, invalid, overflow and valid again through both typing and shared URLs. Preserve the arithmetic result for unsupported addition.

- [ ] SITE-T20 Check actual slide alignment and correct index instructions.

  `src/tools/slide-rule/challenge.js:77-106` accepts any slide displacement of at least five units if the cursor reads the target on fixed D. The first challenge passed with slide offset 6 and the cursor on D = 9.25. Verify both required alignments within a documented tolerance. Accept equivalent valid alignments. Check a wrong slide with the correct cursor and the reverse.

  `index.njk:193-195` uses the final magnitude to choose an index. The planner correctly uses normalized values. Explain why `0.8 / 2` uses the left index and `20 / 8` uses the right. Document the ranges and factors for S, T, SRT and LL rows. Keep the pictured right-end label distinct from its value of ten.

- [ ] SITE-T21 Preserve source meaning across published formats.

  `src/_lib/standard-site.js:34-50` strips literal code as HTML. The built article manifest says “inlined as SVG with and required” and loses the tags in its code example. Use Markdown tokens to preserve code and diagram text. Check the actual manifest for both tag names and the example.

  `eleventy.config.js:112-127` omits the articles index and rebuilds generic tool text for `llms-full.txt`. The PQ snapshot in `src/tools/pq-monitor/index.html.md.njk:6-61` disappears from that aggregate. Build from the published companions or shared renderers. Check all 14 sections and one distinctive value per page. Keep the separate nine-record Standard.site scope.

## P2. Hardening and follow-up

- [ ] SITE-T22 Reduce workflow permissions and dependency exposure.

  Both workflows use moving action tags and unrestricted `npm ci`. The scheduled job has write permissions throughout, including manual dry runs. PRs run live probes. Pin reviewed actions to full SHAs per [GitHub guidance](https://docs.github.com/en/actions/reference/security/secure-use). Keep installation and collection read-only. Disable persisted checkout credentials where unnecessary.

  Isolate trusted branch updates, use fixtures on PRs and require review for new destinations. The build and suite passed with lifecycle scripts disabled. Test that a dry run cannot write. Update tag-specific assertions in `tests/site-build.test.js:261-273`.

- [ ] SITE-T23 Constrain assets and verify publication boundaries continuously.

  `src/_lib/standard-site.js:70-99` resolves arbitrary paths, checks dimensions only for PNG, and accepts exactly 1,000,000 bytes despite the strict roadmap limit. Sync reads the file again at `scripts/sync-standard-site.js:64`. Restrict resolved paths to approved media, reject symlink escapes and validate bytes, dimensions and digest before upload. Test accepted formats and size boundaries with fixtures. This is hardening for authored inputs. I found no evidence of file disclosure.

  Keep the clean build and exact file inventory. Automate the successful draft marker check for articles, projects and docs, including manifest and aggregate text. Test a stale output file. Document that `src/assets` is copied wholesale at `eleventy.config.js:148`. Do not place drafts there.

- [ ] SITE-T24 Give repeated SVG elements unique identities.

  A fresh simulator render contained 9,585 elements named `tick` and three named `row-D`. See `src/tools/slide-rule/render.js:661-695,776-847,893` and the three drawings in `app.js:272-278`. Use classes for repeated marks and namespace referenced IDs per drawing. Check both faces, loupe and minimap after redraw. Verify every ARIA and clip reference resolves once.

  The article helper already adds a role and accessible name in `src/_lib/svg-figure.js:57-68`. Make repeated uses of the same figure unique. Document meaningful, decorative and interactive SVG requirements in the authoring guide. Require visible alternatives and keyboard controls where relevant.

- [ ] SITE-T25 Fix metadata and improve discovery.

  The build has no robots file, sitemap or canonical links. That does not establish an indexing failure. Four titles contain double-escaped ampersands, including both visual docs and both simulator views. Both tutorial titles match. Inspect `src/_includes/layouts/doc.njk:9-11`, `src/tools/slide-rule/index.njk:18-23` and `accessible.njk:21-25`. Escape exactly once and test browser title text.

  Generate canonical URLs from `src/_data/site.json`. Decide which equivalents share a canonical URL. Preserve independently useful plain manuals. Generate a sitemap and robots declaration from published paths. Update the file allowlist. Check canonical host redirects separately. Treat social cards and structured metadata as optional.

- [ ] SITE-T26 Correct navigation and network descriptions.

  The visual project and article breadcrumbs already link to their indexes. Add corresponding plain index links in `src/generated/accessible-pages.njk`. The tool header explicitly links to Plain Home at `src/_includes/layouts/tool.njk:31-43`. Prioritize the local manual there and retain a distinct home link. Remove adjacent duplicate headings in `src/pages/projects-index.njk:23-25` and `articles-index.njk:22-24`.

  Narrow `src/_data/tools.json:117` to the [interfaces controlled by connect-src](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Content-Security-Policy/connect-src). Explain that loaded tools calculate locally and the monitor uses built data. Avoid promising a fresh offline load. Check page requests during interaction and verify links with scripts disabled.

- [ ] SITE-T27 Verify domain mail policy separately with the owner.

  `src/_data/pq-monitor/email.json:63-73` reports negative flags for the site domain. T4 limits confidence in them. Compare the snapshot with provider settings and dated DNS evidence for MX, SPF, DKIM selectors, DMARC, MTA-STS and reporting. Assess DANE only where applicable. Record unknowns. Do not change routing or enforcement from this snapshot.

- [ ] SITE-T28 Expand project evidence if the owner wants a hiring portfolio.

  `src/projects/*.md` repeats the lead, language and repository metadata that the layouts already supply. Keep a single summary. Add one verified example per project covering keytog identity boundaries, sothspell walkthroughs, workflow gates and getael permissions. Standardize AT Protocol and language names. A monitor case study could show how partial failures affect publication. Add experience, availability or a CV only from owner-approved material.

## Attachment crosswalk

| Audit items        | Disposition                                                                                                                           |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------- |
| 01, 02, 03, 12, 24 | T7 confirms the model, labels and reference gaps.                                                                                     |
| 04, 05             | T2 and T3 confirm the instructions and wrong targets.                                                                                 |
| 06, 07             | No general loss of page context or missing simulator in the build. Both homes list three tools. T3 and T26 cover specific exceptions. |
| 08, 09, 10, 11     | T4, T12, T13, T26 and T27 separate collection defects, copy and external checks.                                                      |
| 13                 | Partial. A warning exists. T1 and T8 cover its limits and missing guards.                                                             |
| 14, 18, 19, 22, 23 | T28 is editorial and optional.                                                                                                        |
| 15, 16             | Existing controls work for the tested cases. T23 and T24 extend coverage.                                                             |
| 17, 20, 21         | T26 covers confirmed duplication, plain navigation and offline wording.                                                               |

## Original review verification

- `npm ci --ignore-scripts --no-audit --no-fund` installed 116 packages on Node 26.15.1. `npm audit` reported zero known vulnerabilities. `npm run build` and all 332 tests passed. ShellCheck and actionlint reported no findings. The package defines no formatter or linter commands.
- A separate build with a unique draft project marker emitted no marker in the site or sync manifest. All 14 Markdown links in `llms.txt` resolved locally. The build produced 14 visual and 14 plain pages. The Chromium scan inspected 311 links, including external links, and resolved local destinations only.
- Local headless Chromium used intercepted requests to the build with reduced motion. Right Arrow selected the TLS tab. Light theme and low vision persisted across navigation. T3, T6 and T8 through T11 record failures. These checks do not establish WCAG conformance.
- The 12 supported expressions in the supplied audit matched arithmetic and planned readings within 1e-9. Each had a compatible face, an in-range final cursor and a matching final graduation via `geometry.read`. Addition returned an unsupported operation. Division by zero and the natural log of zero returned domain errors. The parser uses recursive descent. These checks do not calibrate rendered pixels against a physical rule.
- With JavaScript disabled, all 14 plain pages showed a main heading and footer link. At 1280 px in dark mode, the homepage, three tools and tutorial fit the viewport. Their ARIA label and description references resolved.
- Remaining checks include screen readers, physical touch, zoom, contrast, other browsers, live headers, DNS, indexing, external links and deployment. I did not run live probes, execute the diagnostic script, write to a PDS or publish changes. Mock and source findings do not establish a compromise.

## P0 verification and handoff

On 2027-01-01, `npm run build && npm test` passed all 360 tests on `codex-site-review`. The build also passed with a CI revision supplied. ShellCheck, actionlint and the dependency audit reported no findings.

- T1 and T6 passed bounded chart tests and Chromium checks for invalid input, recovery, units, announcements and collecting area. Axis labels now share the length formatter.
- T2 passed isolated shell tests for optional card access, missing GnuPG and JSON escaping. The local download matched the SHA-256 checksum. Pages links use the GitHub revision. The preview uses local bytes and links to the main branch for comparison.
- T3 passed local link, fragment and companion checks across all 14 page pairs. Chromium followed all three manual links and the nested authoring link.
- T4 passed simulated DNS and policy checks. The monitor retains dated stale fields and separates policy and authentication evidence. Current snapshots still reflect earlier probes.
- T5 passed fake socket and offline CLI tests for deadlines, fragmented replies, early close, incomplete runs and preservation of failed snapshots.

Local verification excluded deployment, live probes, hardware card tests and remote publication. Before resuming, check PR #29 and run `npm run build && npm test`. SITE-T7 remains open. The owner decisions concern canonical treatment, domain policy and optional portfolio content.
