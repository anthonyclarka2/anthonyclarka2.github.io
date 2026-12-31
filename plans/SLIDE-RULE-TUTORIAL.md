# How a Slide Rule Works

## Teaching approach

Open with a working slide rule stripped down to two scales and a cursor. Let readers multiply before introducing logarithms. Each section pairs a short explanation with a diagram that answers one question. Use Enigma’s progression from a simple circuit to the full machine, Mechanical Watch’s practice of isolating and highlighting the active parts, and Gears’ progression from a visible change to the math behind it. [How Enigma Works](https://raemond.com/enigma/index.html) · [Mechanical Watch](https://ciechanow.ski/mechanical-watch/) · [Gears](https://ciechanow.ski/gears/)

| Lesson | What the reader does and learns |
|---|---|
| **Multiply with two scales** | Align the left index of movable **C** with **2** on fixed **D**. Move the cursor to **3** on C and read **6** on D. Name the slide, stock, index, and hairline as each becomes relevant. |
| **See why the spacing works** | Compare the lengths of `1 → 2`, `2 → 4`, and `4 → 8`. Show how equal distances represent equal ratios and why sliding adds distances to multiply. Introduce *logarithmic scale* after the visual explanation. |
| **Change ends and place the decimal** | Try `4 × 3` with the left index and see the result fall past D. Align the right index with **4** instead, read **1.2**, and use a rough estimate to place the decimal at **12**. Explain why **1.2**, **12**, and **120** share a graduation. |
| **Divide by reversing the alignment** | Set the cursor on D’s **8**, slide C’s **2** to the hairline, then read **4** on D under C’s left index. |
| **Read squares and square roots** | Introduce **A** alongside **D**. Show how two decades on A fit into one on D. Read `4² = 16` across the hairline, then reverse the reading for `√16 = 4`. |
| **Read a sine** | Introduce **S** on the back face. With the slide at its home position, align the hairline with **30°** on S, read **5** on D, and explain why the sine is **0.5**. |
| **Tour the full instrument** | Flip between the two faces of the K&E 4181-3. Highlight familiar rows and group the remaining scales by purpose. Close with a practice problem and add an **Open the simulator** link once its destination is verified. |

## Eleventy page and interactions

- Build `/slide-rule/tutorial/` in a task branch based on the Eleventy site. Store lesson prose, instructions, captions, and worked readings in Markdown. Use a shared Nunjucks template to pair each lesson with a named diagram. Generate the visual page, plain accessible HTML, and Markdown alternate from that source.
- Start the page with a bento overview containing a simplified slide-rule drawing. Six feature names sit above and below the drawing, each joined to its part by a short arrow. Hover or focus opens a temporary description in a panel beneath the diagram; clicking or tapping pins it until clicked again. The slide and cursor can be dragged, or moved with the sliders beneath, and their labels and arrows move with them. While a label is open, its part glows, and the rule carries C and D with the numerals from the first lesson. Follow it with separate **Basics** and **Advanced** bento sections.
- Use the site’s Wayfinder shell, typography, accents, and theme and Low-Vision controls. Each lesson is one grid row with text on the left and its diagram on the right. At `760px` and below, and in Low-Vision Mode, stack each pair in its natural reading order (text A, diagram A, text B, diagram B). [jarvisclark.com](https://www.jarvisclark.com/)
- Give each diagram independent state. Support dragging, labeled native controls for keyboard and touch, and **Previous step**, **Next step**, and **Reset** for worked examples. Name each action and show what the hairline crosses. A manual adjustment preserves the reader’s setting. Selecting a guided step restores that step’s exact setup. Scrolling reveals new lessons while preserving earlier settings. With JavaScript disabled, the worked instructions and readings remain visible.
- Use the simulator’s `geometry.js` for scale positions and readings, `rule669.js` for the two-face inventory, and `render.js` for graduations. The model files already ship with Eleventy and match the Antigravity source at `0748f4a`. The tutorial shares them in place. Lightweight SVG diagrams use local assets under the existing CSP and move in response to reader input.
- **Publication.** The simulator and tutorial build together from Eleventy. On 10 December 2026 the public simulator route returned 404. Add the closing **Open the simulator** link once the published route serves the simulator.

## Verification

- **Baseline.** The standalone simulator passed 261 tests, and the Eleventy site passed 53 tests. The simulator and site now run in a single test suite.
- **Automated checks.** Start with failing tests at the built-page and diagram-control interfaces. Cover the overview labels and descriptions, the two lesson groups, known readings, off-scale and right-index states, reset and step navigation, isolation between lessons, and the generated visual, plain HTML, and Markdown outputs. Update the build allowlist, then run `npm run build`, `npm test`, and the standalone simulator suite.
- **Branch verification.** `codex/slide-rule-tutorial` builds the visual, plain HTML, and Markdown pages. The build and all 318 tests passed. Chrome exercised the simulator-to-tutorial link, desktop and mobile layouts, keyboard and pointer controls, zoom, theme and Low-Vision Mode, reduced motion, and both no-JavaScript reading paths.
- **Browser acceptance.** Open the actual tutorial route at desktop and mobile widths. Verify feature descriptions open on hover/focus and pin/unpin on click/tap, paired and interleaved layouts, legible scales at narrow widths and browser zoom, keyboard-only operation, touch dragging alongside normal page scroll, theme and Low-Vision modes, reduced motion, and no-JavaScript readability.

**Horizon** A printable copy of the C/D lesson could serve as a bench reference beside a physical slide rule.
