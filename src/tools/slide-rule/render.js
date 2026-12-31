/**
 * SVG renderer for the K&E 4181-3.
 *
 * The only module that touches the DOM. It draws from two sources of truth and
 * invents nothing: `geometry` says where each graduation falls, and `rule669`
 * says which rows exist, which piece of material each is printed on, what each
 * one prints, and which of them could not be read off the photographs. That last
 * part matters -- the rows whose graduations are unknown are drawn as a name and
 * left blank, because plausible invented ticks would be worse than an honest
 * gap.
 *
 * The rule is drawn as two pieces. The fixed scale plate carries the rows above
 * and below the band; the sliding plate carries the band's rows and lives inside
 * the `#slide` group so it travels. A seam separates them, sized by `rule669`
 * rather than chosen here, so the renderer cannot quietly draw the rule as one
 * continuous strip.
 *
 * HOW A ROW IS PRINTED, from the photographs at 1:1. Each row of the instrument
 * is a band of graduations hanging from a baseline with its numbers printed
 * above them: the label sits at the top of the row and the ticks run down from
 * it to the row's lower edge, so a row reads top-down. The lengths are graded --
 * the marked values are long, the subdivisions shorter -- which is what lets a
 * reader find a value without reading every number. A row's `y` in rule669 is
 * its baseline, and its graduations are drawn UPWARD from there.
 *
 * The row NAMES in the left-hand column are black on every row of both faces.
 * Only the numbers are coloured, and only on the rows the instrument prints in
 * red. The photographs settle this: `LL02`, `LL03`, `CIF` and `CI` all carry
 * their names in black above numbers in red.
 *
 * The cursor is drawn as the instrument's glass: a transparent body with a metal
 * surround, four corner screws, and a hairline down the middle. It is the piece
 * of the drawing a viewer reads first, so it gets more geometry than the rest.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./geometry.js'), require('./rule669.js'));
  } else {
    root.SlideRuleRender = factory(root.SlideRuleGeometry, root.SlideRule669);
  }
})(typeof self !== 'undefined' ? self : globalThis, function (geometryLib, rule669) {
  'use strict';

  const { geometry } = geometryLib;
  const NS = 'http://www.w3.org/2000/svg';

  /* How far a legend's right edge clears the index. Measured on the instrument
     and kept in rule669 with the other metrics, because the drawn extent has to
     agree with it. */
  const LEGEND_GAP = rule669.LEGEND_GAP;

  /**
   * How far left of the axis the drawing starts, and how wide it is in total.
   *
   * Exported so the camera can frame exactly what is drawn; if the two disagree
   * the view crops a cap or shows empty space. Left of the graduations sits the
   * column the row names are printed in, then the end cap; right of them sits
   * the end column, where the instrument carries each row's range caption, then
   * the other cap. All four widths are measured off the photographs.
   */
  function drawnExtent(axisPx) {
    const left = -(rule669.LEGEND_COL + rule669.CAP_L);
    return {
      left,
      width: rule669.LEGEND_COL + axisPx + rule669.END_COL + rule669.CAP_L + rule669.CAP_R,
    };
  }

  function el(name, attrs) {
    const node = document.createElementNS(NS, name);
    if (attrs) {
      for (const key in attrs) {
        if (attrs[key] !== undefined && attrs[key] !== null) {
          node.setAttribute(key, attrs[key]);
        }
      }
    }
    return node;
  }

  /* ---------------------------------------------------------- graduations */

  /* The finest marking worth drawing, in rule units. Below this two graduations
     are one blur on screen, which is the crowding the instrument's engraver was
     avoiding too. It is a drawing limit, not a claim about the instrument: it
     only ever thins ticks out where they could not be told apart anyway.

     Set from the instrument's own finest marking rather than from taste. On C and
     D the hundredths between 1 and 2 are the tightest graduations on the rule:
     1544 units of axis over one decade puts two of them 6.7 units apart at the
     start of the interval and 3.3 apart at its end, so anything above 3 units
     starts eating graduations the photographs plainly show. */
  const MIN_TICK = 2.5;

  /* How finely a row subdivides between its labels, by the mantissa the mark
     falls on: hundredths from 1 to 2, fiftieths from 2 to 4, twentieths above.
     Read off the front photograph by counting the graduations between two
     labels -- nine of them between 1.1 and 1.2, so hundredths, and twenty
     between 5.0 and 6.0, so fiftieths.
     
     The three steps look arbitrary and are not: each is one per cent of the
     value it sits beside, so the graduations come out the same physical
     distance apart all the way up the scale. That is why a rule can be read at
     a glance anywhere along it. */
  function baseStep(mantissa) {
    if (mantissa < 2) return 0.01;
    if (mantissa < 4) return 0.02;
    return 0.05;
  }

  /* Rounded up to the 1-2-5 series, which is what graduations are actually
     spaced on. A step of 0.03 exists in no engraver's rule. */
  function snap125(x) {
    const decade = Math.pow(10, Math.floor(Math.log10(x) + 1e-9));
    for (const m of [1, 2, 5]) if (m * decade >= x * (1 - 1e-9)) return m * decade;
    return 10 * decade;
  }

  /* The kinds of scale whose values cycle: their labels name a position in a
     cycle rather than the value itself, so 1 on a folded scale means ten. */
  const CYCLIC = { log: true, reciprocal: true, folded: true, 'folded-reciprocal': true };

  /**
   * The value a label names on a given scale.
   *
   * This is the small piece of arithmetic the instrument performs for its
   * reader, and it is what makes the folded scales come out right. A label reads
   * `1`, and on DF that is the mark for ten, because ten is the value the folded
   * scale carries at its middle. Rather than wrapping a scale around on itself
   * -- which puts two graduations at the same place and cannot say which is
   * which -- the label is carried into whichever cycle of the scale already
   * contains it. The result is that DF prints its labels in the order the
   * photographs show, 4 5 6 7 8 9 then 1 2 3, with a pi at each end.
   */
  function resolveLabel(def, label) {
    if (!CYCLIC[def.kind] || !(label > 0)) return label;
    const lo = def.range[0];
    const hi = def.range[1];
    if (!(lo > 0)) return label;
    let v = label;
    // Bounded rather than `while`: a label outside its scale's range entirely
    // -- which the thinning never produces, but a mistaken table might -- would
    // otherwise spin here for ever.
    for (let i = 0; i < 24 && v > hi; i++) v /= 10;
    for (let i = 0; i < 24 && v < lo; i++) v *= 10;
    return v;
  }

  /* A value as the instrument prints it.
   *
   * `minDigits` is how many decimal places the row's subdivision needs, which is
   * what the instrument itself prints: L is marked every tenth, so it reads
   * `.0 .1 .2`, while the log-log rows are marked every hundredth and read
   * `.90 .88`. More places are added only when the value needs them, for `.015`
   * and `.0005`. Above one the trailing zeros come off, so LL2 reads `2.5` and
   * not `2.50`.
   */
  function compact(v, minDigits) {
    const a = Math.abs(v);
    let digits = Math.max(minDigits, a >= 1 ? 1 : 0);
    while (digits < 6 && Math.abs(Number(v.toFixed(digits)) - v) > a * 1e-4) digits++;
    let s = v.toFixed(digits);
    if (a >= 1 && s.indexOf('.') >= 0) s = s.replace(/0+$/, '').replace(/\.$/, '');
    return s;
  }

  /* A value below one, printed the instrument's way: the zero before the point
     is dropped, so `.90` and `.00005`. Zero itself prints as `.0`, which is what
     the L scale's index carries on the instrument. */
  function belowOne(v, minDigits) {
    if (v === 0) return '.0';
    const s = compact(v, minDigits === undefined ? 2 : minDigits);
    return s.charAt(0) === '0' ? s.slice(1) : s;
  }

  /**
   * What a cyclic scale prints at a value, and how long its tick is.
   *
   * Two conventions, both taken from the photographs. Between the first two
   * numbers the instrument prints the tenths digit ALONE -- 1, 1, 2, 3 ... 9 for
   * 1.0, 1.1, 1.2 ... 1.9 -- because the leading figure is the one the index has
   * already given the reader. Above that it prints whole numbers only, so CF and
   * DF run 4 5 6 7 8 9 across their first half and 1 2 3 across their second,
   * each of those being a mantissa of a value a decade further up.
   */
  function cyclicLabel(def, v) {
    const decade = Math.pow(10, Math.floor(Math.log10(v) + 1e-9));
    const t = def.kind === 'reciprocal' ? v : v / decade;
    const whole = Math.abs(t - Math.round(t)) < 1e-9;
    if (whole) return String(Math.round(t));
    if (t < 2 && Math.abs(t * 10 - Math.round(t * 10)) < 1e-9) {
      return String(Math.round(t * 10) - 10);
    }
    return '';
  }

  function cyclicGrade(def, v) {
    if (cyclicLabel(def, v)) return 0;
    const decade = Math.pow(10, Math.floor(Math.log10(v) + 1e-9));
    const t = def.kind === 'reciprocal' ? v : v / decade;
    if (Math.abs(t - Math.round(t)) < 1e-9) return 0;
    return Math.abs(t * 10 - Math.round(t * 10)) < 1e-9 ? 1 : 2;
  }

  /**
   * The values a row prints, as graduations on the rule.
   *
   * Every scale here is a graduation of the one logarithmic stock, so the list
   * is "which values does this row mark" and the position comes from geometry.
   * Writing the positions out again here is how the renderer and the planner
   * came to disagree about where a 2 was.
   */
  function graduations(g, row) {
    if (!row.scale || row.unverified) return [];
    const def = g.describe(row.scale);
    const out = [];
    // `grade` is 0 for a graduation whose tick is printed long, 1 for one between
    // the labels and 2 for a fine subdivision; `small` is set for a number the
    // instrument prints in smaller type, which the folded pair does between its
    // major 1 and 2. Grade and number are independent: a row can print a number
    // on a medium tick.
    const push = (x, label, grade, small, complement) => {
      if (!Number.isFinite(x)) return;
      // Graduations are clipped to the graduated area. The margin left of the
      // index belongs to the legends and to the overhang, where a tangent above
      // 45 degrees would land if the slide could reach that far; nothing is
      // printed out there and a tick that strayed would sit among the names.
      if (x < -1e-6 || x > g.axisPx + 1e-6) return;
      out.push({
        x: Math.min(Math.max(x, 0), g.axisPx),
        label: label || '',
        grade,
        small: !!small,
        complement: complement || '',
      });
    };

    // A row that has been walked off the instrument describes its own
    // graduations, stretch by stretch, whatever kind of scale it carries: the
    // folded pair needs that as much as the log-log rows did.
    if (row.regions) {
      regionGraduations(g, def, row, push);
    } else {
      switch (def.kind) {
        case 'log': logGraduations(g, def, push); break;
        case 'linear': linearGraduations(g, def, push); break;
        case 'reciprocal':
        case 'folded':
        case 'folded-reciprocal': cyclicGraduations(g, def, push); break;
        case 'log-log': logLogGraduations(g, def, row, push); break;
        case 'projected': projectedGraduations(g, def, push); break;
        default: break;
      }
    }
    // Thinned once, over the finished list, so the rule about which labels may
    // survive is applied to the row as printed rather than to one scale's own
    // walk of it.
    return thinByDistance(out);
  }

  /* Where a rule tightens or loosens its subdivision, as mantissas. The
     instrument changes step at two, at four and at ten -- the same three breaks
     on every logarithmic row it prints. */
  const STEP_BREAKS = [1, 2, 4, 10];

  /**
   * C, D, A, B and K: the plain logarithmic scale.
   *
   * Walked one subdivision run at a time rather than as a single sweep, because
   * a step that changes mid-walk lands the marks between the values a reader
   * looks for: the run from four to ten would come out 4.05, 4.15, 4.25 rather
   * than 4.1, 4.2, 4.3, and A and B would print no labels above 4 at all. Each
   * run starts on a round value and steps by an exact multiple, so every mark
   * falls where the instrument's does.
   *
   * The step is the instrument's own break-down, widened by the row's cycle
   * count, because a scale carrying two decades has half the room for each and
   * cannot be graduated as finely as one that carries a single decade.
   */
  function logGraduations(g, def, push) {
    const name = def.name;
    const cycles = def.cycles || 1;
    for (let e = 0; e < cycles; e++) {
      const decade = Math.pow(10, e);
      for (let i = 0; i + 1 < STEP_BREAKS.length; i++) {
        const from = STEP_BREAKS[i] * decade;
        const to = STEP_BREAKS[i + 1] * decade;
        let step = snap125(baseStep(STEP_BREAKS[i]) * cycles * decade);
        // Never finer than the plate can show. Measured at the run's start,
        // which is where a run is at its tightest.
        for (let guard = 0;
          guard < 8 && step < decade * 10
            && g.posOf(name, from + step) - g.posOf(name, from) < MIN_TICK;
          guard++) {
          step = snap125(step * 2.001);
        }
        for (let n = 0; from + n * step < to - step * 1e-9; n++) {
          const v = from + n * step;
          push(g.posOf(name, v), logLabel(v, cycles), logGrade(v, cycles));
        }
      }
    }
    // The row's far end, which the runs stop just short of.
    const top = Math.pow(10, cycles);
    push(g.posOf(name, top), logLabel(top, cycles), 0);
  }

  function logLabel(v, cycles) {
    const decade = Math.pow(10, Math.floor(Math.log10(v) + 1e-9));
    const mantissa = v / decade;
    const whole = Math.abs(mantissa - Math.round(mantissa)) < 1e-9;
    // The tenths of the opening interval print their own digit. On C and D this
    // is why the photographs show `1` twice in a row at the index and just after
    // it: the first is one, the second is one and a tenth.
    if (cycles === 1 && v < 2 && !whole) {
      const tenth = Math.round(mantissa * 10);
      if (Math.abs(mantissa * 10 - tenth) < 1e-9) return String(tenth - 10);
    }
    if (!whole) return '';
    return String(Math.round(v));
  }

  function logGrade(v, cycles) {
    if (logLabel(v, cycles)) return 0;
    const decade = Math.pow(10, Math.floor(Math.log10(v) + 1e-9));
    const mantissa = v / decade;
    if (Math.abs(mantissa - Math.round(mantissa)) < 1e-9) return 0;
    return Math.abs(mantissa * 10 - Math.round(mantissa * 10)) < 1e-9 ? 1 : 2;
  }

  /**
   * L: the logarithm itself, laid out straight.
   *
   * Linear from 0 to 1, because log10 of a 1-to-10 reading spans exactly that.
   * Printed as `.0` through `1`, which is how the instrument prints it.
   */
  function linearGraduations(g, def, push) {
    for (let n = 0; n <= 100; n++) {
      const v = n / 100;
      const major = n % 10 === 0;
      // One decimal place, because that is all the row's own subdivision
      // carries: the instrument prints `.0 .1 .2` here, not `.10 .20`.
      const label = major ? belowOne(v, 1) : '';
      const grade = !major ? 2 : (n % 50 === 0 ? 0 : 1);
      push(g.posOf(def.name, v), label, grade);
    }
  }

  /**
   * CI, DI, CF, DF and CIF: the scales that cycle.
   *
   * CI and DI are C and D read backwards, so their graduations are the same
   * graduations: 10 at the index and 1 at the far end, with the marks between
   * printed as whole numbers. CF and DF are C and D slid along by a factor of pi,
   * so their marks are C's marks carried to where a value a decade further up
   * would sit -- which puts a pi at each end of the row and prints its labels 4 5
   * 6 7 8 9 then 1 2 3. CIF is the same shift applied to the reciprocals, so it
   * opens at about 3.18, runs down through 2 and 1, and comes back out through
   * 9 8 7 6 5 4 to about 3.18 again.
   *
   * All five are graduated by walking the round values in their range, not by
   * walking positions: a rule is engraved at the values a reader looks for, and
   * the crowding falls out of that on its own.
   */
  function cyclicGraduations(g, def, push) {
    const name = def.name;
    const [lo, hi] = def.range;
    const tol = 1e-9;
    const first = Math.floor(Math.log10(lo) + tol);
    const last = Math.floor(Math.log10(hi) - tol);
    for (let e = first; e <= last; e++) {
      const decade = Math.pow(10, e);
      let t = 1;
      for (let guard = 0; t <= 10 + tol && guard < 4000; guard++) {
        const value = t * decade;
        if (value >= lo * (1 - tol) && value <= hi * (1 + tol)) {
          push(g.posOf(name, value), cyclicLabel(def, value), cyclicGrade(def, value));
        }
        t += snap125(baseStep(t));
      }
    }

    // The folded scales carry a printed pi at each end, and the folded
    // reciprocal a printed 3.18: the two values where the scale doubles back on
    // itself, which a reader has to be told about because they are the only
    // places on the rule where one mark stands for two values.
    for (const v of [lo, hi]) {
      const label = def.kind === 'folded' ? 'π'
        : (def.kind === 'folded-reciprocal' ? '3.18' : null);
      if (label) push(g.posOf(name, v), label, 0);
    }
  }

  /**
   * The log-log rows.
   *
   * These are the one kind of scale whose labels are a list rather than a rule:
   * LL3 runs 3 4 5 6 7 8 9 10 20 30 50 100 200 500 1000 2000 5000 10000 20000,
   * changing step four times, and no formula produces that. The list lives on the
   * row in rule669, read off the photographs, so that correcting a misread value
   * is a one-line change in the place the reading was recorded.
   *
   * Between two labels the row is filled with a plain comb. That much is a
   * drawing decision and not a reading: the photographs show these rows finely
   * divided everywhere between the numbers, but which value each of those
   * graduations carries was not recovered, and inventing round values for them
   * would be worse than an honest fill.
   */
  /* True when a value sits on a step, within a tolerance that absorbs the
     floating-point drift of building values as `from + i * step`. */
  function isMultiple(v, step) {
    const n = v / step;
    return Math.abs(n - Math.round(n)) < 1e-6;
  }

  /**
   * The values a log-log row prints, keyed by value.
   *
   * Kept apart from the row's regions on purpose: a stretch says how finely it is
   * marked and which marks are longer, and says nothing about which of them carry
   * a number. On LL03 the printed `.005`, `.002` and `.001` sit on MEDIUM ticks
   * while the printed `.0005`, `.0002` and `.0001` sit on long ones, so grading a
   * mark by whether it is printed would get one of those two groups wrong.
   */
  function expandMarks(list) {
    const out = new Map();
    for (const entry of list || []) {
      // A bare number is a value the row prints; `{ run: [from, to, step] }`
      // stands for every value from one to the other at that step.
      if (typeof entry === 'number') {
        out.set(entry.toFixed(9), entry);
        continue;
      }
      const [from, to, step] = entry.run;
      const dir = to >= from ? 1 : -1;
      const n = Math.round(Math.abs(to - from) / step);
      for (let i = 0; i <= n; i++) {
        const v = from + dir * i * step;
        out.set(v.toFixed(9), v);
      }
    }
    return out;
  }

  function printedValues(row) {
    return expandMarks(row.marks);
  }

  /**
   * A row whose graduations are described stretch by stretch, the way it reads
   * when it is transcribed off the instrument.
   *
   * Each stretch says how finely it is marked and which of its marks are printed
   * longer; `longAt` names individual values that are longer without being on any
   * step, which is how CF's 25 is described. A stretch that says `small` prints
   * its numbers in smaller type, which is what the folded pair does between its
   * major 1 and 2.
   *
   * The row's own two ends are added separately, at the exact values its range
   * carries rather than at a round value near them, which is where the instrument
   * prints them: LL02 opens on a bare long tick at e^-0.1 with its first number
   * one step in, and the folded pair closes on ten pi. Their grade comes from the
   * row's `ends`, because it is not the same on every row.
   */
  function collectRegionMarks(g, def, row) {
    const marks = new Map();
    // Two stretches meet at a shared value, so keyed by value: a mark is printed
    // once, and the first stretch to name it decides its grade.
    const add = (v, grade, small) => {
      const key = v.toFixed(9);
      if (!marks.has(key)) marks.set(key, { v, grade, small: !!small });
      return key;
    };

    for (const region of row.regions) {
      const dir = region.to >= region.from ? 1 : -1;
      const n = Math.round(Math.abs(region.to - region.from) / region.step);
      for (let i = 0; i <= n; i++) {
        const v = region.from + dir * (i * region.step);
        const named = region.longAt
          && region.longAt.some((x) => Math.abs(x - v) < Math.abs(region.step) * 1e-6);
        const grade = named ? 0
          : (region.long && isMultiple(v, region.long)) ? 0
            : (region.medium && isMultiple(v, region.medium)) ? 1
              : 2;
        // `small` applies to the stretch's INTERIOR. Its two ends are the majors
        // either side of it -- for the folded pair that is 1 and 2, which are
        // printed full size while the 1 to 9 between them are not.
        const interior = Math.abs(v - region.from) > 1e-9 && Math.abs(v - region.to) > 1e-9;
        add(v, grade, region.small && interior);
      }
    }

    // The row's own ends, at the exact values its range carries.
    for (const value of def.range) add(value, 0);

    const printed = printedValues(row);
    const pairs = expandMarks(row.pairs);
    // A folded row's numbers are its mantissa -- 1 for ten, 4 for forty -- which
    // is what the scale is read as, not the value the graduation carries.
    const cyclic = CYCLIC[def.kind];
    const minDigits = row.minDigits !== undefined ? row.minDigits : 2;
    const named = new Map();
    for (const [v, text, grade] of row.ends || []) {
      const key = v.toFixed(9);
      named.set(key, text);
      // An end or interior gauge mark (like π on A/B) may not fall on any
      // region step, so ensure it exists in `marks` and carries its grade.
      if (!marks.has(key)) add(v, grade !== undefined ? grade : 0);
      else if (grade !== undefined) marks.get(key).grade = grade;
    }

    const out = [];
    for (const mark of marks.values()) {
      const key = mark.v.toFixed(9);
      let text = '';
      let complement = '';
      if (named.has(key)) text = named.get(key);
      else if (pairs.has(key)) {
        const primary = Math.round(mark.v);
        text = String(primary);
        complement = String(90 - primary);
      } else if (printed.has(key)) {
        text = cyclic ? cyclicLabel(def, mark.v) : belowOne(mark.v, minDigits);
      }
      const x = g.posOf(def.name, mark.v);
      if (!Number.isFinite(x) || x < -1e-6 || x > g.axisPx + 1e-6) continue;
      out.push({
        v: mark.v,
        x: Math.min(Math.max(x, 0), g.axisPx),
        label: text,
        grade: mark.grade,
        small: mark.small,
        complement,
      });
    }
    return out.sort((a, b) => a.x - b.x);
  }

  function regionGraduations(g, def, row, push) {
    for (const m of collectRegionMarks(g, def, row)) {
      push(m.x, m.label, m.grade, m.small, m.complement);
    }
  }

  function logLogGraduations(g, def, row, push) {
    if (row.regions) return regionGraduations(g, def, row, push);

    // A row that has not been walked yet: it carries the numbers it prints and
    // nothing else, so the marks between them are filled with a plain comb.
    const labels = [];
    const place = (v, text) => {
      const x = g.posOf(def.name, v);
      if (!Number.isFinite(x) || x < -1e-6 || x > g.axisPx + 1e-6) return;
      // Two marks a fraction of a unit apart are one mark. The ends are exact
      // logarithms and the runs around them are round numbers, so a row's
      // opening `1.01` and its end mark at e^0.01 land on the same graduation.
      if (labels.length && Math.abs(x - labels[labels.length - 1].x) < 1) return;
      labels.push({ x, label: text });
    };

    for (const v of printedValues(row).values()) place(v, belowOne(v, 2));
    for (const [v, text] of row.ends || []) place(v, text);
    labels.sort((a, b) => a.x - b.x);

    for (let i = 0; i < labels.length; i++) {
      push(labels[i].x, labels[i].label, 0);
      const next = labels[i + 1];
      if (!next) break;
      const gap = next.x - labels[i].x;
      const n = Math.floor(gap / (MIN_TICK * 1.5));
      for (let k = 1; k < n; k++) {
        push(labels[i].x + (gap * k) / n, '', 2);
      }
    }
  }

  /**
   * S and T.
   *
   * A graduation belongs where the scale below reads ten times the trig value,
   * so both rows span sin (or tan) 0.1 to 1 across the rule. S therefore runs
   * from about 5.74 degrees at its index to 90 at its far end, with the small
   * angles crowded at the left, and T runs 5.71 to 45. The crowding is real and
   * is why a rule prints a complement beside each of its small angles; the
   * thinning below drops the degree numbers that would run together, and keeps
   * every graduation, so the scale still shows where each degree is.
   */
  function projectedGraduations(g, def, push) {
    const last = Math.floor(def.range[1] + 1e-9);
    for (let deg = 1; deg <= last; deg++) {
      const x = g.posOf(def.name, deg);
      push(x, String(deg), deg % 10 === 0 ? 0 : (deg % 5 === 0 ? 1 : 2));
      const half = deg + 0.5;
      const hx = g.posOf(def.name, half);
      if (half <= def.range[1]) push(hx, '', 2);
    }
  }

  /**
   * Drop labels that would run into their neighbour, judged by real distances.
   *
   * A logarithmic scale crowds at one end or the other: a trig scale goes flat
   * as the angle approaches 90, and a log-log row packs its labels into the last
   * fifth. Printing them all produces a solid bar of digits. Every graduation
   * keeps its tick; only the labels thin out, so the scale still shows where
   * each mark is.
   *
   * The first and last labels are kept whatever the crowding. They are the ends
   * of the scale, the two values that say which one this is, and a scale that
   * cannot name its own range is not a scale. Because that promise can be kept
   * only at the expense of a neighbour, the walk runs once forwards and then
   * back from the far end, so an end label displaces the label beside it rather
   * than printing through it. S's 90 used to come out as "8390".
   */
  function thinByDistance(ticks) {
    const sorted = [...ticks].sort((a, b) => a.x - b.x);
    const marked = sorted.filter((t) => t.label);
    if (marked.length <= 2) return ticks;
    const need = (tick) => 8 + ((tick.complement ? tick.complement.length + 1 : 0) + tick.label.length) * 3.6;

    // The two ends are kept before anything else is decided, so the rule that a
    // scale must be able to name its own range cannot be lost to a neighbour.
    const last = marked.length - 1;
    marked[0].keep = true;
    marked[last].keep = true;

    // Forwards from the first end. `lastX` only advances on a label that
    // survives, so a crowded run thins to one rather than to alternate ones.
    let lastX = marked[0].x;
    for (let i = 1; i < marked.length; i++) {
      const tick = marked[i];
      if (tick.keep) { lastX = tick.x; continue; }
      if (tick.x - lastX < need(tick)) { tick.label = ''; tick.complement = ''; continue; }
      lastX = tick.x;
    }

    // And backwards from the far end, so a kept end label displaces the label
    // beside it rather than printing through it. S's 90 used to come out as
    // "8390", and then -- once that was fixed the other way round -- as nothing
    // at all.
    let nextX = marked[last].x;
    for (let i = last - 1; i >= 0; i--) {
      const tick = marked[i];
      if (!tick.label) continue;
      if (tick.keep) { nextX = tick.x; continue; }
      if (nextX - tick.x < need(tick)) { tick.label = ''; tick.complement = ''; continue; }
      nextX = tick.x;
    }
    return ticks;
  }

  /* ------------------------------------------------------------- drawing */

  /* How each class of graduation is drawn. These are the instrument's printing
     metrics and live in rule669, because the slide plate sizes itself around
     how far a row's printing reaches above its baseline. */
  const GRADES = rule669.GRADES;

  function drawRow(parent, row, ticks, g, rowLabels) {
    const group = el('g', { id: `row-${row.name}`, class: `row${row.slide ? ' on-slide' : ''}` });
    const labels = [];
    if (rowLabels) rowLabels.set(row.name, labels);
    group.appendChild(el('rect', {
      class: 'answer-band',
      x: (-rule669.LEGEND_COL).toFixed(1),
      y: (row.y - row.height).toFixed(1),
      width: (rule669.LEGEND_COL + g.axisPx).toFixed(1),
      height: row.height.toFixed(1),
      fill: 'rgba(242,166,90,.22)',
      opacity: 0,
    }));
    // Both pieces are printed in their own ink, and every graduation uses it.
    // The minor graduations used to take `currentColor`, which is the page's
    // near-white text colour: on the ivory rule they were invisible, so eight
    // of every nine ticks simply did not appear.
    const ink = row.slide ? 'var(--slide-ink)' : 'var(--rule-ink)';
    // The numbers take the row's colour; the name never does. On the instrument
    // the red is the printer's second pass over the numbers alone.
    const numberInk = row.red ? 'var(--red-ink)' : ink;

    // A mirrored row's ticks grow DOWN from the top of the row and its numbers
    // sit below them. CF is the only one: it hangs its ticks from the top of the
    // slide, which is the seam, while DF above it hangs its own up from the seam
    // -- the two point away from each other, which is what makes them read as
    // one folded scale rather than as two rows that happen to be adjacent.
    const mirrored = !!row.mirror;
    const tickBase = mirrored ? row.y - row.height : row.y;
    const tickDir = mirrored ? 1 : -1;

    for (const tick of ticks) {
      const grade = GRADES[tick.grade];
      const h = row.height * grade.len;
      const line = el('line', {
        id: 'tick',
        'data-grade': tick.grade,
        x1: tick.x.toFixed(1), x2: tick.x.toFixed(1),
        y1: tickBase.toFixed(1), y2: (tickBase + tickDir * h).toFixed(1),
        stroke: ink,
        'stroke-width': grade.width,
        opacity: grade.opacity,
      });
      group.appendChild(line);

      if (tick.label) {
        // Place the label clear of the longest tick tip on the non-tick side
        // of the row so graduations never cross the digits: upright rows render
        // their SVG baseline above the tip; mirrored rows render their cap top
        // below the tip.
        const tip = tickBase + tickDir * row.height * rule669.TALLEST_GRADUATION;
        const LABEL_GAP = 1.8;
        const labelY = (size) => (mirrored
          ? tip + LABEL_GAP + size * 0.72
          : tip - LABEL_GAP);
        if (tick.complement) {
          const pairFont = grade.font * 0.85;
          const pairY = labelY(pairFont).toFixed(1);
          const comp = el('text', {
            x: (tick.x - 1.5).toFixed(1),
            y: pairY,
            'text-anchor': 'end',
            fill: 'var(--red-ink)',
            'font-size': pairFont.toFixed(1),
            'data-role': 'complement',
            opacity: 0.95,
          });
          comp.textContent = tick.complement;
          group.appendChild(comp);

          const prim = el('text', {
            class: 'scale-num',
            x: (tick.x + 1.5).toFixed(1),
            y: pairY,
            'text-anchor': 'start',
            fill: ink,
            'font-size': pairFont.toFixed(1),
            'data-role': 'primary',
            'data-mark-x': tick.x.toFixed(1),
            opacity: 0.95,
          });
          prim.textContent = tick.label;
          group.appendChild(prim);
          labels.push({ x: tick.x, node: prim });
        } else {
          // Two placements, both read off the instrument. C, D and the log-log
          // rows anchor a number by its END, so the tick runs between its last two
          // characters: `.50` comes out `.5` left of the tick and `0` right of it,
          // and a single digit sits wholly to the right. The folded pair centres
          // its numbers over the tick instead, which is why CF and DF say so.
          const centred = row.numbers === 'centred';
          const fontSize = grade.font * (tick.small ? 0.75 : 1);
          const text = el('text', {
            class: 'scale-num',
            x: (centred ? tick.x : tick.x + fontSize * 0.62).toFixed(1),
            y: labelY(fontSize).toFixed(1),
            'text-anchor': centred ? 'middle' : 'end',
            fill: numberInk,
            'font-size': fontSize.toFixed(1),
            'data-small': tick.small ? '1' : '0',
            'data-mark-x': tick.x.toFixed(1),
            opacity: tick.grade === 0 ? 0.95 : 0.7,
          });
          text.textContent = tick.label;
          group.appendChild(text);
          labels.push({ x: tick.x, node: text });
        }
      }
    }

    // The scale's name, printed in the left-hand column and marking the row even
    // when it has no graduations we can vouch for. Anchored by its right edge so
    // the gap to the index is the same on every row however long the name is,
    // which is what makes the legends read as a column down the rule. Black on
    // every row, including the red ones, which the photographs are clear about.
    const name = el('text', {
      id: 'legend',
      class: 'scale-legend',
      x: -LEGEND_GAP,
      y: (row.y - row.height * 0.5 + 4).toFixed(1),
      'text-anchor': 'end',
      fill: ink,
      'font-size': 12,
      'letter-spacing': 0.5,
      opacity: 0.92,
    });
    name.textContent = row.label;
    group.appendChild(name);

    if (row.unverified) {
      // Left as a bare name with its row empty. An invented graduation would be
      // read as a reading of the instrument, which is the one thing this drawing
      // may not do.
      const note = el('text', {
        id: 'unverified-note',
        x: 4,
        y: (row.y - row.height * 0.35).toFixed(1),
        fill: 'var(--red-ink)',
        'font-size': 7,
        opacity: 0.7,
      });
      note.textContent = 'not recovered';
      group.appendChild(note);
    }

    if (row.caption && row.caption.length) {
      const ys = row.caption.length === 1
        ? [row.y - row.height * 0.5 + 3]
        : [row.y - row.height * 0.65 + 3, row.y - row.height * 0.22 + 3];
      row.caption.forEach((cap, idx) => {
        const y = ys[idx] !== undefined ? ys[idx] : ys[ys.length - 1];
        const caption = el('text', {
          id: 'caption',
          x: (g.axisPx + 14).toFixed(1),
          y: y.toFixed(1),
          'text-anchor': 'start',
          fill: cap.red ? 'var(--red-ink)' : ink,
          'font-size': 8,
          opacity: 0.85,
        });
        caption.textContent = cap.text;
        group.appendChild(caption);
      });
    }

    parent.appendChild(group);
    return group;
  }

  /**
   * The aluminium end cap, with its fixing screws.
   *
   * Set beyond the ivory rather than on top of it, and sized from the
   * measurements: the cap on the left of the instrument is a little longer than
   * the one on the right, which is one of those asymmetries that reads as wrong
   * the moment it is drawn as a pair.
   */
  function drawCap(parent, side, extent, ruleHeight) {
    const group = el('g', { id: `cap-${side}` });
    const width = side === 'left' ? rule669.CAP_L : rule669.CAP_R;
    const x = side === 'left' ? extent.left : extent.left + extent.width - width;
    group.appendChild(el('rect', {
      x: x.toFixed(1), y: 0, width, height: ruleHeight,
      fill: 'var(--metal)', stroke: 'var(--metal-edge)', 'stroke-width': 1, rx: 3,
    }));
    for (const t of [0.22, 0.78]) {
      group.appendChild(el('circle', {
        id: 'cap-screw',
        cx: (x + width / 2).toFixed(1),
        cy: (ruleHeight * t).toFixed(1),
        r: 4.5, fill: 'var(--metal-edge)', opacity: 0.9,
      }));
    }
    parent.appendChild(group);
    return group;
  }

  /** The glass cursor: body, metal surround, four screws, centre hairline. */
  function drawCursor(parent, band, ruleHeight, isMinimap) {
    /* The glass, measured off the photographs: the cursor's window is 365px wide
       against a 6034px decade, which is 6% of the graduated length -- 94 rule
       units. Sized wider than that it stops reading as the instrument's cursor
       and starts reading as a panel laid over the rule. */
    const glassW = 94;
    // Span the full rule height so the hairline and glass cover top stock rows
    // such as LL01 on the 11-row back face as well as every front-face row.
    const top = 2;
    const height = Math.max(20, ruleHeight - 4);

    const group = el('g', isMinimap ? {} : { id: 'cursor' });

    // The glass body, set behind the graduations so the scales read through it.
    const glass = el('rect', {
      id: isMinimap ? undefined : 'cursor-glass',
      x: -glassW / 2, y: top, width: glassW, height,
      rx: 7,
      fill: 'var(--glass)',
      stroke: 'var(--metal-edge)',
      'stroke-width': 2,
      'stroke-opacity': 0.45,
    });
    group.appendChild(glass);

    // A highlight down one edge: the photographs show the glass catching light,
    // and without it the body reads as a hole rather than a transparent plate.
    group.appendChild(el('rect', {
      x: -glassW / 2 + 3, y: top + 3, width: 7, height: height - 6,
      rx: 3, fill: 'var(--glass-shine)', opacity: 0.22,
    }));

    // Four corner screws, as on the instrument.
    for (const [dx, dy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      group.appendChild(el('circle', {
        id: isMinimap ? undefined : 'cursor-screw',
        cx: (dx * (glassW / 2 - 9)).toFixed(1),
        cy: (top + height / 2 + dy * (height / 2 - 9)).toFixed(1),
        r: 3.6,
        fill: 'var(--metal-edge)',
        stroke: 'var(--metal)',
        'stroke-width': 1,
        opacity: 0.4,
      }));
    }

    // The hairline, which is the cursor's actual reading edge.
    group.appendChild(el('line', {
      id: isMinimap ? undefined : 'cursor-centre',
      x1: 0, x2: 0, y1: 0, y2: ruleHeight,
      stroke: 'var(--hairline)', 'stroke-width': 1, opacity: 0.8,
    }));

    parent.appendChild(group);
    return group;
  }

  /**
   * Draw a face of the rule.
   *
   * @param {SVGSVGElement} svg target, emptied first
   * @param {{axisPx:number,decades?:number}} options the rule's geometry
   * @param {{face?:string, minimap?:boolean}} opts
   */
  function draw(svg, options, opts) {
    const o = opts || {};
    const isMinimap = !!o.minimap;
    const omitIds = !!(isMinimap || o.loupe);
    const face = o.face || 'front';
    const rows = rule669.layout(face); // throws on an unknown face
    const band = rule669.slideBand(face);
    const ruleHeight = rule669.height();
    const g = geometry(options);

    const keptMeta = Array.from(svg.children || []).filter((c) => {
      const tag = (c.tagName || c.name || '').toLowerCase();
      return tag === 'title' || tag === 'desc';
    });
    svg.innerHTML = '';
    if (svg.children && Array.isArray(svg.children)) svg.children.length = 0;
    for (const m of keptMeta) svg.appendChild(m);
    const extent = drawnExtent(options.axisPx);
    const total = extent.width;
    svg.setAttribute('viewBox', `${extent.left} 0 ${total} ${ruleHeight}`);

    const stock = el('g', omitIds ? {} : { id: 'stock' });
    const slide = el('g', omitIds ? {} : { id: 'slide' });
    svg.appendChild(stock);
    svg.appendChild(slide);

    /* The slide is clipped to the body of the rule. The bar travels -- by up to
       its own length, which is what dividing by a value below one takes -- and
       without this its ends would hang off the ivory past the end caps, which is
       not something the instrument does. Clipping is also what makes the slide
       read as a bar in a groove: its ends go behind the stock rather than over
       the table. */
    const defs = el('defs');
    const clipId = `stock-clip-${svg.id || (isMinimap ? 'minimap' : (o.loupe ? 'loupe' : 'rule'))}`;
    const clip = el('clipPath', { id: clipId });
    clip.appendChild(el('rect', {
      x: extent.left, y: 0, width: total, height: ruleHeight,
    }));
    defs.appendChild(clip);
    svg.appendChild(defs);
    slide.setAttribute('clip-path', `url(#${clipId})`);

    /* The two plates. The stock is one piece above and below the band; the
       slide is a separate bar. The seam between them is the gap, drawn as a
       shadowed edge so the eye reads two materials rather than one strip. */
    stock.appendChild(el('rect', {
      id: omitIds ? undefined : 'stock-plate',
      x: extent.left, y: 0, width: total, height: band.top,
      fill: 'var(--stock)', stroke: 'var(--stock-edge)', 'stroke-width': 1,
    }));
    stock.appendChild(el('rect', {
      x: extent.left, y: band.bottom, width: total, height: ruleHeight - band.bottom,
      fill: 'var(--stock)', stroke: 'var(--stock-edge)', 'stroke-width': 1,
    }));

    const plate = el('rect', {
      id: omitIds ? undefined : 'slide-plate',
      x: extent.left, y: band.top, width: total, height: band.height,
      fill: 'var(--slide)', stroke: 'var(--slide-edge)', 'stroke-width': 1, rx: 2,
    });
    slide.appendChild(plate);

    // A shadow along the top edge of the sliding bar, so it reads as sitting
    // above the stock rather than printed on it. Kept faint: on a pale slide a
    // heavy band draws more attention than the seam it is meant to support.
    slide.appendChild(el('rect', {
      x: extent.left, y: band.top, width: total, height: 2,
      fill: 'var(--slide-shadow)', opacity: 0.35,
    }));

    /* The line the instrument prints across the bar: after CIF on the front
       face, after B on the back. Only the front divides its slide exactly in
       two; the back divides one row from three, so the position is per-face data
       rather than a midpoint. Drawn inside the slide group so it travels with
       the bar, and lighter than either seam, because it is a division within one
       piece of material rather than a join between two. */
    const midline = rule669.slideMidline(face);
    slide.appendChild(el('line', {
      id: omitIds ? undefined : 'slide-midline',
      x1: extent.left, x2: extent.left + total,
      y1: midline, y2: midline,
      stroke: 'var(--slide-edge)',
      'stroke-width': 1,
      opacity: 0.7,
    }));

    /* Rows, each on the piece it is printed on. */
    const rowGroups = new Map();
    const rowLabels = new Map();
    for (const row of rows) {
      rowGroups.set(row.name, drawRow(row.slide ? slide : stock, row, graduations(g, row), g, rowLabels));
    }

    /* End caps, drawn over the plates so they sit proud of the scales. */
    drawCap(svg, 'left', extent, ruleHeight);
    drawCap(svg, 'right', extent, ruleHeight);

    const cursor = drawCursor(svg, band, ruleHeight, omitIds);
    const guides = el('g', omitIds ? {} : { id: 'reading-guides' });
    svg.insertBefore ? svg.insertBefore(guides, cursor) : svg.appendChild(guides);
    const xrayLayer = el('g', omitIds ? { class: 'xray-overlay' } : { id: 'xray-overlay', class: 'xray-overlay' });
    svg.insertBefore ? svg.insertBefore(xrayLayer, cursor) : svg.appendChild(xrayLayer);
    const focusCircle = el('circle', {
      id: omitIds ? undefined : 'focus-circle',
      cx: 0, cy: 0, r: 12,
    });
    svg.appendChild(focusCircle);

    let minimap = null;
    if (isMinimap) minimap = drawMinimap(svg, extent, band, ruleHeight);

    const parts = {
      svg, rows, rowGroups, rowLabels, focusCircle, guides, xrayLayer,
      geometry: g, stock, slide, cursor, minimap, band, face, extent,
    };
    return parts;
  }

  /**
   * The minimap's own marks: where the slide currently is, and what the main
   * view is showing. Drawn in rule coordinates on a separate strip, so the
   * renderer needs no idea how wide that strip ends up on screen.
   */
  function drawMinimap(parent, extent, band, ruleHeight) {
    const group = el('g', { id: 'minimap-overlay' });

    // A faint bar for the sliding band, so the slide's position has a track to
    // be read against.
    group.appendChild(el('rect', {
      id: 'minimap-track',
      x: extent.left, y: band.top, width: extent.width, height: band.height,
      fill: 'var(--slide)', opacity: 0.22,
    }));

    const marker = el('rect', {
      id: 'minimap-slide',
      x: extent.left, y: band.top, width: 8, height: band.height,
      fill: 'var(--slide-edge)', opacity: 0.9,
    });
    group.appendChild(marker);

    const viewport = el('rect', {
      id: 'minimap-viewport',
      x: 0, y: 0, width: 40, height: ruleHeight,
      fill: 'none', stroke: 'var(--accent)', 'stroke-width': 2, rx: 2,
    });
    group.appendChild(viewport);

    parent.appendChild(group);
    return { group, viewport, marker };
  }

  /**
   * Move the slide, the cursor, and the minimap's markers.
   *
   * The only function the animation loop calls per frame. It writes transforms
   * and two attributes, so nothing here can trigger layout.
   */
  function move(parts, slideX, cursorX, minimapWindow) {
    parts.slide.setAttribute('transform', `translate(${slideX.toFixed(2)},0)`);
    parts.cursor.setAttribute('transform', `translate(${cursorX.toFixed(2)},0)`);

    if (parts.minimap) {
      // The marker sits at the left edge of the sliding bar, so it starts at the
      // rule's index and travels with the slide exactly as the bar does.
      parts.minimap.marker.setAttribute('x', (parts.extent.left + slideX).toFixed(2));
      if (minimapWindow) {
        parts.minimap.viewport.setAttribute('x', String(minimapWindow.x));
        parts.minimap.viewport.setAttribute('width', String(minimapWindow.w));
        if (minimapWindow.y !== undefined) {
          parts.minimap.viewport.setAttribute('y', String(minimapWindow.y));
        }
        if (minimapWindow.h !== undefined) {
          parts.minimap.viewport.setAttribute('height', String(minimapWindow.h));
        }
      }
    }
  }

  /**
   * Highlight the active scales, intro scales, answer row, focus circle, and
   * lit printed scale numbers.
   */
  function highlight(parts, opts) {
    if (!parts || !parts.svg) return;
    const o = opts || {};
    const active = o.active || [];
    const intro = o.intro || [];
    const answer = o.answer || null;
    const focus = o.focus || null;
    const litMarks = o.litMarks || [];

    if (parts.svg.classList) parts.svg.classList.toggle('has-active', active.length > 0);
    for (const row of parts.rows || []) {
      const group = parts.rowGroups && parts.rowGroups.get(row.name);
      if (!group || !group.classList) continue;
      group.classList.toggle('is-active', active.includes(row.name));
      group.classList.toggle('is-intro', intro.includes(row.name));
      group.classList.toggle('is-answer', row.name === answer);
    }

    if (parts.focusCircle) {
      if (focus && focus.on) {
        parts.focusCircle.setAttribute('cx', Number(focus.x).toFixed(1));
        parts.focusCircle.setAttribute('cy', Number(focus.y).toFixed(1));
        if (parts.focusCircle.classList) parts.focusCircle.classList.toggle('on', true);
      } else if (parts.focusCircle.classList) {
        parts.focusCircle.classList.toggle('on', false);
      }
    }

    if (parts.rowLabels) {
      for (const list of parts.rowLabels.values()) {
        for (const item of list) {
          if (item.node && item.node.classList) {
            item.node.classList.toggle('is-lit', false);
            item.node.classList.toggle('is-latest', false);
            item.node.classList.toggle('is-final', false);
          }
        }
      }
      for (const entry of litMarks) {
        const list = parts.rowLabels.get(entry.row);
        if (!list) continue;
        let best = null;
        let bestDist = Infinity;
        for (const item of list) {
          const d = Math.abs(item.x - entry.x);
          if (d <= 1.2 && d < bestDist) {
            best = item;
            bestDist = d;
          }
        }
        if (best && best.node && best.node.classList) {
          best.node.classList.toggle('is-lit', true);
          best.node.classList.toggle('is-latest', !!entry.latest);
          best.node.classList.toggle('is-final', !!entry.final);
        }
      }
    }
  }

  function formatStepLabel(def, v, anchorV, full) {
    if (def.kind === 'log') {
      const decade = Math.pow(10, Math.floor(Math.log10(anchorV) + 1e-9));
      const m = v / decade;
      const s = String(Number(m.toFixed(3)));
      if (full) return s;
      const dot = s.indexOf('.');
      return dot >= 0 ? s.slice(dot) : s;
    }
    const rounded = Number(v.toFixed(3));
    if (Math.abs(rounded) >= 1) return compact(rounded, 1);
    return belowOne(rounded, 2);
  }

  /**
   * Progressive graduation-counting steps from the preceding printed landmark
   * up to `targetValue` on `row`, ordered hierarchically by tick grade so a
   * reader can follow along step by step.
   */
  function readingSteps(g, row, targetValue, opts) {
    if (!row || !row.scale || !row.regions || !Number.isFinite(targetValue)) return [];
    const includeAnchor = !!(opts && opts.includeAnchor);
    const targetX = g.posOf(row.scale, targetValue);
    if (!Number.isFinite(targetX) || targetX < -1e-6 || targetX > g.axisPx + 1e-6) return [];

    const def = g.describe(row.scale);
    const marks = collectRegionMarks(g, def, row);
    const labelled = marks.filter((m) => m.label);

    const exact = labelled.find((m) => Math.abs(m.x - targetX) <= 1.0);
    if (exact) {
      return [{
        x: exact.x,
        v: exact.v,
        label: formatStepLabel(def, exact.v, exact.v, true),
        grade: exact.grade,
        printed: includeAnchor ? true : undefined,
        isFinal: true,
        onTick: true,
      }];
    }

    let anchor = null;
    for (const m of labelled) {
      if (m.x <= targetX + 0.5) anchor = m;
      else break;
    }
    if (!anchor) return [];

    const between = marks.filter((m) => !m.label && m.x > anchor.x + 0.05 && m.x <= targetX + 0.5);
    const picked = [];
    let curX = anchor.x;
    for (const grade of [0, 1, 2]) {
      for (const m of between) {
        if (m.grade === grade && m.x > curX + 0.05) {
          picked.push(m);
          curX = m.x;
        }
      }
    }

    const out = picked.map((m) => ({
      x: m.x,
      v: m.v,
      label: formatStepLabel(def, m.v, anchor.v, false),
      grade: m.grade,
      printed: includeAnchor ? false : undefined,
      isFinal: false,
      onTick: true,
    }));

    const last = out[out.length - 1];
    if (!last || Math.abs(last.x - targetX) > 0.8) {
      out.push({
        x: targetX,
        v: targetValue,
        label: formatStepLabel(def, targetValue, anchor.v, false),
        grade: 2,
        printed: includeAnchor ? false : undefined,
        isFinal: true,
        onTick: false,
      });
    }
    if (out.length) out[out.length - 1].isFinal = true;

    if (includeAnchor) {
      return [{
        x: anchor.x,
        v: anchor.v,
        label: formatStepLabel(def, anchor.v, anchor.v, true),
        grade: anchor.grade,
        printed: true,
        isFinal: false,
        onTick: true,
      }].concat(out);
    }
    return out;
  }

  /**
   * Count-along graduation steps from the starting index to `targetValue` on `row`.
   */
  function countSteps(g, row, targetValue, opts) {
    if (!row || !row.scale || !row.regions || !Number.isFinite(targetValue)) return [];
    const targetX = g.posOf(row.scale, targetValue);
    if (!Number.isFinite(targetX) || targetX < -1e-6 || targetX > g.axisPx + 1e-6) return [];

    const def = g.describe(row.scale);
    const marks = collectRegionMarks(g, def, row);
    const labelled = marks.filter((m) => m.label && m.label !== 'π');
    const fromRight = !!(opts && opts.fromRight);

    if (fromRight) {
      const majors = labelled
        .filter((m) => !m.small && m.x >= targetX - 0.5)
        .sort((a, b) => b.x - a.x);
      const out = majors.map((m) => ({
        x: m.x,
        v: m.v,
        label: m.label,
        grade: m.grade,
        printed: true,
        isFinal: false,
        onTick: true,
      }));
      const last = out[out.length - 1];
      if (last && Math.abs(last.x - targetX) <= 1.0) {
        last.isFinal = true;
        return out;
      }
      out.push({
        x: targetX,
        v: targetValue,
        label: String(Number(targetValue.toPrecision(4))),
        grade: 2,
        printed: false,
        isFinal: true,
        onTick: !!marks.find((m) => Math.abs(m.x - targetX) <= 0.8),
      });
      return out;
    }

    const out = [];
    if (def.kind === 'log') {
      const targetDecade = Math.pow(10, Math.floor(Math.log10(targetValue) + 1e-9));
      for (const m of labelled) {
        const mDecade = Math.pow(10, Math.floor(Math.log10(m.v) + 1e-9));
        if (mDecade < targetDecade && Math.abs(m.v - mDecade) < 1e-9) {
          out.push({
            x: m.x, v: m.v, label: m.label, grade: m.grade,
            printed: true, isFinal: false, onTick: true,
          });
        }
      }

      let anchor = null;
      for (const m of labelled) {
        if (m.x <= targetX + 0.5) anchor = m;
        else break;
      }
      if (!anchor) return out;

      if (anchor.small) {
        const decMark = labelled.find((m) => Math.abs(m.v - targetDecade) < 1e-9);
        if (decMark && !out.some((s) => Math.abs(s.x - decMark.x) < 0.5)) {
          out.push({
            x: decMark.x, v: decMark.v, label: decMark.label, grade: decMark.grade,
            printed: true, isFinal: false, onTick: true,
          });
        }
        for (const m of labelled) {
          if (m.small && m.v >= targetDecade && m.x <= anchor.x + 0.5) {
            out.push({
              x: m.x, v: m.v, label: formatStepLabel(def, m.v, m.v, true),
              grade: m.grade, printed: true, isFinal: false, onTick: true,
            });
          }
        }
      } else {
        for (const m of labelled) {
          if (!m.small && m.v >= targetDecade - 1e-9 && m.x <= anchor.x + 0.5) {
            const mult = m.v / targetDecade;
            if (Math.abs(mult - Math.round(mult)) < 1e-6) {
              out.push({
                x: m.x, v: m.v, label: m.label, grade: m.grade,
                printed: true, isFinal: false, onTick: true,
              });
            }
          }
        }
      }

      const lastPrinted = out[out.length - 1];
      if (lastPrinted && Math.abs(lastPrinted.x - targetX) <= 1.0) {
        lastPrinted.isFinal = true;
        return out;
      }

      const subSteps = readingSteps(g, row, targetValue);
      let prevX = lastPrinted ? lastPrinted.x : -Infinity;
      for (const s of subSteps) {
        const full = s.isFinal || (s.x - prevX >= 12);
        out.push({
          x: s.x,
          v: s.v,
          label: formatStepLabel(def, s.v, anchor.v, full),
          grade: s.grade,
          printed: false,
          isFinal: s.isFinal,
          onTick: s.onTick,
        });
        prevX = s.x;
      }
      if (out.length) out[out.length - 1].isFinal = true;
      return out;
    }

    if (def.kind === 'projected') {
      let anchor = null;
      for (const m of labelled) {
        if (m.x <= targetX + 0.5) anchor = m;
        else break;
      }
      const isSrt = def.decadeShift === 2;
      for (const m of labelled) {
        const major = isSrt
          ? Math.abs(m.v - Math.round(m.v)) < 1e-6 || Math.abs(m.v - 0.6) < 1e-6
          : Math.abs(m.v % 10) < 1e-6;
        if (m.x <= targetX + 0.5 && major) {
          out.push({
            x: m.x, v: m.v, label: m.label, grade: m.grade,
            printed: true, isFinal: false, onTick: true,
          });
        }
      }
      if (anchor && !out.some((s) => Math.abs(s.x - anchor.x) < 0.5)) {
        out.push({
          x: anchor.x, v: anchor.v, label: anchor.label, grade: anchor.grade,
          printed: true, isFinal: false, onTick: true,
        });
      }
      const last = out[out.length - 1];
      if (last && Math.abs(last.x - targetX) <= 1.0) {
        last.isFinal = true;
        return out;
      }
      for (const s of readingSteps(g, row, targetValue)) {
        out.push({
          x: s.x, v: s.v, label: s.label, grade: s.grade,
          printed: false, isFinal: s.isFinal, onTick: s.onTick,
        });
      }
      if (out.length) out[out.length - 1].isFinal = true;
      return out;
    }

    if (def.kind === 'log-log' || def.kind === 'reciprocal'
      || def.kind === 'folded' || def.kind === 'folded-reciprocal') {
      let anchor = null;
      const upTo = [];
      for (const m of labelled) {
        if (m.x <= targetX + 0.5) {
          anchor = m;
          upTo.push(m);
        } else break;
      }
      const maxLandmarks = 5;
      const stride = upTo.length > maxLandmarks ? Math.ceil(upTo.length / maxLandmarks) : 1;
      upTo.forEach((m, idx) => {
        if (idx === 0 || idx === upTo.length - 1 || idx % stride === 0) {
          out.push({
            x: m.x, v: m.v, label: m.label, grade: m.grade,
            printed: true, isFinal: false, onTick: true,
          });
        }
      });
      const last = out[out.length - 1];
      if (last && Math.abs(last.x - targetX) <= 1.0) {
        last.isFinal = true;
        return out;
      }
      if (anchor) {
        for (const s of readingSteps(g, row, targetValue)) {
          out.push({
            x: s.x, v: s.v, label: s.label, grade: s.grade,
            printed: false, isFinal: s.isFinal, onTick: s.onTick,
          });
        }
      }
      if (out.length) out[out.length - 1].isFinal = true;
      return out;
    }

    // Linear (L) or fallback: walk labelled marks up to anchor, then sub-steps.
    let anchor = null;
    for (const m of labelled) {
      if (m.x <= targetX + 0.5) {
        anchor = m;
        out.push({
          x: m.x, v: m.v, label: m.label, grade: m.grade,
          printed: true, isFinal: false, onTick: true,
        });
      } else break;
    }
    const last = out[out.length - 1];
    if (last && Math.abs(last.x - targetX) <= 1.0) {
      last.isFinal = true;
      return out;
    }
    for (const s of readingSteps(g, row, targetValue)) {
      out.push({
        x: s.x, v: s.v, label: s.label, grade: s.grade,
        printed: false, isFinal: s.isFinal, onTick: s.onTick,
      });
    }
    if (out.length) out[out.length - 1].isFinal = true;
    return out;
  }

  /**
   * Draw the first `count` progressive reading ticks and labels on `parts.guides`.
   */
  function reading(parts, opts) {
    if (!parts || !parts.guides) return;
    const guides = parts.guides;
    guides.innerHTML = '';
    if (guides.children && Array.isArray(guides.children)) guides.children.length = 0;

    const o = opts || {};
    const row = o.row;
    const steps = o.steps || [];
    const shown = Math.min(o.count || 0, steps.length);
    if (!row || shown <= 0) return;

    const offset = row.slide ? (o.slideX || 0) : 0;
    const mirrored = !!row.mirror;
    const tickBase = mirrored ? row.y - row.height : row.y;
    const tickDir = mirrored ? 1 : -1;

    const tier1Y = mirrored
      ? tickBase + row.height * GRADES[1].len + 1.2 + 5.2 * 0.72
      : tickBase - row.height * GRADES[1].len - 1.2;
    const tier2Y = mirrored
      ? tickBase + row.height * rule669.TALLEST_GRADUATION + 1.8 + 9 * 0.72
      : tickBase - row.height * rule669.TALLEST_GRADUATION - 3.6;

    let lastTier1Right = -Infinity;
    for (let i = 0; i < shown; i++) {
      const step = steps[i];
      const x = step.x + offset;
      const isLatest = i === shown - 1;
      const suffix = (step.isFinal ? ' is-final' : '') + (isLatest ? ' is-latest' : '');

      const tickAttrs = {
        class: `reading-tick${suffix}`,
        'data-step': i,
        x1: x.toFixed(1),
        x2: x.toFixed(1),
        y1: tickBase.toFixed(1),
        y2: (tickBase + tickDir * row.height * GRADES[step.grade].len).toFixed(1),
      };
      if (!step.onTick) tickAttrs['stroke-dasharray'] = '2 1.5';
      guides.appendChild(el('line', tickAttrs));

      const size = step.isFinal ? 6.2 : 5.2;
      const halfW = (step.label.length * 2.8) / 2;
      if (!step.isFinal && x - halfW <= lastTier1Right + 0.8) continue;
      if (!step.isFinal) lastTier1Right = x + halfW;

      const text = el('text', {
        class: `reading-label${suffix}`,
        'data-step': i,
        x: x.toFixed(1),
        y: (step.isFinal ? tier2Y : tier1Y).toFixed(1),
        'text-anchor': 'middle',
        'font-size': size.toFixed(1),
      });
      text.textContent = step.label;
      guides.appendChild(text);
    }
  }

  /**
   * Draw highlighted ticks and unprinted callout labels across arbitrary rows.
   */
  function guides(parts, opts) {
    if (!parts || !parts.guides) return;
    const host = parts.guides;
    host.innerHTML = '';
    if (host.children && Array.isArray(host.children)) host.children.length = 0;

    const o = opts || {};
    const marks = o.marks || [];
    if (!marks.length) return;
    const slideX = o.slideX || 0;
    const lastRightByRow = new Map();

    for (let i = 0; i < marks.length; i++) {
      const m = marks[i];
      const row = (parts.rows || []).find((r) => r.name === m.rowName);
      if (!row) continue;

      const offset = row.slide ? slideX : 0;
      const x = m.x + offset;
      const mirrored = !!row.mirror;
      const tickBase = mirrored ? row.y - row.height : row.y;
      const tickDir = mirrored ? 1 : -1;
      const suffix = (m.isFinal ? ' is-final' : '') + (m.isLatest ? ' is-latest' : '');

      const grade = GRADES[m.grade] || GRADES[1];
      const tickAttrs = {
        class: `reading-tick${suffix}`,
        'data-step': i,
        'data-row': row.name,
        x1: x.toFixed(1),
        x2: x.toFixed(1),
        y1: tickBase.toFixed(1),
        y2: (tickBase + tickDir * row.height * grade.len).toFixed(1),
      };
      if (m.onTick === false) tickAttrs['stroke-dasharray'] = '2 1.5';
      host.appendChild(el('line', tickAttrs));

      if (m.printed) continue;

      const tier1Y = mirrored
        ? tickBase + row.height * GRADES[1].len + 1.2 + 5.2 * 0.72
        : tickBase - row.height * GRADES[1].len - 1.2;
      const tier2Y = mirrored
        ? tickBase + row.height * rule669.TALLEST_GRADUATION + 1.8 + 9 * 0.72
        : tickBase - row.height * rule669.TALLEST_GRADUATION - 3.6;

      const size = m.isFinal ? 6.2 : 5.2;
      const labelText = String(m.label || '');
      const halfW = (labelText.length * 2.8) / 2;
      const prevRight = lastRightByRow.has(row.name) ? lastRightByRow.get(row.name) : -Infinity;
      if (!m.isFinal && x - halfW <= prevRight + 0.8) continue;
      if (!m.isFinal) lastRightByRow.set(row.name, x + halfW);

      const text = el('text', {
        class: `reading-label${suffix}`,
        'data-step': i,
        'data-row': row.name,
        x: x.toFixed(1),
        y: (m.isFinal ? tier2Y : tier1Y).toFixed(1),
        'text-anchor': 'middle',
        'font-size': size.toFixed(1),
      });
      text.textContent = labelText;
      host.appendChild(text);
    }
  }

  /**
   * Expand a plan's semantic `stages` into fine-grained animation beats.
   */
  function buildBeats(planObj, g, rows) {
    if (!planObj || !planObj.supported || !Array.isArray(planObj.stages) || !planObj.stages.length) {
      return [];
    }
    const rowByName = (name) => (rows || []).find((r) => r.name === name) || null;
    const rowCenterY = (row) => row.y - row.height / 2;

    const beats = [];
    let slide = 0;
    let cursor = 0;
    let focusX = 0;
    let focusY = rows && rows.length ? rowCenterY(rows[0]) : 0;
    let focusOn = false;

    const withFlags = (list) => list.map((m, idx) => Object.assign({}, m, {
      isLatest: idx === list.length - 1,
    }));

    planObj.stages.forEach((stage, major) => {
      if (stage.kind === 'intro') {
        const firstRow = rowByName(stage.scales && stage.scales[0]) || (rows && rows[0]);
        focusY = firstRow ? rowCenterY(firstRow) : focusY;
        beats.push({
          major,
          minor: false,
          kind: 'scales',
          durationMs: 1200,
          slide,
          cursor,
          focusX,
          focusY,
          focusOn: false,
          zoomMode: 'overview',
          introScales: stage.scales || [],
          answerScale: null,
          marks: [],
          label: `Highlight ${(stage.scales || []).join(' & ')} scales`,
        });
        return;
      }

      if (stage.kind === 'slide-to') {
        const slideRow = rowByName(stage.slideScale);
        const targetRow = rowByName(stage.targetScale);
        if (!slideRow || !targetRow) return;

        const indexX = g.posOf(slideRow.scale, stage.indexValue);
        const indexLabel = (stage.indexValue === 10 || stage.indexValue === 100) ? '1' : String(stage.indexValue);
        const cIndexMark = {
          rowName: slideRow.name,
          x: indexX,
          label: indexLabel,
          grade: 0,
          printed: true,
          isFinal: false,
          onTick: true,
        };

        focusX = slide + indexX;
        focusY = rowCenterY(slideRow);
        focusOn = true;
        beats.push({
          major,
          minor: true,
          kind: 'mark',
          durationMs: 850,
          slide,
          cursor,
          focusX,
          focusY,
          focusOn: true,
          zoomMode: 'close',
          introScales: [],
          answerScale: null,
          marks: [Object.assign({}, cIndexMark, { isLatest: true })],
          label: `Highlight ${slideRow.name} index (${indexLabel})`,
        });

        let steps = countSteps(g, targetRow, stage.targetValue, { fromRight: !!stage.fromRight });
        if (!steps.length) {
          const rawTx = g.posOf(targetRow.scale, stage.targetValue);
          const tx = Number.isFinite(rawTx) ? Math.max(0, Math.min(g.axisPx, rawTx)) : 0;
          steps = [{
            x: tx, v: stage.targetValue, label: String(stage.targetValue),
            grade: 2, printed: false, isFinal: true, onTick: false,
          }];
        }

        const acc = [];
        steps.forEach((s, i) => {
          const isLast = i === steps.length - 1;
          const nextSlide = s.x - indexX;
          const moved = Math.abs(nextSlide - slide) > 0.5;
          slide = nextSlide;
          focusX = s.x;
          focusY = rowCenterY(targetRow);
          focusOn = true;
          acc.push({
            rowName: targetRow.name,
            x: s.x,
            label: s.label,
            grade: s.grade,
            printed: s.printed,
            isFinal: s.isFinal,
            onTick: s.onTick,
          });
          const dMarks = withFlags(acc);
          const allMarks = [Object.assign({}, cIndexMark, { isLatest: false })].concat(dMarks);
          beats.push({
            major,
            minor: !isLast,
            kind: moved ? 'move' : 'mark',
            durationMs: moved ? 900 : 800,
            slide,
            cursor,
            focusX,
            focusY,
            focusOn: true,
            zoomMode: 'close',
            introScales: [],
            answerScale: null,
            marks: allMarks,
            label: moved
              ? `Slide ${slideRow.name} to ${s.label} on ${targetRow.name}`
              : `Count ${s.label} on ${targetRow.name}`,
          });
        });
        return;
      }

      if (stage.kind === 'cursor-to') {
        const row = rowByName(stage.scale);
        if (!row) return;
        const offset = row.slide ? slide : 0;

        let steps;
        if (stage.direct) {
          const tx = g.posOf(row.scale, stage.value);
          const label = (stage.value === 10 || stage.value === 100) ? '1' : String(stage.value);
          steps = [{
            x: tx,
            v: stage.value,
            label,
            grade: 0,
            printed: true,
            isFinal: true,
            onTick: true,
          }];
        } else {
          steps = countSteps(g, row, stage.value, { fromRight: !!stage.fromRight });
          if (!steps.length) {
            const rawTx = g.posOf(row.scale, stage.value);
            const tx = Number.isFinite(rawTx) ? Math.max(0, Math.min(g.axisPx, rawTx)) : 0;
            steps = [{
              x: tx, v: stage.value, label: String(stage.value),
              grade: 2, printed: false, isFinal: true, onTick: false,
            }];
          }
        }

        const acc = [];
        steps.forEach((s, i) => {
          const isLast = i === steps.length - 1;
          cursor = offset + s.x;
          focusX = cursor;
          focusY = rowCenterY(row);
          focusOn = true;
          acc.push({
            rowName: row.name,
            x: s.x,
            label: s.label,
            grade: s.grade,
            printed: s.printed,
            isFinal: s.isFinal,
            onTick: s.onTick,
          });
          beats.push({
            major,
            minor: !isLast,
            kind: 'move',
            durationMs: 900,
            slide,
            cursor,
            focusX,
            focusY,
            focusOn: true,
            zoomMode: 'close',
            introScales: [],
            answerScale: null,
            marks: withFlags(acc),
            label: `Move cursor to ${s.label} on ${row.name}`,
          });
        });
        return;
      }

      if (stage.kind === 'align-slide') {
        const slideRow = rowByName(stage.slideScale);
        const targetRow = rowByName(stage.targetScale);
        if (!slideRow || !targetRow) return;

        focusX = cursor;
        focusY = rowCenterY(slideRow);
        focusOn = true;
        beats.push({
          major,
          minor: true,
          kind: 'focus',
          durationMs: 850,
          slide,
          cursor,
          focusX,
          focusY,
          focusOn: true,
          zoomMode: 'close',
          introScales: [],
          answerScale: null,
          marks: [],
          label: `Focus on ${slideRow.name}`,
        });

        const valX = g.posOf(slideRow.scale, stage.value);
        slide = cursor - valX;
        beats.push({
          major,
          minor: false,
          kind: 'move',
          durationMs: 1100,
          slide,
          cursor,
          focusX: cursor,
          focusY,
          focusOn: true,
          zoomMode: 'close',
          introScales: [],
          answerScale: null,
          marks: [{
            rowName: slideRow.name,
            x: valX,
            label: String(stage.value),
            grade: 1,
            printed: false,
            isFinal: true,
            isLatest: true,
            onTick: true,
          }],
          label: `Slide ${stage.value} on ${slideRow.name} under cursor`,
        });
        return;
      }

      if (stage.kind === 'read') {
        const row = rowByName(stage.scale);
        if (!row) return;
        const targetY = rowCenterY(row);

        let rSteps = readingSteps(g, row, stage.value, { includeAnchor: true });
        if (!rSteps.length) {
          const rawRx = g.posOf(row.scale, stage.value);
          const rx = Number.isFinite(rawRx) ? Math.max(0, Math.min(g.axisPx, rawRx)) : 0;
          rSteps = [{
            x: rx, v: stage.value, label: String(stage.value),
            grade: 2, printed: false, isFinal: true, onTick: false,
          }];
        }

        if (!focusOn || Math.abs(focusY - targetY) > 0.5 || stage.fromScale !== stage.scale) {
          focusX = cursor;
          focusY = targetY;
          focusOn = true;
          beats.push({
            major,
            minor: true,
            kind: 'focus',
            durationMs: 950,
            slide,
            cursor,
            focusX,
            focusY,
            focusOn: true,
            zoomMode: 'close',
            introScales: [],
            answerScale: row.name,
            marks: [],
            label: `Move focus circle to ${row.name}`,
          });
        }

        const acc = [];
        rSteps.forEach((s, i) => {
          const isLast = i === rSteps.length - 1;
          acc.push({
            rowName: row.name,
            x: s.x,
            label: s.label,
            grade: s.grade,
            printed: s.printed,
            isFinal: s.isFinal,
            onTick: s.onTick,
          });
          beats.push({
            major,
            minor: !isLast,
            kind: 'read',
            durationMs: 850,
            slide,
            cursor,
            focusX: cursor,
            focusY: targetY,
            focusOn: true,
            zoomMode: 'close',
            introScales: [],
            answerScale: row.name,
            marks: withFlags(acc),
            label: isLast ? `Read ${s.label} on ${row.name}` : `Highlight ${s.label} on ${row.name}`,
          });
        });
      }
    });

    return beats;
  }

  /**
   * Draw a compact sticky left-hand legend gutter matching the current face.
   */
  function drawLegends(svg, options, opts) {
    const o = opts || {};
    const face = o.face || 'front';
    const rows = rule669.layout(face);
    const band = rule669.slideBand(face);
    const ruleHeight = rule669.height();
    const extent = drawnExtent(options.axisPx);
    const gutterW = 38;
    const gutterLeft = -gutterW;

    svg.innerHTML = '';
    if (svg.children && Array.isArray(svg.children)) svg.children.length = 0;
    svg.setAttribute('viewBox', `${gutterLeft} 0 ${gutterW} ${ruleHeight}`);

    svg.appendChild(el('rect', {
      x: gutterLeft, y: 0, width: gutterW, height: band.top,
      fill: 'var(--stock)', stroke: 'var(--stock-edge)', 'stroke-width': 1,
    }));
    svg.appendChild(el('rect', {
      x: gutterLeft, y: band.bottom, width: gutterW, height: ruleHeight - band.bottom,
      fill: 'var(--stock)', stroke: 'var(--stock-edge)', 'stroke-width': 1,
    }));
    svg.appendChild(el('rect', {
      x: gutterLeft, y: band.top, width: gutterW, height: band.height,
      fill: 'var(--slide)', stroke: 'var(--slide-edge)', 'stroke-width': 1,
    }));

    const rowGroups = new Map();
    for (const row of rows) {
      const group = el('g', { class: `row${row.slide ? ' on-slide' : ''}`, 'data-row': row.name });
      group.appendChild(el('rect', {
        class: 'answer-band',
        x: gutterLeft,
        y: (row.y - row.height).toFixed(1),
        width: gutterW,
        height: row.height.toFixed(1),
        fill: 'rgba(242,166,90,.22)',
        opacity: 0,
      }));
      const ink = row.slide ? 'var(--slide-ink)' : 'var(--rule-ink)';
      const name = el('text', {
        class: 'scale-legend',
        x: -6,
        y: (row.y - row.height * 0.5 + 3.5).toFixed(1),
        'text-anchor': 'end',
        fill: ink,
        'font-size': 10,
        'letter-spacing': 0.4,
        opacity: 0.92,
      });
      name.textContent = row.label;
      group.appendChild(name);
      svg.appendChild(group);
      rowGroups.set(row.name, group);
    }

    return { svg, rows, rowGroups, extent, gutterLeft, gutterW, ruleHeight };
  }

  function highlightLegends(legendParts, opts) {
    if (!legendParts || !legendParts.svg) return;
    const o = opts || {};
    const active = o.active || [];
    const intro = o.intro || [];
    const answer = o.answer || null;
    if (legendParts.svg.classList) {
      legendParts.svg.classList.toggle('has-active', active.length > 0);
    }
    for (const row of legendParts.rows || []) {
      const group = legendParts.rowGroups && legendParts.rowGroups.get(row.name);
      if (!group || !group.classList) continue;
      group.classList.toggle('is-active', active.includes(row.name));
      group.classList.toggle('is-intro', intro.includes(row.name));
      group.classList.toggle('is-answer', row.name === answer);
    }
  }

  function fmtShort(v) {
    if (!Number.isFinite(v)) return '?';
    return String(Number(v.toPrecision(3)));
  }

  /**
   * Draw logarithmic distance X-Ray bars onto `parts.xrayLayer`.
   */
  function xray(parts, opts) {
    if (!parts || !parts.xrayLayer) return;
    const host = parts.xrayLayer;
    host.innerHTML = '';
    if (host.children && Array.isArray(host.children)) host.children.length = 0;
    const o = opts || {};
    if (!o.enabled) return;

    const g = parts.geometry;
    const slideX = o.slideX || 0;
    const cursorX = o.cursorX || 0;
    const active = o.activeScales || [];

    const drawBar = (xA, xB, yTop, h, cls, labelText) => {
      const left = Math.min(xA, xB);
      const width = Math.abs(xB - xA);
      if (width < 2) return;
      host.appendChild(el('rect', {
        class: cls,
        x: left.toFixed(1),
        y: yTop.toFixed(1),
        width: width.toFixed(1),
        height: h.toFixed(1),
        rx: 2,
      }));
      if (width >= 28 && labelText) {
        const text = el('text', {
          class: 'xray-label',
          x: (left + width / 2).toFixed(1),
          y: (yTop + h / 2 + 2.2).toFixed(1),
          'text-anchor': 'middle',
        });
        text.textContent = labelText;
        host.appendChild(text);
      }
    };

    if (Math.abs(slideX) > 2) {
      const stockRow = parts.rows.find((r) => !r.slide && active.includes(r.name))
        || parts.rows.find((r) => r.name === 'D');
      const slideRow = parts.rows.find((r) => r.slide && active.includes(r.name))
        || parts.rows.find((r) => r.name === 'C');
      if (!stockRow || !slideRow) return;

      const x0 = slideX >= 0 ? 0 : g.axisPx;
      const x1 = slideX >= 0 ? slideX : g.axisPx + slideX;
      const stockTop = stockRow.y - stockRow.height * 0.45;
      const slideTop = slideRow.y - slideRow.height * 0.45;

      drawBar(x0, x1, stockTop, 7, 'xray-bar is-stock', `log(${fmtShort(g.read('D', x1))})`);
      drawBar(x1, cursorX, slideTop, 7, 'xray-bar is-slide',
        `${cursorX >= x1 ? '+' : '−'} log(${fmtShort(g.read('C', cursorX, slideX))})`);

      if (cursorX > 4) {
        const totalY = stockRow.y - 2;
        host.appendChild(el('line', {
          class: 'xray-total',
          x1: '0', x2: cursorX.toFixed(1),
          y1: totalY.toFixed(1), y2: totalY.toFixed(1),
        }));
        const tot = el('text', {
          class: 'xray-label',
          x: Math.min(g.axisPx - 24, cursorX + 4).toFixed(1),
          y: (totalY - 2.5).toFixed(1),
          'text-anchor': 'start',
        });
        tot.textContent = `= ${fmtShort(g.read(stockRow.scale, cursorX))}`;
        host.appendChild(tot);
      }
    } else if (cursorX > 2) {
      const stockRow = parts.rows.find((r) => active.includes(r.name))
        || parts.rows.find((r) => r.name === 'D');
      if (!stockRow) return;
      const pct = ((cursorX / g.axisPx) * 100).toFixed(0);
      drawBar(0, cursorX, stockRow.y - stockRow.height * 0.45, 7, 'xray-bar is-stock', `d = ${pct}% of decade`);
    }
  }

  /**
   * Filter beats for Guided (all beats) vs Direct (major beats only) mode.
   */
  function filterBeats(beats, opts) {
    if (!Array.isArray(beats)) return [];
    if (opts && opts.guided === false) return beats.filter((b) => !b.minor);
    return beats.slice();
  }

  return {
    draw, drawLegends, highlightLegends, move, highlight, xray,
    readingSteps, countSteps, buildBeats, filterBeats, reading, guides, graduations, drawnExtent,
    LEGEND_GAP, MIN_TICK,
    baseStep, snap125, resolveLabel, cyclicLabel, logLabel, belowOne,
  };
});
