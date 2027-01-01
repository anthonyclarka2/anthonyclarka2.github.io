# jarvisclark.com site context

This Eleventy site publishes a portfolio, project pages, documentation, articles and three browser tools. Work from `dev` in a task worktree. `main` serves production. See the [roadmap](plans/ROADMAP.md) for delivery history.

## Build and verify

Use Node.js 24 or later. Install the locked packages with `npm ci --ignore-scripts`. Run `npm run build && npm test` after edits. Tests read the generated site and manifest, so a stale build can hide failures.

Use `npm start` for a local preview. The content security policy blocks the Eleventy reload client on plain pages and its WebSocket on visual pages. Refresh manually. Check the built files separately when investigating policy warnings.

## Content and shared behavior

- Edit homepage cards and contacts in `src/_data/landing.json`. Keep tool links consistent with `src/_data/tools.json`. Site identity and publication metadata live in `site.json` and `publication.json` in the same directory.
- Author pages under `src/projects/`, `src/docs/` and `src/articles/`. Follow the [authoring guide](src/docs/site/authoring.md) for frontmatter, drafts and diagrams. Check navigation at each depth when editing `src/generated/` or `src/_includes/layouts/`.
- Each route has a visual page, a script-free `accessible.html` and an `index.html.md` companion. Check both directions and the Markdown indexes at `/llms.txt` and `/llms-full.txt`. Low vision (`?view=accessible`) changes the visual page. The plain companion has its own URL.
- Shared theme, preferences and styles live in `src/assets/`. Keep scripts and styles external. Register new public assets in `eleventy.config.js` and update the exact inventory in `tests/site-build.test.js`. Only `_site/` goes to Pages.

## Tools

- **Telescope calculator** uses SI units internally. Keep `src/tools/telescope-calculator/calc.js`, the chart, announcements and tool metadata consistent. Test invalid input and recovery with a reference selected.
- **PQ monitor** renders snapshots from `src/_data/pq-monitor/`. The [weekly workflow](.github/workflows/verify-pq-monitor.yml) runs live checks and proposes changes to `dev`. Even `--dry-run` contacts outside services. Use the offline tests for routine changes. See the [monitor plan](plans/PQ-MONITOR.md) for collection and diagnostic checksums.
- **Slide rule** uses `rule669.js` for the K&E 4181-3 faces. The parser and planner supply stages to the renderer and timeline. See the [instrument notes](plans/ISSUES.md) for scale layout and the [tutorial brief](plans/SLIDE-RULE-TUTORIAL.md) for lessons. Edit `src/tools/slide-rule/tutorial/lessons.md` for all three tutorial views.

## Release and handoff

The [Pages workflow](.github/workflows/pages.yml) tests PRs. A push or manual deployment on `main` can publish and then sync Standard.site records. Keep stable record keys. Local builds write `.cache/standard-site-manifest.json` outside the public site. A build does not sync records.

On 2027-01-01, `codex-site-review` passed 360 tests and local Chromium checks for the [six P0 fixes](plans/PHASE-6.md). No deployment or live collection ran. Next open item is SITE-T7. The simulator still needs mobile layout and physical touch checks. The tutorial closing link awaits live verification.
