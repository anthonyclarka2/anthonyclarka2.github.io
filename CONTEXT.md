# Context: Slide Rule Worktree (`antigravity-slide-rule-scales`)

- **Instrument:** 10-inch K&E 4181-3 Log Log Duplex Decitrig (21 verified rows across Front and Back faces, 1-decade axis).
- **Theme:** Aligned with `anthonyclarka2.github.io` Hybrid C (Wayfinder Windowed Bento) with `light-dark()`, `[data-theme]`, and Low-Vision Mode (`?view=accessible`).
- **Beat Choreography:** Semantic `stages` in `plan.js` expand via `render.buildBeats()` into fine-grained beats (`intro` scale glow, step-by-step `countSteps`, freely moving `#focus-circle`, and progressive `readingSteps`), driven by `createBeatTimeline()` with 500ms interior pauses.
- **Polish Features Implemented (Minimal / Ideal / Lateral):** URL query sync + `Copy link`, color-coded `.scale-badge` pills in `#log`, `Guided steps` toggle (`filterBeats`), direct pointer drag on `#slide`/`#cursor` + live hairline readout, sticky `#rule-legends` gutter, `Log distance X-Ray` bars, `3× Loupe` lens, and 5-level `Bench Challenge` (`challenge.js`).

## Tutorial

- `codex/slide-rule-tutorial` adds `/slide-rule/tutorial/`, a plain accessible page and a Markdown companion. Start from the link in the simulator or serve the route with `npm start`.
- Last verified with `npm run build`, `npm test` (318 passing), and desktop and mobile Chrome. The public simulator URL returned HTTP 404 on 10 December 2026. After deployment, verify the URL serves the simulator before adding the closing link. See [tutorial brief](plans/SLIDE-RULE-TUTORIAL.md).
