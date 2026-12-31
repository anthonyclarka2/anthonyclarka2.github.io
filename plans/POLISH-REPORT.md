# Next Steps & Polish Report: Interactive Mechanical Explainer Craft

Benchmarking the **K&E 4181-3 Slide Rule Simulator** against top-tier interactive mechanical explainers:
- **How Enigma Works** (`https://raemond.com/enigma/` and `/enigma/machine.html`) by Raemond Bergstrom-Wood
- **Mechanical Watch** (`https://ciechanow.ski/mechanical-watch/`) & **Gears** (`https://ciechanow.ski/gears/`) by Bartosz Ciechanowski
- **Explorable Explanations** (Bret Victor / `worrydream.com`), **samwho.dev**, and **Curta / Antikythera** web simulators

---

## 1. Best Practices Observed Across Benchmark Sites

| Pattern | How Benchmark Sites Do It | Current Slide Rule State | Opportunity |
| --- | --- | --- | --- |
| **1. Color-Coded Prose-to-Diagram Binding** | `raemond.com/enigma/` styles inline prose keywords (`entry contact` in orange, `leaves` in blue) to match the glowing circuit traces. `ciechanow.ski/mechanical-watch/` color-codes part names directly to canvas fills so readers never have to memorize jargon. | Working log sentences (`"Move the C scale to 3.7 on the D scale."`) are plain text; scale colors live only on the SVG. | Tint scale badges (`C`, `D`, `LL3`, `SRT`) and target numbers inside the Working log and Result card to match the exact cyan/amber highlight colors on the rule. |
| **2. Direct Tactile Manipulation** | `ciechanow.ski` lets users drag springs, gears, and sliders directly at 60 fps with elastic/detent feel. `raemond.com/enigma` lets users click keys, drag a key-travel slider to watch pawls step, and plug cables into sockets. | Playback is transport-driven (`Play`, `Step`, `Scrub`). Users cannot yet grab the `#slide` or `#cursor` directly to experiment by hand. | Make `#slide` and `#cursor` directly draggable via Pointer Events, updating a live readout of aligned values across active scales and pausing any running animation. |
| **3. X-Ray / Layered Reference Overlays** | `raemond.com/enigma` provides a continuous `see-through` slider to fade the bakelite casing and expose internal wires. `ciechanow.ski/gears` offers independent toggle buttons (`pitch circle`, `base circle`, `touch`) to turn geometric overlays on/off. | `#focus-circle`, `.scale-num.is-lit`, and `#reading-guides` are always shown together during playback. | Add a **Reference Overlays / Minor Steps** toggle bar: (a) *Beginner / Minor Steps* toggle (show/hide counting beats for advanced users), (b) *Log Distance Bars* X-ray overlay showing `log10(a) + log10(b)` as physical coloured length bars above `C` and `D`! |
| **4. Progressive Disclosure (Bottom-Up Essay)** | Both `enigma` (10 chapters: battery+bulb → 6-letter box → 1 rotor → reflector → 3 rotors → plugboard) and `mechanical-watch` (14 chapters) build mental models one mechanism at a time before handing the user the full machine. | The *Why This Instrument Is Interesting* panel is static prose at the bottom of the page. | Pair each short paragraph in Section 05 with a one-click **"Try on rule"** mini-demo button (`2.5 * 3.7`, `8 * 9` right-index wrap, `sin(30)`, `ln(20)`, `2 ^ -2`) or inline interactive widget. |
| **5. Optical Loupe / Dual-Scale Context** | `ciechanow.ski/gears` keeps flattened arc-length traces and live numeric readouts (`90°/s`, `7.5 rpm`) anchored right beside the moving geometry. | When zoomed in (`CLOSE_FACTOR = 2.5`), the left-hand scale legends (`C`, `D`) scroll out of view on the left. | Pin a sticky left-hand **Scale Legend Gutter** (or render an optical magnifying **Cursor Loupe** inset) so the user always sees which row is `C`, `D`, `CI`, or `LL3` even when zoomed on `9.25`. |
| **6. Shareable URL State & Challenges** | `raemond.com/enigma/machine.html` encodes machine state and challenge messages into the URL hash (`#k=...&m=...`) with copyable links and preset challenges (*Greetings from Bletchley Park*). | Calculations reset to `2.5 * 3.7` on reload. | Sync `?expr=...&face=...` via `history.replaceState` so any calculation (and `face`) can be bookmarked or shared as a direct link. |
| **7. Touch & Ergonomic Craft** | `ciechanow.ski` uses `40×40px` slider knobs for effortless touch scrubbing and provides a global pause/reduced-motion option. | Scrub ticks are `2px × 8px` (`9px` container), which is crisp visually but small for touch tapping. | Increase hit-target padding on `#scrub-ticks` (invisible `24px` tap targets around each tick) and add keyboard `0–9` / `Home` / `End` jump shortcuts. |

---

## 2. Prioritized Polish Roadmap (Three Shapes) — Status: Implemented

### Minimal (Implemented)
1. **URL Query Sync (`?expr=...&face=...`)**: Read initial expression from `URLSearchParams` on load and sync on input so every calculation is shareable (`Copy link` button included).
2. **Color-Coded Scale Badges in Working Log**: Render `C`, `D`, `LL3`, `SRT` in `#log` as pill badges matching the SVG's cyan/amber highlights (`raemond.com` / `ciechanow.ski` prose-to-canvas binding).
3. **Minor-Steps Toggle ("Guided steps")**: Filter `beats.filter((b) => !b.minor)` before `createBeatTimeline()` when an advanced user toggles off minor counting beats.

### Ideal (Implemented)
1. **Direct Drag on `#slide` and `#cursor`**: Pointer-capture horizontal dragging on `#slide` and `#cursor` with edge clamping, live hairline readout (`#live-readout`), and automatic cancellation of running playback.
2. **Sticky Scale Legend Column (`#rule-legends`)**: Keep the left legend column (`LL02..LL2` / `LL01..LL1`) pinned on the left edge of `.rule-stage` during horizontal scroll/zoom so row names never disappear off-screen.
3. **"Logarithmic Distance X-Ray" Overlay (`#toggle-xray`)**: Draws coloured length bars above `C` and `D` showing `log10(a) + log10(b)` adding end-to-end.

### Lateral (Implemented)
- **Optical 3× Magnifying Loupe (`#toggle-loupe`) + "Bench Challenge" Mode (`#toggle-challenge`)**: Keeps the entire 10-inch rule framed at 1:1 width while moving a circular 3× magnifying loupe (`#loupe-lens`) over the focus point, paired with a 5-level interactive *Slide Rule Bench Challenge* (`challenge.js`) where users drag the slide and cursor themselves to hit target readings before revealing the answer.
