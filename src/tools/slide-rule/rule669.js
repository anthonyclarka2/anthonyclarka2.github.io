/**
 * The K&E 4181-3 as an instrument: its two faces, its rows, and what is printed
 * on each.
 *
 * The photographs show a two-sided rule, so this is not one scale list but two
 * complementary ones. The geometry of every scale reduces to the single
 * logarithmic axis in geometry.js; what lives here is the physical arrangement
 * -- which face you are looking at, which scales move with the slide, and in
 * what order they are printed top to bottom.
 *
 * Rows are marked `slide: true` when they travel with the moving rule. A row
 * marked `unverified` is one whose graduations could not be recovered from a
 * photograph; it is drawn with its name so the layout is honest about what is
 * printed, but its ticks are not invented.
 *
 * The two faces were swapped in an earlier reading of the photographs. The
 * front carries DF and the log-log pair LL2/LL3; the back carries L, K and A
 * and the log-log pair LL01/LL1. `tests/slide-rule/rule669.test.js` holds the
 * specification as a table so the next reading error is caught rather than
 * shipped.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.SlideRule669 = factory();
})(typeof self !== 'undefined' ? self : globalThis, function () {
  'use strict';

  /* --------------------------------------------------------------- metrics
     Measured off the photographs rather than chosen. The front photograph is
     7859 x 1356 and the rule in it is 7754px long and 1004px tall cap to cap;
     the graduated length is 5895px and the front's row pitch is 99.2px. Every
     number below is one of those ratios, expressed in row-heights so the whole
     rule scales from a single decision about how tall a row is.

     The measurements matter because they are what makes the drawing the
     instrument's shape rather than a tall thin sketch of a slide rule: at
     1114 x 376 the app was drawing the rule at 2.96:1 where the instrument is
     6.96:1, more than twice as stubby as the thing it depicts. */
  const ROW_H = 26;

  /* The body's height in front-row-heights. 1004px of ivory against a 99.2px
     row pitch. It is the same physical height on both faces, which is why the
     back's eleven rows are shorter than the front's ten rather than the back
     being taller. */
  const IVORY_H = 10.12 * ROW_H;

  /* The graduated length: one decade of C and D, which is what every other row
     is laid over. 5895px against the 99.2px row pitch. */
  const AXIS_W = 59.4 * ROW_H;

  /* Ivory either side of the graduations. The left is the column the row names
     are printed in; the right carries each row's range caption and the maker's
     mark. Measured at 438px and 658px. */
  const LEGEND_COL = 4.4 * ROW_H;
  const END_COL = 6.6 * ROW_H;

  /* How far the names stop short of the index: 65px on the front photograph,
     which is where the legend column meets the graduated area. Kept separate
     from the column's own width because the two do different jobs -- the width
     reserves the ivory, the gap is the air between a name and the first
     graduation, and a row whose name touched its scale would read as one
     string. */
  const LEGEND_GAP = 0.65 * ROW_H;

  /* The aluminium end caps, measured at 391px and 355px. */
  const CAP_L = 3.9 * ROW_H;
  const CAP_R = 3.6 * ROW_H;

  /* The seam is drawn taller than a hairline. On the instrument it is a groove
     where the sliding bar meets the fixed plate; here it is what tells a viewer
     that the middle rows can move at all, and a groove an instrument maker
     would be proud of is invisible at screen size. */
  const SEAM = 8;

  /* How each class of graduation is printed, as a fraction of its row's height.
     The instrument prints the values it names on long ticks and fills in between
     with short ones, so a scale reads at a glance: the long ticks are the
     landmarks a reader aims the cursor at.

     These live here rather than in the renderer because the slide plate has to
     know how far a row's printing reaches above its baseline in order to size
     itself around it. Duplicating the number in two modules is how the plate
     and the graduations came to disagree about where the slide begins. */
  const GRADES = [
    { len: 0.46, width: 1, opacity: 0.9, font: 9 },     // labelled
    { len: 0.32, width: 0.7, opacity: 0.7, font: 7.5 }, // between the labels
    { len: 0.20, width: 0.55, opacity: 0.55, font: 7 }, // fine subdivision
  ];

  /* The tallest graduation, and therefore how far a row's printing reaches
     above its baseline. A row's `y` is its BASELINE: its graduations are drawn
     upward from it, so its printed extent is [y - height * TALLEST, y]. */
  const TALLEST_GRADUATION = GRADES[0].len;

  /**
   * The numbers each log-log row prints, left to right.
   *
   * An entry is either a bare number -- a value the row prints -- or `{ run:
   * [from, to, step] }`, which stands for every value from one to the other at
   * that step. Written as objects rather than as bare arrays because a list of
   * three numbers and a run of three numbers are otherwise the same shape, and
   * LL03 prints three numbers in a row that are not a run: `.005 .002 .001`.
   *
   * These were read at 1:1 from the two photographs. LL2's `1.11 1.15 ... 2 2.5
   * e`, LL3's `3` through `20000`, LL01's `.99` to `.90` and LL1's `1.01` to
   * `1.1` are transcribed. LL03's numbers were dictated from the instrument and
   * are exact.
   */
  const LL_MARKS = {
    LL01: [0.985, { run: [0.98, 0.91, 0.01] }],
    // .90 down to .80 every two hundredths, then .80 down to .40 every five
    // hundredths. The row's own ends are named separately, in LL_ENDS.
    LL02: [{ run: [0.90, 0.80, 0.02] }, { run: [0.80, 0.40, 0.05] }],
    // .35 down to .10 every five hundredths, .05 down to .01 every hundredth,
    // and then the three the row prints below a hundredth and the three below a
    // thousandth -- which are NOT evenly spaced, which is why they are named.
    LL03: [{ run: [0.35, 0.10, 0.05] }, { run: [0.05, 0.01, 0.01] },
      0.005, 0.002, 0.001, 0.0005, 0.0002, 0.0001],
    LL1: [1.015, { run: [1.02, 1.10, 0.01] }],
    LL2: [1.11, 1.15, 1.2, 1.25, 1.3, 1.35, 1.4, 1.5, 1.6, 1.7, 1.8, 1.9, 2, 2.5],
    // Not a run above a hundred: the instrument thins its labels to the same
    // 1-2-5 series the graduations themselves are spaced on, so 100 200 500
    // 1000 2000 5000 10000 20000 is what is printed.
    LL3: [{ run: [3, 10, 1] }, 15, { run: [20, 50, 10] },
      100, 200, 500, 1000, 2000, 5000, 10000, 20000],
  };

  /**
   * The rows that have been walked mark by mark, described the way the
   * instrument is graduated.
   *
   * Each stretch is a run of values with the step they are marked at, and the
   * steps at which a mark is printed longer: `medium` for the tick a reader
   * counts in fives at, `long` for the one they count tens at. Grade and label
   * are INDEPENDENT -- the numbers a row prints are listed in LL_MARKS above,
   * and a stretch says nothing about which of its marks carry one -- because on
   * LL03 the printed `.005`, `.002` and `.001` sit on medium ticks while the
   * printed `.0005`, `.0002` and `.0001` sit on long ones. A model that graded a
   * mark by whether it was printed would get one of those two groups wrong.
   *
   * LL02, dictated from the instrument and checked against the photograph at
   * 1:1. The row opens on a long unlabelled tick at e^-0.1; four short ticks
   * take it to `.90`, whose graduation runs between its last two characters;
   * from .90 to .80 the subdivision is thousandths with the fives medium and the
   * tens long; and from .80 down to the row's foot the subdivision is
   * two-thousandths with every fifth mark medium and the twenty-fifths long.
   */
  const LL_REGIONS = {
    LL02: [
      { from: 0.904, to: 0.901, step: 0.001 },
      { from: 0.90, to: 0.80, step: 0.001, medium: 0.005, long: 0.01 },
      { from: 0.80, to: 0.37, step: 0.002, medium: 0.01, long: 0.05 },
    ],
    /**
     * LL03, dictated from the instrument. The row opens on a MEDIUM tick
     * carrying the printed `1/e`, then three short, one medium, four short, and
     * the printed `.35` on a long tick:
     *
     *   .35 -.30   two-thousandths, hundredths medium, the numbers long
     *   .10 -.02   thousandths, fives medium, tens long
     *   .02 -.01   half-thousandths, thousandths medium, five-thousandths long
     *   .01 -.005  two ten-thousandths, thousandths medium
     *   .005 -.002 the same, so .002 sits on a medium tick
     *   .002 -.001  ten-thousandths, half-thousandths medium
     *   .001 -.0005 ten-thousandths, .0005 long
     *   .0005 -.0002 twenty-millionths, ten-thousandths medium, .0002 long
     *   .0002 -.0001 hundred-thousandths, .00005 medium, .0001 long
     *   .0001 -foot hundred-thousandths, .00005 medium, the foot long
     *
     * The stretches that begin one mark in rather than on a printed number --
     * the opening, and the run up to the row's foot -- start where the
     * instrument's first tick after that number is, which is what keeps the
     * medium ticks on the values the instrument puts them on.
     */
    LL03: [
      { from: 0.366, to: 0.352, step: 0.002, medium: 0.01 },
      { from: 0.35, to: 0.10, step: 0.002, medium: 0.01, long: 0.05 },
      { from: 0.10, to: 0.02, step: 0.001, medium: 0.005, long: 0.01 },
      { from: 0.02, to: 0.01, step: 0.0005, medium: 0.001, long: 0.005 },
      { from: 0.01, to: 0.005, step: 0.0002, medium: 0.001 },
      { from: 0.005, to: 0.002, step: 0.0002, medium: 0.001 },
      { from: 0.002, to: 0.001, step: 0.0001, medium: 0.0005 },
      { from: 0.001, to: 0.0005, step: 0.0001, long: 0.0005 },
      { from: 0.00048, to: 0.00022, step: 0.00002, medium: 0.0001 },
      { from: 0.00022, to: 0.00020, step: 0.00002, long: 0.0002 },
      { from: 0.0002, to: 0.0001, step: 0.00001, medium: 0.00005, long: 0.0001 },
      { from: 0.00009, to: 0.00005, step: 0.00001, medium: 0.00005 },
    ],
    LL01: [
      { from: 0.9898, to: 0.9800, step: 0.0002, medium: 0.001, long: 0.005 },
      { from: 0.9800, to: 0.9500, step: 0.0005, medium: 0.001, long: 0.005 },
      { from: 0.9500, to: 0.9050, step: 0.001, medium: 0.005, long: 0.01 },
    ],
    LL1: [
      { from: 1.0102, to: 1.0200, step: 0.0002, medium: 0.001, long: 0.005 },
      { from: 1.0200, to: 1.0500, step: 0.0005, medium: 0.001, long: 0.005 },
      { from: 1.0500, to: 1.1050, step: 0.001, medium: 0.005, long: 0.01 },
    ],
    LL2: [
      { from: 1.106, to: 1.110, step: 0.001, long: 0.01 },
      { from: 1.110, to: 1.200, step: 0.001, medium: 0.005, long: 0.01 },
      { from: 1.200, to: 1.400, step: 0.002, medium: 0.01, long: 0.05 },
      { from: 1.400, to: 1.800, step: 0.005, medium: 0.01, long: 0.05 },
      { from: 1.800, to: 2.000, step: 0.01, medium: 0.05, long: 0.1 },
      { from: 2.000, to: 2.500, step: 0.02, medium: 0.1, long: 0.5 },
      { from: 2.500, to: 2.700, step: 0.02, medium: 0.1 },
    ],
    LL3: [
      { from: 2.72, to: 3.00, step: 0.02, medium: 0.1, long: 1 },
      { from: 3.00, to: 4.00, step: 0.02, medium: 0.1, long: 0.5 },
      { from: 4.00, to: 6.00, step: 0.05, medium: 0.1, long: 0.5 },
      { from: 6.00, to: 10.0, step: 0.1, medium: 0.5, long: 1 },
      { from: 10.0, to: 15.0, step: 0.2, medium: 1, long: 5 },
      { from: 15.0, to: 30.0, step: 0.5, medium: 1, long: 5 },
      { from: 30.0, to: 50.0, step: 1, medium: 5, long: 10 },
      { from: 50.0, to: 100, step: 5, medium: 10, long: 50 },
      { from: 100, to: 200, step: 10, medium: 50, long: 100 },
      { from: 200, to: 500, step: 20, medium: 100, long: 500 },
      { from: 500, to: 1000, step: 50, medium: 100, long: 500 },
      { from: 1000, to: 2000, step: 100, medium: 500, long: 1000 },
      { from: 2000, to: 5000, step: 500, medium: 1000, long: 5000 },
      { from: 5000, to: 10000, step: 1000, long: 5000 },
      { from: 10000, to: 20000, step: 2000, long: 10000 },
    ],
  };

  /*
   * The marks a log-log row prints at its own ends, which are exact natural
   * logarithms rather than round numbers: `e` at the foot of LL3, `1/e` at the
   * foot of LL02. They are named rather than computed because the instrument
   * names them: a reader looking for e finds a printed `e`, not the digits of
   * 2.718.
   *
   * The first of each row's two entries is its LEFT-hand end, because that is
   * the order the marks table above reads in and the order the eye reads the
   * instrument in. On the rows below one the left-hand end is the LARGER value:
   * those rows run downhill. LL02's left-hand end is not named here because the
   * instrument does not name it either: the row opens on a bare long tick at
   * e^-0.1 and the first number it prints is `.90`, one step in.
   */
  const LL_ENDS = {
    LL01: [[Math.exp(-0.01), '.99', 0]],
    LL02: [[Math.exp(-1), '1/e']],
    // The row opens on a MEDIUM tick carrying the printed name, not a long one.
    // Its foot carries no name at all: the last number the instrument prints on
    // this row is `.0001`, and the long tick past it is bare.
    LL03: [[Math.exp(-1), '1/e', 1]],
    LL1: [[Math.exp(0.01), '1.01', 0]],
    LL2: [[Math.E, 'e', 0]],
    LL3: [[Math.E, 'e', 0]],
  };

  /**
   * CF and DF: the folded pair, read off the instrument and written down once,
   * because they are mirror images of each other.
   *
   * DF is a stock row with its numbers at the top of the row and its ticks
   * hanging from them down to the seam. CF is the mirror: its ticks begin at the
   * top of the slide, which is the seam, and run downwards, with the numbers
   * BELOW them. The two therefore point away from each other, which is what the
   * eye reads as one scale folded at pi.
   *
   * The marks, from pi up to ten pi, dictated off the instrument:
   *
   *   pi - 4    two-hundredths, tenths medium, halves long. Its first two marks
   *             after pi are short, the third -- 3.20 -- medium, and the halves
   *             long: the tick at 3.5 is long and carries no number.
   *   4 - 10    twentieths, tenths medium, halves long, so small and medium
   *             alternate with a long at every half.
   *   10 - 20   tenths, halves medium, integers long, and the numbers here are
   *             printed SMALLER than the rest of the row: this is where the
   *             instrument writes 1 2 3 4 5 6 7 8 9 for eleven through nineteen.
   *   20 - 30   fifths of ten, the integers medium, and the halves long -- with
   *             25 large, which is the exception the reader is told about.
   *   30 - 31.2 fifths of ten again, integers medium, closing on ten pi.
   */
  const FOLD_REGIONS = [
    { from: 3.16, to: 4.00, step: 0.02, medium: 0.1, long: 0.5 },
    { from: 4.00, to: 10.00, step: 0.05, medium: 0.1, long: 0.5 },
    { from: 10.00, to: 20.00, step: 0.1, medium: 0.5, long: 1, small: true },
    { from: 20.00, to: 30.00, step: 0.2, medium: 1, longAt: [25, 30] },
    { from: 30.00, to: 31.20, step: 0.2, medium: 1 },
  ];

  /*
   * What CF and DF print. The numbers are the instrument's own reading of a
   * folded scale: 4 5 6 7 8 9 across the first half, then 1 for ten, then the
   * small 1 to 9 for eleven through nineteen, then 2 and 3 for twenty and
   * thirty. The renderer takes the digits from the scale's mantissa rather than
   * from the value, which is where that 1-for-ten comes from, and pi at each end
   * comes from FOLD_ENDS.
   */
  const FOLD_MARKS = [{ run: [4, 10, 1] }, { run: [11, 19, 1] }, 20, 30];

  const FOLD_ENDS = [[Math.PI, 'π', 0], [Math.PI * 10, 'π', 0]];

  /* C and D: one decade of log10(v), tenths of the opening interval printed
     smaller in the instrument's convention, ending on `1` at the far index. */
  const C_REGIONS = [
    { from: 1, to: 2, step: 0.01, medium: 0.05, long: 0.1, small: true },
    { from: 2, to: 4, step: 0.02, medium: 0.1, long: 0.5 },
    { from: 4, to: 10, step: 0.05, medium: 0.1, long: 0.5 },
  ];
  const C_MARKS = [{ run: [1.1, 1.9, 0.1] }, { run: [2, 9, 1] }];
  const C_ENDS = [[1, '1', 0], [10, '1', 0]];

  /* CI and DI: descending reciprocal, `1` at both ends. */
  const CI_REGIONS = [
    { from: 10, to: 4, step: 0.05, medium: 0.1, long: 0.5 },
    { from: 4, to: 2, step: 0.02, medium: 0.1, long: 0.5 },
    { from: 2, to: 1, step: 0.01, medium: 0.05, long: 0.1, small: true },
  ];
  const CI_MARKS = [{ run: [9, 2, 1] }, { run: [1.9, 1.1, 0.1] }];
  const CI_ENDS = [[10, '1', 0], [1, '1', 0]];

  /* CIF: folded reciprocal, bare tick at 10/π, closing on `3.1` at 1/π. */
  const CIF_REGIONS = [
    { from: 3.18, to: 3.00, step: 0.02, medium: 0.1, long: 1 },
    { from: 3.00, to: 2.00, step: 0.02, medium: 0.1, long: 0.5 },
    { from: 2.00, to: 1.00, step: 0.01, medium: 0.05, long: 0.1, small: true },
    { from: 1.00, to: 0.40, step: 0.005, medium: 0.01, long: 0.05 },
    { from: 0.40, to: 0.32, step: 0.002, medium: 0.01, long: 0.05 },
  ];
  const CIF_MARKS = [3, 2, { run: [1.9, 1.1, 0.1] }, 1, { run: [0.9, 0.4, 0.1] }];
  const CIF_ENDS = [[1 / Math.PI, '3.1', 0]];

  /* L: linear 0 to 1 in 0.002 steps, .0 .1 ... .9 1. */
  const L_REGIONS = [{ from: 0, to: 1, step: 0.002, medium: 0.01, long: 0.05 }];
  const L_MARKS = [{ run: [0.1, 0.9, 0.1] }];
  const L_ENDS = [[0, '.0', 0], [1, '1', 0]];

  /* A and B: two decades of log10(v), with an interior π gauge mark. */
  const A_REGIONS = [1, 10].flatMap((d) => [
    { from: 1 * d, to: 2 * d, step: 0.02 * d, medium: 0.1 * d, long: 0.5 * d },
    { from: 2 * d, to: 5 * d, step: 0.05 * d, medium: 0.1 * d, long: 0.5 * d },
    { from: 5 * d, to: 10 * d, step: 0.1 * d, medium: 0.5 * d, long: 1 * d },
  ]);
  const A_MARKS = [{ run: [1, 9, 1] }, { run: [10, 90, 10] }, 100];
  const A_ENDS = [[Math.PI, 'π', 0]];

  /* K: three decades of log10(v). */
  const K_REGIONS = [1, 10, 100].flatMap((d) => [
    { from: 1 * d, to: 3 * d, step: 0.05 * d, medium: 0.1 * d, long: 0.5 * d },
    { from: 3 * d, to: 6 * d, step: 0.1 * d, medium: 0.5 * d, long: 1 * d },
    { from: 6 * d, to: 10 * d, step: 0.2 * d, long: 1 * d },
  ]);
  const K_MARKS = [{ run: [1, 9, 1] }, { run: [10, 90, 10] }, { run: [100, 900, 100] }, 1000];

  /* SRT: small angles 0.01 to 0.1 radians (~0.573° to ~5.730°). */
  const SRT_REGIONS = [
    { from: 0.58, to: 0.60, step: 0.01, long: 0.1 },
    { from: 0.60, to: 1.00, step: 0.01, medium: 0.05, long: 0.1 },
    { from: 1.00, to: 2.00, step: 0.02, medium: 0.1, long: 0.5 },
    { from: 2.00, to: 5.00, step: 0.05, medium: 0.1, long: 0.5 },
    { from: 5.00, to: 5.70, step: 0.05, medium: 0.1, long: 0.5 },
  ];
  const SRT_MARKS = [0.6, 0.7, 0.8, 0.9, 1, 1.5, 2, 2.5, 3, 4, 5];

  /* T: tangent 5.71° to 45° with red/black complement pairs and black 45. */
  const T_REGIONS = [
    { from: 5.8, to: 6.0, step: 0.1, long: 1 },
    { from: 6, to: 20, step: 0.1, medium: 0.5, long: 1 },
    { from: 20, to: 45, step: 0.2, medium: 1, long: 5 },
  ];
  const T_PAIRS = [{ run: [6, 20, 1] }, { run: [25, 40, 5] }];
  const T_ENDS = [[45, '45', 0]];

  /* S: sine 5.74° to 90° with red/black complement pairs and black 90. */
  const S_REGIONS = [
    { from: 5.8, to: 6.0, step: 0.1, long: 1 },
    { from: 6, to: 20, step: 0.1, medium: 0.5, long: 1 },
    { from: 20, to: 30, step: 0.2, medium: 1, long: 5 },
    { from: 30, to: 60, step: 0.5, medium: 1, long: 5 },
    { from: 60, to: 80, step: 1, medium: 5, long: 10 },
    { from: 80, to: 90, step: 5, long: 10 },
  ];
  const S_PAIRS = [{ run: [6, 20, 1] }, 25, 30, 40, 50, 60, 70];
  const S_ENDS = [[90, '90', 0]];

  /**
   * Front face, top to bottom: ten rows.
   *
   * `scale` names the graduation in geometry.js that the row prints. It is on
   * the row rather than derived from the row's name in the renderer, because
   * two tables of names is how a row ends up reading one scale and printing
   * another's graduations.
   *
   * `red` marks the rows whose numbers the instrument prints in red. The row
   * NAMES in the left-hand column are black on every row of both faces, which
   * the photographs are clear about.
   *
   * `mirror` says the row's ticks run DOWN from the top of the row with its
   * numbers below them, which is CF's case and no other row's so far.
   *
   * `numbers` says where a printed number sits relative to its graduation:
   * `centred` over the tick, as every number on the folded pair is, or anchored
   * by its end so the tick runs between its last two characters, which is how C,
   * D and the log-log rows are printed.
   */
  const FRONT = [
    {
      name: 'LL02', label: 'LL02', scale: 'LL02', red: true,
      regions: LL_REGIONS.LL02, marks: LL_MARKS.LL02, ends: LL_ENDS.LL02,
      caption: [{ text: '-0.1 to -1.0' }],
    },
    {
      name: 'LL03', label: 'LL03', scale: 'LL03', red: true,
      regions: LL_REGIONS.LL03, marks: LL_MARKS.LL03, ends: LL_ENDS.LL03,
      caption: [{ text: '-1.0 to -10.0' }],
    },
    {
      name: 'DF', label: 'DF', scale: 'DF', numbers: 'centred',
      regions: FOLD_REGIONS, marks: FOLD_MARKS, ends: FOLD_ENDS,
    },
    {
      name: 'CF', label: 'CF', scale: 'CF', numbers: 'centred', mirror: true,
      regions: FOLD_REGIONS, marks: FOLD_MARKS, ends: FOLD_ENDS,
    },
    {
      name: 'CIF', label: 'CIF', scale: 'CIF', red: true, mirror: true,
      regions: CIF_REGIONS, marks: CIF_MARKS, ends: CIF_ENDS,
    },
    {
      name: 'CI', label: 'CI', scale: 'CI', red: true,
      regions: CI_REGIONS, marks: CI_MARKS, ends: CI_ENDS,
    },
    {
      name: 'C', label: 'C', scale: 'C',
      regions: C_REGIONS, marks: C_MARKS, ends: C_ENDS,
    },
    {
      name: 'D', label: 'D', scale: 'D', mirror: true,
      regions: C_REGIONS, marks: C_MARKS, ends: C_ENDS,
    },
    {
      name: 'LL3', label: 'LL3', scale: 'LL3', mirror: true,
      regions: LL_REGIONS.LL3, marks: LL_MARKS.LL3, ends: LL_ENDS.LL3,
      caption: [{ text: '1.0 to 10.0' }],
    },
    {
      name: 'LL2', label: 'LL2', scale: 'LL2', mirror: true,
      regions: LL_REGIONS.LL2, marks: LL_MARKS.LL2, ends: LL_ENDS.LL2,
      caption: [{ text: '0.1 to 1.0' }],
    },
  ];

  /**
   * Back face, top to bottom: eleven rows.
   *
   * The trig rows appear here and nowhere else, which is why the app switches
   * faces to do trigonometry at all.
   */
  const BACK = [
    {
      name: 'LL01', label: 'LL01', scale: 'LL01', red: true,
      regions: LL_REGIONS.LL01, marks: LL_MARKS.LL01, ends: LL_ENDS.LL01,
      caption: [{ text: '-0.01 to -0.1' }],
    },
    {
      name: 'L', label: 'L', scale: 'L', numbers: 'centred', minDigits: 1,
      regions: L_REGIONS, marks: L_MARKS, ends: L_ENDS,
    },
    {
      name: 'K', label: 'K', scale: 'K', numbers: 'centred',
      regions: K_REGIONS, marks: K_MARKS,
    },
    {
      name: 'A', label: 'A', scale: 'A', numbers: 'centred',
      regions: A_REGIONS, marks: A_MARKS, ends: A_ENDS,
    },
    {
      name: 'B', label: 'B', scale: 'B', numbers: 'centred', mirror: true,
      regions: A_REGIONS, marks: A_MARKS, ends: A_ENDS,
    },
    {
      name: 'T', label: 'T', scale: 'T', numbers: 'centred',
      regions: T_REGIONS, pairs: T_PAIRS, ends: T_ENDS,
      caption: [{ text: '10.0 to 1.0', red: true }, { text: '0.1 to 1.0' }],
    },
    {
      name: 'SRT', label: 'SRT', scale: 'SRT', numbers: 'centred', minDigits: 1,
      regions: SRT_REGIONS, marks: SRT_MARKS,
      caption: [{ text: '0.01 to 0.1' }],
    },
    {
      name: 'S', label: 'S', scale: 'S', numbers: 'centred',
      regions: S_REGIONS, pairs: S_PAIRS, ends: S_ENDS,
      caption: [{ text: '0.1 to 1.0' }],
    },
    {
      name: 'D', label: 'D', scale: 'D', mirror: true,
      regions: C_REGIONS, marks: C_MARKS, ends: C_ENDS,
    },
    {
      name: 'DI', label: 'DI', scale: 'DI', red: true, mirror: true,
      regions: CI_REGIONS, marks: CI_MARKS, ends: CI_ENDS,
    },
    {
      name: 'LL1', label: 'LL1', scale: 'LL1', mirror: true,
      regions: LL_REGIONS.LL1, marks: LL_MARKS.LL1, ends: LL_ENDS.LL1,
      caption: [{ text: '0.01 to 0.1' }],
    },
  ];

  /**
   * Which scales ride the slide.
   *
   * Every face is built in three bands: the fixed scales printed above the
   * slide, the slide's own scales across the middle, and the fixed scales below.
   * The slide carries the second reading of each pair, so C against D
   * multiplies, CI against D reciprocates, and the folded pair reads against
   * its unfolded partner.
   */
  const SLIDE_SCALES = {
    front: ['CF', 'CIF', 'CI', 'C'],
    back: ['B', 'T', 'SRT', 'S'],
  };

  /**
   * Which sliding row each face's dividing line falls below, from the
   * photographs. See `slideMidline` for why this is not simply the midpoint.
   */
  const SLIDE_MIDLINE = { front: 'CIF', back: 'B' };

  const FACES = { front: FRONT, back: BACK };

  /**
   * Row layout for a face, as y positions from the top of the stock.
   *
   * Rows tile the body exactly, at one height per face: the instrument's rows
   * are evenly pitched, and a face with eleven of them has shorter ones than a
   * face with ten. The slide's band is not taller than the stock rows -- the
   * photographs show a uniform pitch straight across it -- so the seam is the
   * only thing marking where the two pieces of material meet.
   */
  function layout(face) {
    const rows = FACES[face];
    if (!rows) throw new Error(`unknown face: ${face}`);
    const slideRows = SLIDE_SCALES[face];

    // The seams come out of the body's height rather than being added to it, so
    // that both faces are the same physical height and a face change does not
    // resize the rule.
    const rowHeight = (IVORY_H - SEAM * 2) / rows.length;

    let top = 0;
    return rows.map((spec, i) => {
      const onSlide = slideRows.includes(spec.name);
      // Spread the spec so every declared property survives into the layout: the
      // renderer reads scale, red and unverified, and a row that quietly lost
      // them would be drawn as something other than what the rule prints.
      const placed = Object.assign({}, spec, {
        y: top + rowHeight,
        height: rowHeight,
        index: i,
        slide: onSlide,
        band: onSlide ? 'slide' : 'stock',
      });
      // Where the row's printing actually falls. A row's `y` is its BASELINE --
      // the edge its graduations are measured from -- and which edge that is
      // depends on the row: an ordinary row's ticks grow UP from `y` with its
      // numbers above them, while a mirrored row's ticks grow DOWN from the top
      // of the row with its numbers below. CF is the only mirrored row, and it
      // is mirrored because DF sits directly above it on the other side of the
      // seam: the two point away from each other, which is what makes them read
      // as one folded scale.
      placed.ink = spec.mirror
        ? { top: placed.y - rowHeight, bottom: placed.y - rowHeight + rowHeight * TALLEST_GRADUATION }
        : { top: placed.y - rowHeight * TALLEST_GRADUATION, bottom: placed.y };
      top += rowHeight;
      // A seam is a gap between two pieces, not a band added on top of one. It
      // is reserved once at each edge of the slide and nowhere else, because
      // adding it before every sliding row would split the bar into four
      // pieces, which is not what the instrument is.
      const next = rows[i + 1];
      const nextIsSlide = next ? slideRows.includes(next.name) : false;
      if (onSlide !== nextIsSlide) top += SEAM;
      return placed;
    });
  }

  /**
   * The y range of the sliding band, so the renderer can draw the seam and the
   * slide as one physical piece rather than inferring it from row flags.
   *
   * The band spans the PRINTED EXTENT of the sliding rows, which is what `ink`
   * on each placed row records. Taking it from the baselines instead put the
   * first sliding row's numbers outside the plate, on the stock above it, and
   * the first stock row's under the plate, where they were painted over and
   * simply could not be seen. Neither throws: one reads as the slide boundary
   * being in the wrong place and the other as a missing scale.
   */
  function slideBand(face) {
    const rows = layout(face).filter((r) => r.slide);
    if (rows.length === 0) throw new Error(`no slide scales on ${face}`);
    const top = Math.min(...rows.map((r) => r.ink.top));
    const bottom = Math.max(...rows.map((r) => r.ink.bottom));
    return { top, bottom, height: bottom - top };
  }

  /**
   * The line printed across the sliding bar.
   *
   * On the instrument the slide is divided by a horizontal line: after CIF on the
   * front face and after B on the back. It is a division WITHIN one piece of
   * material, so it is not a seam -- a seam is a gap between two pieces and
   * reserves its own space, while this is a line printed on the bar and travels
   * with it.
   *
   * Stated as the row the line falls below rather than derived from the band's
   * geometry, because the two faces divide at different points: the front splits
   * its four sliding rows two and two and so happens to land on the midpoint,
   * while the back splits one from three and does not. Taking the midpoint for
   * both puts the back's line a row too low, between T and SRT.
   *
   * Placed in the gap between the two rows' printing rather than on the
   * boundary between their baselines. A row's graduations are drawn upward from
   * its baseline, so the boundary is where the lower row's ticks start -- a line
   * there runs straight into them. The gap is the only place on the bar where a
   * line prints cleanly, and it is where the photographs show it.
   *
   * Resolved through the layout rather than as a constant, so it stays correct
   * if a row height ever changes.
   */
  function slideMidline(face) {
    const rows = layout(face);
    const above = rows.find((r) => r.name === SLIDE_MIDLINE[face]);
    if (!above) throw new Error(`no midline row on ${face}`);
    if (!above.slide) throw new Error(`midline row ${above.name} is not on the slide`);
    const below = rows[above.index + 1];
    if (!below || !below.slide) throw new Error(`no slide row below ${above.name}`);
    // The gap between the upper row's printing and the lower row's, whatever
    // edges those two happen to print from: an ordinary row ends at its
    // baseline, a mirrored one begins at the top of its row.
    return (above.ink.bottom + below.ink.top) / 2;
  }

  /** Height of a face's rule body, needed by the camera and the minimap. */
  function height() {
    return IVORY_H;
  }

  /**
   * The graduated length of the rule: one decade of C and D.
   *
   * This is a property of the instrument, not of the current face, and is what
   * the camera clamps against so a window can never show graduations past the
   * end of the stock. It is kept separate from the drawn width, which also
   * includes the legend column, the end column and the caps.
   */
  function width() { return AXIS_W; }

  /** Which face a scale lives on, so the app can switch to show it. */
  function faceFor(name) {
    const both = facesFor(name);
    return both.length ? both[0] : null;
  }

  /**
   * Every face a scale is printed on.
   *
   * D is printed on both, so a single face is not the whole answer for it.
   * `faceFor` returns the first and is right for "which face should I show",
   * but not for "can this face show D" -- which is false on the back if D is
   * only ever reported as front, and that is how a reciprocal read got refused
   * on a face that prints it.
   */
  function facesFor(name) {
    const out = [];
    if (FRONT.some((r) => r.name === name)) out.push('front');
    if (BACK.some((r) => r.name === name)) out.push('back');
    return out;
  }

  /**
   * Can this face show an operation?
   *
   * Every scale it reads has to be printed here. True when the list is empty,
   * because an operation that reads nothing off the rule can be narrated on
   * either face -- there is no scale to be missing.
   */
  function faceCanShow(scales, face) {
    return scales.every((name) => facesFor(name).includes(face));
  }

  /**
   * Which face to draw.
   *
   * An explicit choice always wins. That is the whole point of the Front and
   * Back buttons: being able to look at the other side of the instrument. It
   * used not to, because the face was recomputed from the expression on every
   * redraw, so choosing the back for `2.5 * 3.7` put it straight back to the
   * front -- C is printed on the front only, so the automatic switch always had
   * an opinion. The button appeared inert, and appeared to work only for
   * `sin`, where the two answers happened to agree.
   *
   * With no choice, the face follows the scales the plan reads, so the rule
   * turns over rather than the animation pretending a scale exists where it
   * does not. A scale printed on both faces -- D is -- is satisfied by either,
   * so reading only D leaves the rule where it is.
   *
   * `chosen` is meant to be cleared when the expression changes, so that a face
   * picked to have a look round does not then silently govern the next
   * calculation.
   */
  function resolveFace(scales, { chosen = null, current = 'front' } = {}) {
    if (chosen) return chosen;
    if (faceCanShow(scales, current)) return current;
    for (const candidate of ['front', 'back']) {
      if (faceCanShow(scales, candidate)) return candidate;
    }
    // Nothing can show every scale. Fall back to the first scale that exists
    // anywhere, so trigonometry still turns the rule over rather than narrating
    // an S scale that is not on the face being shown. Which of the two is the
    // better face to show is recorded as an open question in plans/ISSUES.md.
    const first = scales.find((name) => facesFor(name).length);
    return first ? facesFor(first)[0] : current;
  }

  return {
    FRONT, BACK, FACES, SLIDE_SCALES, SLIDE_MIDLINE,
    LL_MARKS, LL_ENDS, LL_REGIONS,
    ROW_H, IVORY_H, AXIS_W, LEGEND_COL, LEGEND_GAP, END_COL, CAP_L, CAP_R, SEAM,
    layout, slideBand, slideMidline, height, width,
    faceFor, facesFor, faceCanShow, resolveFace,
    GRADES, TALLEST_GRADUATION,
  };
});
