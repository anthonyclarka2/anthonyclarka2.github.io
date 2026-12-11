# Context: Slide Rule Tutorial and Simulator

- **Instrument:** 10-inch K&E 4181-3 Log Log Duplex Decitrig (21 verified rows across Front and Back faces, 1-decade axis).
- **Theme:** Aligned with `anthonyclarka2.github.io` Hybrid C (Wayfinder Windowed Bento) with `light-dark()`, `[data-theme]`, and Low-Vision Mode (`?view=accessible`).
- **Beat Choreography:** Semantic `stages` in `plan.js` expand via `render.buildBeats()` into fine-grained beats (`intro` scale glow, step-by-step `countSteps`, freely moving `#focus-circle`, and progressive `readingSteps`), driven by `createBeatTimeline()` with 500ms interior pauses.
- **Polish Features Implemented (Minimal / Ideal / Lateral):** URL query sync + `Copy link`, color-coded `.scale-badge` pills in `#log`, `Guided steps` toggle (`filterBeats`), direct pointer drag on `#slide`/`#cursor` + live hairline readout, sticky `#rule-legends` gutter, `Log distance X-Ray` bars, `3× Loupe` lens, and 5-level `Bench Challenge` (`challenge.js`).

## Tutorial

- `/slide-rule/tutorial/` starts with a labeled slide-rule overview bento, followed by separate **Basics** and **Advanced** lesson bento sections. Part names sit above and below the drawing with short arrows; the slide and cursor are draggable and their labels move with them. Descriptions open in a panel beneath the diagram on hover/focus and stay open when clicked/tapped until toggled again. An open label glows its part. The rule carries C and D with the first lesson's numerals.
- The interactive page, zero-JavaScript accessible page, and Markdown companion are generated from `src/tools/slide-rule/tutorial/lessons.md`. Start from the simulator link or serve the route with `npm start`. See [tutorial brief](plans/SLIDE-RULE-TUTORIAL.md).
- Last verified with `npm run build`, `npm test` (326 passing), desktop and 375×812 screenshots, glow on hover and click, glow clearing on leave and unpin, slider movement, a dispatched-pointer drag of the slide and cursor, and Lighthouse accessibility and best practices at 100%. The drag test stubbed `setPointerCapture`, so real touch and capture behaviour remain unverified: no physical touch device was available.
- Known limits: on phones the rule scrolls sideways inside its box, so the Slide, Scales and Index labels sit off-screen until scrolled. The cursor label can overlap the Index label when the cursor is dragged to the far right.
