# Slide Rule Simulator (K&E 4181-3)

A single-page interactive web app that accepts a calculation as input and animates a 10-inch **K&E 4181-3 Log Log Duplex Decitrig** slide rule performing it, beat by beat, in inline SVG.

---

## 1. Goal and Principles

**Goal.** Given an expression like `2.5 * 3.7`, `144 / 12`, `7 ^ 3`, `cbrt(250)`, `sin(2)`, `tan(60)`, `asin(0.5)`, `ln(20)`, `exp(2)`, or `2 ^ -2`, drive an animated two-sided slide rule through the real physical procedure, highlighting the active scales, counting landmarks, and reading subdivisions, and report the instrument's reading alongside the true value.

**Design principles:**
- **Honesty over coverage:** A slide rule cannot add or subtract (`+`, `-` are refused both at top level and inside compound sub-expressions). Zero has no graduation on a logarithmic scale (`log 0` is undefined) and is explicitly refused.
- **No build step, no external dependencies, strict CSP:** Pure vanilla ES5/ES6 UMD modules + inline SVG + `light-dark()` Wayfinder CSS (`default-src 'none'; script-src 'self'; style-src 'self'`).

---

## 2. Architecture & Modules

All published source files live under `src/tools/slide-rule/`:

| File | Responsibility |
| --- | --- |
| `src/tools/slide-rule/index.njk` | Wayfinder Windowed Bento shell, strict CSP, controls, SVG hosts, Section 05 mini-demos |
| `src/assets/theme.js` | Pre-paint `jc-theme` (`auto`/`light`/`dark`) & `jc-a11y` (`?view=accessible`) |
| `src/tools/slide-rule/slide-rule.css` | Hybrid C Wayfinder theme, physical ivory/celluloid materials, glow styles |
| `src/tools/slide-rule/geometry.js` | Pure 1-decade log axis & monotone scale descriptors (`posOf`, `read`) |
| `src/tools/slide-rule/parser.js` | Recursive-descent parser & degree-aware evaluator (`pi`/`π`, `e`, `exp`, carets) |
| `src/tools/slide-rule/plan.js` | Choreography compiler: AST → semantic `stages` + `steps` + `notes` (incl. `DF`/`CF`/`CIF`/`CI`/`B` & chains) |
| `src/tools/slide-rule/tween.js` | `createBeatTimeline()` + `easeInOut` + 500ms interior beat pauses |
| `src/tools/slide-rule/camera.js` | Aspect-preserving camera (`7.7:1` cap-to-cap), zoom & focus clamping |
| `src/tools/slide-rule/rule669.js` | K&E 4181-3 21-row face layouts, regions, pairs, captions, `resolveFace()` |
| `src/tools/slide-rule/render.js` | SVG drawing, sticky legends, X-Ray bars, `#focus-circle`, `buildBeats()`, `filterBeats()` |
| `src/tools/slide-rule/challenge.js` | 5-level Bench Challenge definitions & hairline evaluator |
| `src/tools/slide-rule/app.js` | DOM wiring, pointer drag, 3× loupe, URL sync, transport, shortcuts, mobile drawer |

---

## 3. Physical Scale Model (K&E 4181-3)

Every row spans **one log decade** (`axisPx = 1544` rule units). See `plans/SCALES.md` for exact 1:1 photographic measurements.

- **Front face (10 rows):** `LL02`, `LL03`, `DF` (stock) | `CF`, `CIF`, `CI`, `C` (slide) | `D`, `LL3`, `LL2` (stock)
- **Back face (11 rows):** `LL01`, `L`, `K`, `A` (stock) | `B`, `T`, `SRT`, `S` (slide) | `D`, `DI`, `LL1` (stock)

---

## 4. Supported Operations

| Input | Scales | Method |
| --- | --- | --- |
| `a * b`, `a / b` | `C`, `D` | Decade-normalised mantissas; left or right `C` index to `a` on `D`, cursor to `b` on `C`, read `D` |
| `x * pi`, `x / pi` | `D`, `DF` | Direct hairline read across folded `DF` and `D` with the slide at home |
| `1 / x`, `1 / (pi * x)` | `D`, `CI` / `CIF` | Direct reciprocal hairline read with the slide at home |
| `a * b^2`, `sqrt(a * b)` | `D`, `B`, `A` | Back-face two-decade `A`/`B` paired with `D` in one slide move |
| Chained `*` / `/` | `C`, `D`, `CI`, `CF`, `CIF`, `DF` | Multi-step chaining reusing slide settings and folded scales to avoid index resets |
| `x^2`, `sqrt(x)` | `D`, `A` | `D` ↔ `A` (2-decade scale, even decade shift for `sqrt`) |
| `x^3`, `cbrt(x)` | `D`, `K` | `D` ↔ `K` (3-decade scale, multiple-of-3 shift for `cbrt`, preserves sign) |
| `x^y`, `2 ^ -2` | `LL02/LL03/LL2/LL3`, `C` | Front-face `LL` + `C` slide setting; falls back to `D` reciprocal or repeated `C/D` |
| `exp(x)`, `e^x` | `D`, `LL*` | Direct cursor read from `D` onto matching `LL1..3` or `LL01..03` |
| `ln(x)` | `LL*`, `D` (or `D`, `L`) | Direct cursor read from `LL` → `D` when in range; else `L × ln(10)` |
| `log10(x)`, `log(x)`, `10^x` | `D`, `L` | Decade-normalised `D` ↔ `L` |
| `sin`, `cos`, `tan` | `S`/`T`/`SRT`, `D`/`DI` | Quadrant-normalised; `0.573°–5.73°` on `SRT` (`100×`), `tan(>45°)` on red `T` complement → `DI` |
| `asin`, `acos`, `atan` | `D`/`DI`, `S`/`T`/`SRT` | Reverse hairline read from `D`/`DI` onto angle scales |

---

## 5. Verification

Build and unit tests run offline in Node:

```sh
npm run build && npm test
```

Local preview:

```sh
npm start
```
