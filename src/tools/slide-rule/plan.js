/**
 * Choreography compiler: expression text in, an animated procedure out.
 *
 * This is where an expression becomes a sequence of moves the animation can
 * play -- slide here, cursor there, and a sentence saying why. The seam is a
 * single function returning plain data, so the renderer never has to know what
 * multiplication is, only how to draw a step.
 *
 * Two rules govern everything here.
 *
 * First, honesty over coverage. A slide rule cannot add or subtract, and this
 * module says so rather than quietly computing 2+3 in JavaScript and animating
 * something that looks plausible.
 *
 * Second, the rule's limits are content, not bugs. The stock carries a single
 * decade (1 to 10), so operands outside that range are normalised by shifting
 * decades and narrated plainly, because that shift is the actual technique a
 * person uses at the bench.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./parser.js'), require('./geometry.js'));
  } else {
    root.SlideRulePlan = factory(root.SlideRuleParser, root.SlideRuleGeometry);
  }
})(typeof self !== 'undefined' ? self : globalThis, function (parser, geometryLib) {
  'use strict';

  const { parse, evaluate, ParseError } = parser;
  const { geometry } = geometryLib;

  const DEG = 180 / Math.PI;

  /**
   * Build an empty, explicitly-unsupported plan. Every early return produces
   * one of these so callers never have to check for a partially built object.
   */
  function unsupported(notes, extra) {
    return Object.assign({
      supported: false,
      steps: [],
      log: [],
      notes,
      limits: [],
      result: null,
      reading: null,
      error: null,
      operation: null,
      scales: [],
      readScale: null,
      stages: [],
    }, extra || {});
  }

  function supported(extra) {
    return Object.assign({
      supported: true,
      steps: [],
      log: [],
      notes: [],
      limits: [],
      result: null,
      reading: null,
      error: null,
      operation: null,
      scales: [],
      readScale: null,
      stages: [],
    }, extra || {});
  }

  function containsUnsupportedOp(node) {
    if (!node) return null;
    if (node.kind === 'binary') {
      if (node.operator === '+' || node.operator === '-') return node.operator;
      return containsUnsupportedOp(node.left) || containsUnsupportedOp(node.right);
    }
    if (node.kind === 'unary' || node.kind === 'call') {
      return containsUnsupportedOp(node.argument);
    }
    return null;
  }

  function isCompound(node) {
    if (!node) return false;
    if (node.kind === 'unary') return isCompound(node.argument);
    return node.kind === 'binary' || node.kind === 'call';
  }

  function isPiNode(node) {
    if (!node || node.kind !== 'number') return false;
    const t = String(node.text || '').toLowerCase();
    return t === 'pi' || t === 'π';
  }

  function isOneNode(node) {
    return !!(node && node.kind === 'number' && Math.abs(node.value - 1) < 1e-12);
  }

  function isSquareNode(node) {
    return !!(node && node.kind === 'binary' && node.operator === '^'
      && node.right && node.right.kind === 'number'
      && Math.abs(node.right.value - 2) < 1e-12);
  }

  function onFoldedDecade(value) {
    const abs = Math.abs(value);
    if (!Number.isFinite(abs) || abs <= 0) return { value: abs, shift: 0 };
    const shift = Math.floor(Math.log10(abs / Math.PI) + 1e-12);
    return { value: abs / Math.pow(10, shift), shift };
  }

  function onFoldedRecipDecade(value) {
    const abs = Math.abs(value);
    if (!Number.isFinite(abs) || abs <= 0) return { value: abs, shift: 0 };
    const shift = Math.floor(Math.log10(abs * Math.PI) + 1e-12);
    return { value: abs / Math.pow(10, shift), shift };
  }

  function onTwoDecade(value) {
    const abs = Math.abs(value);
    if (!Number.isFinite(abs) || abs <= 0) return { value: abs, shift: 0 };
    const shift = 2 * Math.floor(Math.log10(abs) / 2 + 1e-12);
    return { value: abs / Math.pow(10, shift), shift };
  }

  function collectMulDiv(node, nums, dens, inverted) {
    if (node.kind === 'binary' && (node.operator === '*' || node.operator === '/')) {
      collectMulDiv(node.left, nums, dens, inverted);
      collectMulDiv(node.right, nums, dens, node.operator === '/' ? !inverted : inverted);
      return;
    }
    const target = inverted ? dens : nums;
    target.push({ node, value: evaluate(node) });
  }

  const FRONT_LL = { LL02: true, LL03: true, LL2: true, LL3: true };

  function llScaleFor(v) {
    if (!Number.isFinite(v) || v <= 0 || Math.abs(v - 1) < 1e-12) return null;
    if (v >= Math.E - 1e-12 && v <= Math.exp(10) + 1e-6) return 'LL3';
    if (v >= Math.exp(0.1) - 1e-12 && v < Math.E) return 'LL2';
    if (v >= Math.exp(0.01) - 1e-12 && v < Math.exp(0.1)) return 'LL1';
    if (v <= Math.exp(-0.01) + 1e-12 && v > Math.exp(-0.1)) return 'LL01';
    if (v <= Math.exp(-0.1) + 1e-12 && v > Math.exp(-1)) return 'LL02';
    if (v <= Math.exp(-1) + 1e-12 && v >= Math.exp(-10) - 1e-12) return 'LL03';
    return null;
  }

  function llDecadeFactor(scale) {
    switch (scale) {
      case 'LL3': case 'LL03': return 1;
      case 'LL2': case 'LL02': return 0.1;
      case 'LL1': case 'LL01': return 0.01;
      default: return 1;
    }
  }

  function introStage(scales) {
    return {
      kind: 'intro',
      scales,
      say: `This type of operation requires the ${scales.join(' and ')} scales.`,
    };
  }

  /** Trim a float for display without lying about precision in the plan data. */
  function fmt(n) {
    if (!Number.isFinite(n)) return String(n);
    if (Number.isInteger(n)) return String(n);
    const abs = Math.abs(n);
    if (abs >= 1e5 || abs < 1e-4) return n.toExponential(4);
    return String(Number(n.toPrecision(8)));
  }

  /**
   * Bring a value onto the rule's single decade, returning what was left out.
   *
   * The stock carries one decade of graduations, so an operand has to be brought
   * into [1, 10) before it can be set on it. The decades that came off are
   * carried in the reader's head and put back on the answer, which is the whole
   * of what "placing the decimal point" means on an instrument like this. Doing
   * it in one place is why multiplication and division no longer refuse every
   * operand above ten, which they did while the model gave the stock four
   * decades to work with.
   */
  function onDecade(value) {
    const abs = Math.abs(value);
    if (!Number.isFinite(abs) || abs <= 0) return { value: abs, shift: 0 };
    const shift = Math.floor(Math.log10(abs) + 1e-12);
    return { value: abs / Math.pow(10, shift), shift };
  }

  /** True when a position lies within the span of the rule. */
  function onRule(g, x) {
    return Number.isFinite(x) && x >= 0 && x <= g.axisPx;
  }

  /**
   * The rule's span as prose.
   *
   * It is ONE decade -- the graduated length of the stock -- and saying "the 1
   * decades this rule spans" is the kind of sentence that makes a reader
   * distrust the rest of the page. Kept in one place so the narrations that
   * mention the span cannot drift apart.
   */
  function spanText(g) {
    return g.decades === 1
      ? 'the single decade this rule spans'
      : `the ${g.decades} decades this rule spans`;
  }

  /**
   * The narration for operands that had to be brought down onto the rule.
   *
   * Said once, plainly, because it is the step a learner misses: the rule does
   * not carry 144, it carries 1.44, and the hundreds are arithmetic the reader
   * does in their head.
   */
  function decadeNote(moved) {
    const shifted = moved.filter((m) => m.from !== m.to);
    if (shifted.length === 0) return [];
    const list = shifted.map((m) => `${fmt(m.from)} as ${fmt(m.to)}`).join(' and ');
    const hasBelow = shifted.some((m) => m.from < 1);
    const hasAbove = shifted.some((m) => m.from >= 10);
    const dir = hasBelow && hasAbove
      ? 'outside [1, 10) does not fit the stock\'s one decade, so it is shifted'
      : hasBelow
        ? 'below one does not fit the stock\'s one decade, so it is brought up'
        : 'above ten does not fit the stock\'s one decade, so it is brought down';
    return [
      `${list}. An operand ${dir} to its own mantissa and the decades are put `
      + 'back on the answer. That is what a person does with the decimal point.',
    ];
  }

  /**
   * Multiply and divide, via C against D. This is the operation a slide rule
   * was built for and the only one that genuinely moves the slide.
   *
   * Both operations come down to the same two settings, which is why they are
   * written together here and why the instrument shows them on adjacent rows:
   *
   *   - the LEFT index of C against a value on D multiplies by what C's marks
   *     read, and the RIGHT index does the same ten times smaller. A reader
   *     picks whichever keeps the answer on the stock, and carries the ten.
   *   - for division the cursor goes on the dividend, the divisor is brought
   *     under it, and the answer is read at C's index -- again whichever index
   *     is on the stock, and again carrying the ten.
   *
   * Everything is stated in mantissas: the operands are brought to [1, 10) and
   * the decades are arithmetic the reader does with the decimal point.
   */
  function planMultiply(g, a, b) {
    if (a === 0 || b === 0) {
      return unsupported([
        'Zero has no graduation on a logarithmic scale (log 0 is undefined). '
        + 'Any product with zero is 0.',
      ], { operation: 'multiply', result: 0 });
    }
    // The larger operand stays on D, where the answer is read; the smaller rides
    // the slide. Either order gives the same product.
    let x = a;
    let y = b;
    if (Math.abs(x) < Math.abs(y)) { x = b; y = a; }

    const nx = onDecade(x);
    const ny = onDecade(y);
    const sign = (x < 0) !== (y < 0) ? -1 : 1;
    const posX = g.posOf('D', nx.value);
    const posY = g.posOf('C', ny.value);

    // Past ten the product runs off the end of the stock, and a reader moves to
    // C's right index instead: the same setting, the answer one place smaller.
    const straight = posX + posY;
    const wrapped = posX - g.axisPx + posY;
    const useWrapped = !onRule(g, straight) && onRule(g, wrapped);
    const from = useWrapped ? posX - g.axisPx : posX;
    const cursorTo = useWrapped ? wrapped : straight;
    const decades = nx.shift + ny.shift + (useWrapped ? 1 : 0);
    const shown = g.read('D', cursorTo);
    const reading = sign * shown * Math.pow(10, decades);

    const index = useWrapped ? 'right-hand index (the 10) of C' : 'index of C';
    const steps = [
      {
        target: 'slide',
        to: from,
        say: `Slide the rule until the ${index} sits against ${fmt(nx.value)} on D.`,
      },
      {
        target: 'cursor',
        to: posX,
        say: `The cursor marks ${fmt(nx.value)} on D, the value just set.`,
      },
      {
        target: 'cursor',
        to: cursorTo,
        say: `${fmt(ny.value)} on the slide now crosses D at ${fmt(shown)}`
          + `${useWrapped ? ', read against the right-hand index' : ''}`
          + `${decades ? `, and carrying the decades off the operands gives ${fmt(reading)}` : ''}.`,
      },
    ];

    const notes = decadeNote([
      { from: Math.abs(x), to: nx.value },
      { from: Math.abs(y), to: ny.value },
    ]);
    if (useWrapped) {
      notes.push(
        `${fmt(nx.value)} times ${fmt(ny.value)} passes ten, so the answer is read `
        + 'against the right-hand index of C rather than the left. That is the '
        + 'same setting read one place smaller, and it is why the rule has an '
        + 'index at each end.',
      );
    }

    const stages = [
      introStage(['C', 'D']),
      {
        kind: 'slide-to',
        slideScale: 'C',
        indexValue: useWrapped ? 10 : 1,
        targetScale: 'D',
        targetValue: nx.value,
        fromRight: useWrapped,
        say: useWrapped
          ? `Move the right-hand index of C to ${fmt(nx.value)} on the D scale.`
          : `Move the C scale to ${fmt(nx.value)} on the D scale.`,
      },
      {
        kind: 'cursor-to',
        scale: 'C',
        value: ny.value,
        fromRight: useWrapped,
        say: `Move the cursor to ${fmt(ny.value)} on the C scale.`,
      },
      {
        kind: 'read',
        fromScale: 'C',
        scale: 'D',
        value: shown,
        reading,
        say: 'Read the answer on the D scale.',
      },
    ];

    return supported({
      operation: 'multiply',
      scales: ['C', 'D'],
      readScale: 'D',
      steps,
      stages,
      log: stages.map((s) => s.say),
      notes,
      result: x * y,
      reading,
      // A real rule multiplies any pair of mantissas, so there is nothing here
      // that the instrument cannot do. The limit list stays empty on purpose.
      limits: [],
    });
  }

  /** Direct pi multiplication via D and folded DF with the slide at home. */
  function planPiMultiply(g, factor) {
    if (factor === 0) {
      return unsupported([
        'Zero has no graduation on a logarithmic scale (log 0 is undefined). '
        + 'Any product with zero is 0.',
      ], { operation: 'multiply', result: 0 });
    }
    const sign = factor < 0 ? -1 : 1;
    const nf = onDecade(factor);
    const pos = g.posOf('D', nf.value);
    const shown = g.read('DF', pos);
    const reading = sign * shown * Math.pow(10, nf.shift);
    const stages = [
      introStage(['D', 'DF']),
      {
        kind: 'cursor-to',
        scale: 'D',
        value: nf.value,
        fromRight: false,
        say: `Move the cursor to ${fmt(nf.value)} on the D scale.`,
      },
      {
        kind: 'read',
        fromScale: 'D',
        scale: 'DF',
        value: shown,
        reading,
        say: 'Read the answer on the DF scale.',
      },
    ];
    const notes = decadeNote([{ from: Math.abs(factor), to: nf.value }]);
    notes.push('DF is folded at π, so multiplying by π is a direct hairline read from D to DF with the slide at home.');
    return supported({
      operation: 'multiply',
      scales: ['D', 'DF'],
      readScale: 'DF',
      steps: [{ target: 'cursor', to: pos, say: `Read ${fmt(shown)} on DF directly above ${fmt(nf.value)} on D.` }],
      stages,
      log: stages.map((s) => s.say),
      notes,
      result: factor * Math.PI,
      reading,
      limits: [],
    });
  }

  /** Direct pi division via folded DF and D with the slide at home. */
  function planPiDivide(g, dividend) {
    if (dividend === 0) {
      return unsupported([
        'Zero has no graduation on a logarithmic scale (log 0 is undefined). '
        + 'Zero divided by any nonzero number is 0.',
      ], { operation: 'divide', result: 0 });
    }
    const sign = dividend < 0 ? -1 : 1;
    const nf = onFoldedDecade(dividend);
    const pos = g.posOf('DF', nf.value);
    const shown = g.read('D', pos);
    const reading = sign * shown * Math.pow(10, nf.shift);
    const stages = [
      introStage(['DF', 'D']),
      {
        kind: 'cursor-to',
        scale: 'DF',
        value: nf.value,
        fromRight: false,
        say: `Move the cursor to ${fmt(nf.value)} on the DF scale.`,
      },
      {
        kind: 'read',
        fromScale: 'DF',
        scale: 'D',
        value: shown,
        reading,
        say: 'Read the answer on the D scale.',
      },
    ];
    const notes = decadeNote([{ from: Math.abs(dividend), to: nf.value }]);
    notes.push('DF is folded at π, so dividing by π reads directly from DF down to D with the slide at home.');
    return supported({
      operation: 'divide',
      scales: ['DF', 'D'],
      readScale: 'D',
      steps: [{ target: 'cursor', to: pos, say: `Read ${fmt(shown)} on D directly under ${fmt(nf.value)} on DF.` }],
      stages,
      log: stages.map((s) => s.say),
      notes,
      result: dividend / Math.PI,
      reading,
      limits: [],
    });
  }

  /** Direct reciprocal 1 / x via D and CI with the slide at home. */
  function planReciprocal(g, denom) {
    if (denom === 0) {
      return unsupported(['Division by zero is undefined.'], { operation: 'divide' });
    }
    const sign = denom < 0 ? -1 : 1;
    const nd = onDecade(denom);
    const pos = g.posOf('D', nd.value);
    const shown = g.read('CI', pos);
    const decades = -nd.shift - 1;
    const reading = sign * shown * Math.pow(10, decades);
    const stages = [
      introStage(['D', 'CI']),
      {
        kind: 'cursor-to',
        scale: 'D',
        value: nd.value,
        fromRight: false,
        say: `Move the cursor to ${fmt(nd.value)} on the D scale.`,
      },
      {
        kind: 'read',
        fromScale: 'D',
        scale: 'CI',
        value: shown,
        reading,
        say: 'Read the reciprocal on the CI scale.',
      },
    ];
    const notes = decadeNote([{ from: Math.abs(denom), to: nd.value }]);
    notes.push('With the slide at home, CI runs backwards against D to give reciprocals directly.');
    return supported({
      operation: 'divide',
      scales: ['D', 'CI'],
      readScale: 'CI',
      steps: [{
        target: 'cursor',
        to: pos,
        say: `Read ${fmt(shown)} on CI directly above ${fmt(nd.value)} on D`
          + `${decades ? `, giving ${fmt(reading)}` : ''}.`,
      }],
      stages,
      log: stages.map((s) => s.say),
      notes,
      result: 1 / denom,
      reading,
      limits: [],
    });
  }

  /** Direct folded reciprocal 1 / (pi * x) via D and CIF with the slide at home. */
  function planFoldedReciprocal(g, denom) {
    if (denom === 0) {
      return unsupported(['Division by zero is undefined.'], { operation: 'divide' });
    }
    const sign = denom < 0 ? -1 : 1;
    const nd = onDecade(denom);
    const pos = g.posOf('D', nd.value);
    const shown = g.read('CIF', pos);
    const decades = -nd.shift - 1;
    const reading = sign * shown * Math.pow(10, decades);
    const stages = [
      introStage(['D', 'CIF']),
      {
        kind: 'cursor-to',
        scale: 'D',
        value: nd.value,
        fromRight: false,
        say: `Move the cursor to ${fmt(nd.value)} on the D scale.`,
      },
      {
        kind: 'read',
        fromScale: 'D',
        scale: 'CIF',
        value: shown,
        reading,
        say: 'Read the folded reciprocal on the CIF scale.',
      },
    ];
    const notes = decadeNote([{ from: Math.abs(denom), to: nd.value }]);
    notes.push('CIF is the reciprocal scale folded at π, reading 1 / (π × x) directly above x on D.');
    return supported({
      operation: 'divide',
      scales: ['D', 'CIF'],
      readScale: 'CIF',
      steps: [{
        target: 'cursor',
        to: pos,
        say: `Read ${fmt(shown)} on CIF directly above ${fmt(nd.value)} on D`
          + `${decades ? `, giving ${fmt(reading)}` : ''}.`,
      }],
      stages,
      log: stages.map((s) => s.say),
      notes,
      result: 1 / (Math.PI * denom),
      reading,
      limits: [],
    });
  }

  /** Back-face multiplication a * b^2 via D, B, and A. */
  function planTimesSquare(g, a, b) {
    if (a === 0 || b === 0) {
      return unsupported([
        'Zero has no graduation on a logarithmic scale (log 0 is undefined). '
        + 'Any product with zero is 0.',
      ], { operation: 'multiply', result: 0 });
    }
    const sign = a < 0 ? -1 : 1;
    const nb = onDecade(b);
    const na = onTwoDecade(a);
    const posB = g.posOf('D', nb.value);
    const posA = g.posOf('B', na.value);
    const straight = posB + posA;
    const wrapped = posB - g.axisPx + posA;
    const useWrapped = !onRule(g, straight) && onRule(g, wrapped);
    const slideTo = useWrapped ? posB - g.axisPx : posB;
    const cursorTo = useWrapped ? wrapped : straight;
    const shown = g.read('A', cursorTo);
    const decades = 2 * nb.shift + na.shift + (useWrapped ? 2 : 0);
    const reading = sign * shown * Math.pow(10, decades);

    const stages = [
      introStage(['D', 'B', 'A']),
      {
        kind: 'slide-to',
        slideScale: 'B',
        indexValue: useWrapped ? 100 : 1,
        targetScale: 'D',
        targetValue: nb.value,
        fromRight: useWrapped,
        say: useWrapped
          ? `Move the right-hand index of B to ${fmt(nb.value)} on the D scale.`
          : `Move the B scale index to ${fmt(nb.value)} on the D scale.`,
      },
      {
        kind: 'cursor-to',
        scale: 'B',
        value: na.value,
        fromRight: useWrapped,
        say: `Move the cursor to ${fmt(na.value)} on the B scale.`,
      },
      {
        kind: 'read',
        fromScale: 'B',
        scale: 'A',
        value: shown,
        reading,
        say: 'Read the answer on the A scale.',
      },
    ];
    const notes = decadeNote([
      { from: Math.abs(b), to: nb.value },
      { from: Math.abs(a), to: na.value },
    ]);
    notes.push('Setting B against b on D squares b on A automatically, then multiplying by a on B gives a × b² in one slide move.');
    return supported({
      operation: 'multiply',
      scales: ['D', 'B', 'A'],
      readScale: 'A',
      steps: [
        { target: 'slide', to: slideTo, say: `Align ${useWrapped ? 'right' : 'left'} index of B with ${fmt(nb.value)} on D.` },
        { target: 'cursor', to: cursorTo, say: `Move cursor to ${fmt(na.value)} on B and read ${fmt(reading)} on A.` },
      ],
      stages,
      log: stages.map((s) => s.say),
      notes,
      result: a * b * b,
      reading,
      limits: [],
    });
  }

  /** Back-face square root of a product sqrt(a * b) via A, B, and D. */
  function planSqrtProduct(g, a, b) {
    if (a === 0 || b === 0) {
      return unsupported(['Zero has no graduation on a logarithmic scale (log 0 is undefined).'], {
        operation: 'root', result: 0,
      });
    }
    const na = onTwoDecade(a);
    const nb = onTwoDecade(b);
    const posA = g.posOf('A', na.value);
    const posB = g.posOf('B', nb.value);
    const straight = posA + posB;
    const wrapped = posA - g.axisPx + posB;
    const useWrapped = !onRule(g, straight) && onRule(g, wrapped);
    const slideTo = useWrapped ? posA - g.axisPx : posA;
    const cursorTo = useWrapped ? wrapped : straight;
    const shown = g.read('D', cursorTo);
    const decades = (na.shift + nb.shift + (useWrapped ? 2 : 0)) / 2;
    const reading = shown * Math.pow(10, decades);

    const stages = [
      introStage(['A', 'B', 'D']),
      {
        kind: 'slide-to',
        slideScale: 'B',
        indexValue: useWrapped ? 100 : 1,
        targetScale: 'A',
        targetValue: na.value,
        fromRight: useWrapped,
        say: useWrapped
          ? `Move the right-hand index of B to ${fmt(na.value)} on the A scale.`
          : `Move the B scale index to ${fmt(na.value)} on the A scale.`,
      },
      {
        kind: 'cursor-to',
        scale: 'B',
        value: nb.value,
        fromRight: useWrapped,
        say: `Move the cursor to ${fmt(nb.value)} on the B scale.`,
      },
      {
        kind: 'read',
        fromScale: 'B',
        scale: 'D',
        value: shown,
        reading,
        say: 'Read the square root on the D scale.',
      },
    ];
    const notes = ['Multiplying on the two-decade A and B scales and reading straight down to D takes the square root in one move.'];
    return supported({
      operation: 'root',
      scales: ['A', 'B', 'D'],
      readScale: 'D',
      steps: [
        { target: 'slide', to: slideTo, say: `Align ${useWrapped ? 'right' : 'left'} index of B with ${fmt(na.value)} on A.` },
        { target: 'cursor', to: cursorTo, say: `Move cursor to ${fmt(nb.value)} on B and read ${fmt(reading)} on D.` },
      ],
      stages,
      log: stages.map((s) => s.say),
      notes,
      result: Math.sqrt(a * b),
      reading,
      limits: [],
    });
  }

  /**
   * Multi-step chained multiplication and division using C, D, CI, CF, CIF, and DF.
   */
  function planChain(g, numsIn, densIn, trueResult, hasCompoundLeaf) {
    const nums = numsIn.slice();
    const dens = densIn.slice();
    const allZero = nums.some((v) => v === 0);
    if (allZero) {
      return unsupported([
        'Zero has no graduation on a logarithmic scale (log 0 is undefined). '
        + 'Any product with zero is 0.',
      ], { operation: 'multiply', result: 0 });
    }
    if (dens.some((v) => v === 0)) {
      return unsupported(['Division by zero is undefined.'], { operation: 'divide' });
    }

    let sign = 1;
    for (let i = 0; i < nums.length; i++) {
      if (nums[i] < 0) { sign = -sign; nums[i] = -nums[i]; }
    }
    for (let i = 0; i < dens.length; i++) {
      if (dens[i] < 0) { sign = -sign; dens[i] = -dens[i]; }
    }

    const usedScales = [];
    const markUsed = (s) => { if (!usedScales.includes(s)) usedScales.push(s); };
    const stages = [];
    const steps = [];
    const notes = [];

    const first = nums.length ? nums.shift() : 1;
    const nf = onDecade(first);
    let decades = nf.shift;
    let cursorX = g.posOf('D', nf.value);
    let cursorScale = 'D';
    let slideX = 0;

    markUsed('D');
    steps.push({ target: 'cursor', to: cursorX, say: `Set the cursor on ${fmt(nf.value)} on D.` });
    stages.push({
      kind: 'cursor-to',
      scale: 'D',
      value: nf.value,
      fromRight: false,
      say: `Move the cursor to ${fmt(nf.value)} on the D scale.`,
    });

    while (nums.length > 0 || dens.length > 0) {
      if (cursorScale === 'DF') {
        const curVal = g.read('DF', cursorX);
        const nc = onDecade(curVal);
        decades += nc.shift;
        cursorX = g.posOf('D', nc.value);
        cursorScale = 'D';
        steps.push({ target: 'cursor', to: cursorX, say: `Transfer the running value ${fmt(nc.value)} onto D.` });
        stages.push({
          kind: 'cursor-to',
          scale: 'D',
          value: nc.value,
          fromRight: false,
          say: `Move the cursor to ${fmt(nc.value)} on the D scale.`,
        });
      }

      const dCur = g.read('D', cursorX);
      if (dens.length > 0) {
        const d = dens.shift();
        const nd = onDecade(d);
        decades -= nd.shift;
        slideX = cursorX - g.posOf('C', nd.value);
        markUsed('C');
        steps.push({ target: 'slide', to: slideX, say: `Slide ${fmt(nd.value)} on C under the cursor.` });
        stages.push({
          kind: 'align-slide',
          slideScale: 'C',
          value: nd.value,
          targetScale: 'D',
          targetValue: dCur,
          say: `Move the C scale so ${fmt(nd.value)} aligns with ${fmt(dCur)} on D.`,
        });
      } else {
        const m = nums.shift();
        const nm = onDecade(m);
        decades += nm.shift + 1;
        slideX = cursorX - g.posOf('CI', nm.value);
        markUsed('CI');
        steps.push({ target: 'slide', to: slideX, say: `Slide ${fmt(nm.value)} on CI under the cursor to multiply.` });
        stages.push({
          kind: 'align-slide',
          slideScale: 'CI',
          value: nm.value,
          targetScale: 'D',
          targetValue: dCur,
          say: `Move the CI scale so ${fmt(nm.value)} aligns with ${fmt(dCur)} on D.`,
        });
      }

      if (nums.length > 0) {
        const m2 = nums[0];
        const nm2 = onDecade(m2);
        const xC = slideX + g.posOf('C', nm2.value);
        if (onRule(g, xC)) {
          nums.shift();
          decades += nm2.shift;
          cursorX = xC;
          cursorScale = 'D';
          markUsed('C');
          steps.push({ target: 'cursor', to: cursorX, say: `Move the cursor to ${fmt(nm2.value)} on C.` });
          stages.push({
            kind: 'cursor-to',
            scale: 'C',
            value: nm2.value,
            fromRight: false,
            say: `Move the cursor to ${fmt(nm2.value)} on the C scale.`,
          });
        } else {
          const mf2 = onFoldedDecade(m2);
          const xCF = slideX + g.posOf('CF', mf2.value);
          if (onRule(g, xCF)) {
            nums.shift();
            decades += mf2.shift;
            cursorX = xCF;
            cursorScale = 'DF';
            markUsed('CF');
            markUsed('DF');
            notes.push('Used folded CF/DF scales to read the next factor without resetting the slide.');
            steps.push({ target: 'cursor', to: cursorX, say: `Move the cursor to ${fmt(mf2.value)} on CF (reading DF).` });
            stages.push({
              kind: 'cursor-to',
              scale: 'CF',
              value: mf2.value,
              fromRight: false,
              say: `Move the cursor to ${fmt(mf2.value)} on the CF scale.`,
            });
          } else {
            const useRight = !onRule(g, slideX) && onRule(g, slideX + g.axisPx);
            cursorX = useRight ? slideX + g.axisPx : slideX;
            if (useRight) decades -= 1;
            cursorScale = 'D';
            markUsed('C');
            steps.push({ target: 'cursor', to: cursorX, say: `Park cursor at the ${useRight ? 'right' : 'left'} index of C.` });
            stages.push({
              kind: 'cursor-to',
              scale: 'C',
              value: useRight ? 10 : 1,
              direct: true,
              say: `Move the cursor to the ${useRight ? 'right-hand index (10)' : 'index (1)'} of the C scale.`,
            });
          }
        }
      } else if (dens.length > 0) {
        const d2 = dens[0];
        const nd2 = onDecade(d2);
        const xCI = slideX + g.posOf('CI', nd2.value);
        if (onRule(g, xCI)) {
          dens.shift();
          decades -= nd2.shift + 1;
          cursorX = xCI;
          cursorScale = 'D';
          markUsed('CI');
          steps.push({ target: 'cursor', to: cursorX, say: `Move the cursor to ${fmt(nd2.value)} on CI to divide.` });
          stages.push({
            kind: 'cursor-to',
            scale: 'CI',
            value: nd2.value,
            fromRight: false,
            say: `Move the cursor to ${fmt(nd2.value)} on the CI scale.`,
          });
        } else {
          const df2 = onFoldedRecipDecade(d2);
          const xCIF = slideX + g.posOf('CIF', df2.value);
          if (onRule(g, xCIF)) {
            dens.shift();
            decades -= df2.shift + 1;
            cursorX = xCIF;
            cursorScale = 'DF';
            markUsed('CIF');
            markUsed('DF');
            notes.push('Used folded CIF/DF scales to divide without resetting the slide.');
            steps.push({ target: 'cursor', to: cursorX, say: `Move the cursor to ${fmt(df2.value)} on CIF (reading DF).` });
            stages.push({
              kind: 'cursor-to',
              scale: 'CIF',
              value: df2.value,
              fromRight: false,
              say: `Move the cursor to ${fmt(df2.value)} on the CIF scale.`,
            });
          } else {
            const useRight = !onRule(g, slideX) && onRule(g, slideX + g.axisPx);
            cursorX = useRight ? slideX + g.axisPx : slideX;
            if (useRight) decades -= 1;
            cursorScale = 'D';
            markUsed('C');
            steps.push({ target: 'cursor', to: cursorX, say: `Park cursor at the ${useRight ? 'right' : 'left'} index of C.` });
            stages.push({
              kind: 'cursor-to',
              scale: 'C',
              value: useRight ? 10 : 1,
              direct: true,
              say: `Move the cursor to the ${useRight ? 'right-hand index (10)' : 'index (1)'} of the C scale.`,
            });
          }
        }
      } else {
        const useRight = !onRule(g, slideX) && onRule(g, slideX + g.axisPx);
        cursorX = useRight ? slideX + g.axisPx : slideX;
        if (useRight) decades -= 1;
        cursorScale = 'D';
        markUsed('C');
        steps.push({ target: 'cursor', to: cursorX, say: `Read at the ${useRight ? 'right-hand index (10)' : 'index (1)'} of C.` });
        stages.push({
          kind: 'cursor-to',
          scale: 'C',
          value: useRight ? 10 : 1,
          direct: true,
          say: `Move the cursor to the ${useRight ? 'right-hand index (10)' : 'index (1)'} of the C scale.`,
        });
      }
    }

    const shown = g.read(cursorScale, cursorX);
    const reading = sign * shown * Math.pow(10, decades);
    stages.unshift(introStage(usedScales));
    stages.push({
      kind: 'read',
      fromScale: cursorScale,
      scale: cursorScale,
      value: shown,
      reading,
      say: `Read the answer on the ${cursorScale} scale.`,
    });

    if (hasCompoundLeaf) {
      notes.push('Compound sub-expression evaluated first; the animation chains the multiplications and divisions.');
    }

    return supported({
      operation: 'multiply',
      scales: usedScales,
      readScale: cursorScale,
      steps,
      stages,
      log: stages.map((s) => s.say),
      notes,
      result: trueResult,
      reading,
      limits: [],
    });
  }

  /** Division: the dividend over the divisor, read at C's index. */
  function planDivide(g, a, b) {
    if (a === 0) {
      return unsupported([
        'Zero has no graduation on a logarithmic scale (log 0 is undefined). '
        + 'Zero divided by any nonzero number is 0.',
      ], { operation: 'divide', result: 0 });
    }
    const na = onDecade(a);
    const nb = onDecade(b);
    const sign = (a < 0) !== (b < 0) ? -1 : 1;
    const posA = g.posOf('D', na.value);
    const posB = g.posOf('C', nb.value);

    // The slide brings the divisor under the dividend. The offset is the same
    // whichever index is read afterwards, so only WHICH index changes.
    const slideTo = posA - posB;
    const atLeft = slideTo;
    const atRight = slideTo + g.axisPx;
    // The quotient is read at whichever of C's two indexes is on the stock. A
    // quotient below one puts the left index off the left edge, and then it is
    // the right index that is read and the ten that is carried.
    const useRight = !onRule(g, atLeft) && onRule(g, atRight);
    const cursorTo = useRight ? atRight : atLeft;
    const decades = na.shift - nb.shift + (useRight ? -1 : 0);
    const shown = g.read('D', cursorTo);
    const reading = sign * shown * Math.pow(10, decades);
    const trueResult = a / b;

    const steps = [
      {
        target: 'cursor',
        to: posA,
        say: `Put the cursor on ${fmt(na.value)} on D, the dividend brought onto the rule.`,
      },
      {
        target: 'slide',
        to: slideTo,
        say: `Slide the rule until ${fmt(nb.value)} on C sits under the cursor, `
          + `against the ${fmt(na.value)} on D.`,
      },
      {
        target: 'cursor',
        to: cursorTo,
        say: `Read the ${useRight ? 'right-hand index (the 10)' : 'index'} of C `
          + `against D: ${fmt(shown)}`
          + `${decades ? `, and carrying the decades gives ${fmt(reading)}` : ''}.`,
      },
    ];

    const notes = decadeNote([
      { from: Math.abs(a), to: na.value },
      { from: Math.abs(b), to: nb.value },
    ]);
    if (useRight) {
      notes.push(
        `${fmt(na.value)} over ${fmt(nb.value)} is less than one, so the answer is `
        + 'read at the right-hand index of C and comes out ten times smaller than '
        + 'the graduation it is read against. That is the same setting read the '
        + 'other way, and it is why the rule has an index at each end.',
      );
    }
    const limits = !onRule(g, cursorTo)
      ? ['the slide cannot travel far enough to bring both operands into view']
      : [];

    const stages = [
      introStage(['C', 'D']),
      {
        kind: 'cursor-to',
        scale: 'D',
        value: na.value,
        fromRight: false,
        say: `Move the cursor to ${fmt(na.value)} on the D scale.`,
      },
      {
        kind: 'align-slide',
        slideScale: 'C',
        value: nb.value,
        targetScale: 'D',
        targetValue: na.value,
        say: `Move the C scale so ${fmt(nb.value)} aligns with ${fmt(na.value)} on the D scale.`,
      },
      {
        kind: 'cursor-to',
        scale: 'C',
        value: useRight ? 10 : 1,
        direct: true,
        say: `Move the cursor to the ${useRight ? 'right-hand index (10)' : 'index (1)'} of the C scale.`,
      },
      {
        kind: 'read',
        fromScale: 'C',
        scale: 'D',
        value: shown,
        reading,
        say: 'Read the answer on the D scale.',
      },
    ];

    return supported({
      operation: 'divide',
      scales: ['C', 'D'],
      readScale: 'D',
      steps,
      stages,
      log: stages.map((s) => s.say),
      notes,
      limits,
      result: trueResult,
      reading,
    });
  }

  /**
   * Natural exponential e^x via D -> LL scales.
   */
  function planExp(g, x) {
    const value = Math.exp(x);
    if (Math.abs(x) < 1e-12) {
      return unsupported(['e^0 is 1 by definition; no slide rule movement is needed.'], {
        operation: 'exp', result: 1,
      });
    }
    const ll = llScaleFor(value);
    if (!ll) {
      return unsupported([
        `exp(${fmt(x)}) = ${fmt(value)} lies outside the log-log scales (|x| from 0.01 to 10).`,
      ], { operation: 'exp', result: value });
    }
    const nx = onDecade(Math.abs(x));
    const pos = g.posOf('D', nx.value);
    const reading = g.read(ll, pos);
    const stages = [
      introStage(['D', ll]),
      {
        kind: 'cursor-to',
        scale: 'D',
        value: nx.value,
        fromRight: false,
        say: `Move the cursor to ${fmt(nx.value)} on the D scale.`,
      },
      {
        kind: 'read',
        fromScale: 'D',
        scale: ll,
        value: reading,
        reading,
        say: `Read the answer on the ${ll} scale.`,
      },
    ];
    const notes = decadeNote([{ from: Math.abs(x), to: nx.value }]);
    notes.push(`The log-log scale ${ll} reads e^x directly against D (scaled by ${llDecadeFactor(ll)}).`);
    return supported({
      operation: 'exp',
      scales: ['D', ll],
      readScale: ll,
      steps: [
        { target: 'cursor', to: pos, say: `Set the cursor on ${fmt(nx.value)} on D.` },
        { target: 'cursor', to: pos, say: `Read ${fmt(reading)} on ${ll}.` },
      ],
      stages,
      log: stages.map((s) => s.say),
      notes,
      result: value,
      reading,
    });
  }

  /**
   * Powers and roots, using A/K/B, front-face LL + C, L, or repeated multiplication.
   */
  function planPower(g, base, exponent) {
    if (base === 0) {
      const value = exponent === 0 ? 1 : (exponent > 0 ? 0 : Infinity);
      return unsupported([
        'Zero has no graduation on a logarithmic scale (log 0 is undefined).',
      ], { operation: 'power', result: Number.isFinite(value) ? value : null });
    }
    if (Math.abs(exponent) < 1e-12) {
      return unsupported(['Any nonzero number to the power 0 is 1.'], {
        operation: 'power', result: 1,
      });
    }
    if (Math.abs(exponent - 1) < 1e-12) {
      return unsupported([`${fmt(base)} to the power 1 is ${fmt(base)}.`], {
        operation: 'power', result: base,
      });
    }

    const isCbrt = Math.abs(exponent - 1 / 3) < 1e-12;
    const isSqrt = Math.abs(exponent - 0.5) < 1e-12;
    const isSq = Math.abs(exponent - 2) < 1e-12;
    const isCube = Math.abs(exponent - 3) < 1e-12;
    const value = isCbrt ? Math.cbrt(base) : Math.pow(base, exponent);

    if (Math.abs(base - Math.E) < 1e-12 && !isSq && !isCube && !isSqrt && !isCbrt) {
      return planExp(g, exponent);
    }

    // 10^x via L -> D when exponent has a fractional part.
    if (Math.abs(base - 10) < 1e-12 && !isSq && !isCube && Math.abs(exponent - Math.round(exponent)) > 1e-9) {
      const whole = Math.floor(exponent);
      const frac = exponent - whole;
      const pos = g.posOf('L', frac);
      const onD = g.read('D', pos);
      const reading = onD * Math.pow(10, whole);
      const stages = [
        introStage(['L', 'D']),
        {
          kind: 'cursor-to',
          scale: 'L',
          value: frac,
          fromRight: false,
          say: `Move the cursor to ${fmt(frac)} on the L scale.`,
        },
        {
          kind: 'read',
          fromScale: 'L',
          scale: 'D',
          value: onD,
          reading,
          say: 'Read the answer on the D scale.',
        },
      ];
      return supported({
        operation: 'power',
        scales: ['L', 'D'],
        readScale: 'D',
        steps: [
          { target: 'cursor', to: pos, say: `Set cursor on ${fmt(frac)} on L.` },
          { target: 'cursor', to: pos, say: `Read ${fmt(onD)} on D.` },
        ],
        stages,
        log: stages.map((s) => s.say),
        notes: [
          `L is the common logarithm scale, so reading D under ${fmt(frac)} on L gives 10^${fmt(frac)}`
          + (whole ? `, shifted by ${whole} decade${Math.abs(whole) === 1 ? '' : 's'} to ${fmt(reading)}.` : '.'),
        ],
        result: value,
        reading,
      });
    }

    // General powers and negative powers via Front-Face LL + C.
    if (base > 0 && Math.abs(base - 1) > 1e-12 && !isSq && !isCube && !isSqrt && !isCbrt) {
      const baseLL = llScaleFor(base);
      const resLL = llScaleFor(value);
      if (baseLL && resLL && FRONT_LL[baseLL] && FRONT_LL[resLL]) {
        const posBase = g.posOf(baseLL, base);
        const ny = onDecade(Math.abs(exponent));
        const posY = g.posOf('C', ny.value);
        const straight = posBase + posY;
        const wrapped = posBase - g.axisPx + posY;
        const useWrapped = !onRule(g, straight) && onRule(g, wrapped);
        if (onRule(g, straight) || useWrapped) {
          const slideTo = useWrapped ? posBase - g.axisPx : posBase;
          const cursorTo = useWrapped ? wrapped : straight;
          const reading = g.read(resLL, cursorTo);
          const usedScales = baseLL === resLL ? [baseLL, 'C'] : [baseLL, 'C', resLL];
          const stages = [
            introStage(usedScales),
            {
              kind: 'slide-to',
              slideScale: 'C',
              indexValue: useWrapped ? 10 : 1,
              targetScale: baseLL,
              targetValue: base,
              fromRight: useWrapped,
              say: useWrapped
                ? `Move the right-hand index of C to ${fmt(base)} on the ${baseLL} scale.`
                : `Move the C scale to ${fmt(base)} on the ${baseLL} scale.`,
            },
            {
              kind: 'cursor-to',
              scale: 'C',
              value: ny.value,
              fromRight: useWrapped,
              say: `Move the cursor to ${fmt(ny.value)} on the C scale.`,
            },
            {
              kind: 'read',
              fromScale: 'C',
              scale: resLL,
              value: reading,
              reading,
              say: `Read the answer on the ${resLL} scale.`,
            },
          ];
          const notes = [
            `Log-log scales compute ${fmt(base)}^${fmt(exponent)} in one slide setting: `
            + `set C's index on ${fmt(base)} (${baseLL}), move the cursor to ${fmt(ny.value)} on C, `
            + `and read ${fmt(reading)} on ${resLL}.`,
          ];
          if (exponent < 0) {
            notes.push('Because the exponent is negative, the answer lies on the reciprocal LL0x scale.');
          }
          return supported({
            operation: 'power',
            scales: usedScales,
            readScale: resLL,
            steps: [
              { target: 'slide', to: slideTo, say: stages[1].say },
              { target: 'cursor', to: cursorTo, say: stages[3].say },
            ],
            stages,
            log: stages.map((s) => s.say),
            notes,
            result: value,
            reading,
          });
        }
      }
    }

    if (exponent < 0) {
      const recip = planPower(g, base, -exponent);
      if (!recip.supported) {
        return unsupported(recip.notes.concat([
          `So the reciprocal of that, ${fmt(value)}, is out of reach too.`,
        ]), { operation: 'power', result: value });
      }
      const nv = onDecade(Math.abs(value));
      const pos = g.posOf('D', nv.value);
      const reading = (value < 0 ? -1 : 1) * g.read('D', pos) * Math.pow(10, nv.shift);
      const notes = recip.notes.concat([
        'A negative power is the reciprocal of the positive power, read on D/CI.',
      ].concat(decadeNote([{ from: Math.abs(value), to: nv.value }])));
      const stagesNeg = recip.stages.concat([
        {
          kind: 'cursor-to',
          scale: 'D',
          value: nv.value,
          direct: true,
          say: `Move the cursor to ${fmt(nv.value)} on the D scale for the reciprocal.`,
        },
        {
          kind: 'read',
          fromScale: 'D',
          scale: 'D',
          value: nv.value,
          reading,
          say: 'Read the reciprocal on the D scale.',
        },
      ]);
      return supported({
        operation: 'power',
        scales: recip.scales && recip.scales.length ? recip.scales : ['C', 'D'],
        readScale: 'D',
        steps: recip.steps.concat([{
          target: 'cursor',
          to: pos,
          say: `Take the reciprocal: the answer is ${fmt(reading)}.`,
        }]),
        stages: stagesNeg,
        log: stagesNeg.map((s) => s.say),
        notes,
        limits: recip.limits.slice(),
        result: value,
        reading,
      });
    }

    /* Which scale carries which direction of the relationship, and how the
       operand is brought onto the rule.

       A and K are D's own graduations compressed two and three times, so the
       rule reads v^2 and v^3 by setting the cursor on v on D and looking at A or
       K, and it reads roots the other way round: the cursor goes on the value on
       A or K and D underneath shows the root. That is the direction the
       instrument works in, and getting it backwards is not a rounding error --
       putting the cursor on 144 instead of 12 reads 20736.

       The operand is then brought inside one cycle of the scale it is set on, and
       the decades that came off it are carried into the answer, which is exactly
       what a reader does with the decimal point. A square root shifts by an EVEN
       number of decades, because A carries two decades of value and half a decade
       is not a decade anyone can place; a cube root shifts by a multiple of
       three. */
    const isRoot = isSqrt || isCbrt;
    const answerScale = isSq || isSqrt ? 'A' : 'K';
    const cycles = answerScale === 'A' ? 2 : 3;
    const operand = Math.abs(base);
    const operandCycle = isRoot ? cycles : 1;
    const shift = operandCycle * Math.floor(Math.log10(operand) / operandCycle + 1e-12);
    const mantissa = operand / Math.pow(10, shift);
    const cursorScale = isRoot ? answerScale : 'D';
    const readScale = isRoot ? 'D' : answerScale;

    const scaleNote = answerScale === 'A'
      ? 'The A scale is D\'s graduations compressed twice over: its 2 sits where ' +
        'D reads the square root of 2, and the square of 7 is read from D\'s 7 ' +
        'underneath its 49.'
      : 'The K scale is D\'s graduations compressed three times over: its 2 sits ' +
        'where D reads the cube root of 2, and the cube of 7 is read from D\'s 7 ' +
        'underneath its 343.';

    if (isSq || isSqrt || isCube || isCbrt) {
      const pos = g.posOf(cursorScale, mantissa);
      const shown = g.read(readScale, pos);
      const sign = base < 0 && (isCbrt || isCube) ? -1 : 1;
      const reading = sign * shown * Math.pow(10, isRoot ? shift / cycles : shift * cycles);
      const carried = Math.abs(shift) > 1e-9;

      const steps = [
        {
          target: 'cursor',
          to: pos,
          say: isRoot
            ? `Move the cursor to ${fmt(mantissa)} on ${answerScale}, where D reads its root.`
            : `Move the cursor to ${fmt(mantissa)} on D.`,
        },
        {
          target: 'cursor',
          to: pos,
          say: isRoot
            ? `Read ${fmt(shown)} on D there${carried ? `, and carry the ${shift} decades off the operand: ${fmt(value)}` : ''}.`
            : `Read ${fmt(shown)} on ${answerScale} under the cursor${carried ? `, and carry the ${shift} decades off the operand: ${fmt(value)}` : ''}.`,
        },
      ];

      const notes = [scaleNote];
      const limits = [];
      if (carried) {
        const dir = shift < 0 ? 'brought up' : 'brought down';
        notes.push(
          `${fmt(operand)} does not fit one cycle of ${cursorScale}, so it is ` +
          `${dir} ${Math.abs(shift)} decade${Math.abs(shift) === 1 ? '' : 's'} ` +
          `to ${fmt(mantissa)} and the same decades are carried back out of the ` +
          'answer. That is what a person does with the decimal point.',
        );
      }

      if (!Number.isFinite(pos) || pos < 0 || pos > g.axisPx) {
        notes.push(
          `${fmt(mantissa)} lies outside the rule's span, so the cursor cannot ` +
          `physically reach it. The answer ${fmt(value)} is still correct.`,
        );
        limits.push('operand outside the rule');
      }

      const stages = [
        introStage([cursorScale, readScale]),
        {
          kind: 'cursor-to',
          scale: cursorScale,
          value: mantissa,
          fromRight: false,
          say: `Move the cursor to ${fmt(mantissa)} on the ${cursorScale} scale.`,
        },
        {
          kind: 'read',
          fromScale: cursorScale,
          scale: readScale,
          value: shown,
          reading,
          say: `Read the answer on the ${readScale} scale.`,
        },
      ];

      return supported({
        operation: isRoot ? 'root' : 'power',
        scales: [cursorScale, readScale],
        readScale,
        steps,
        stages,
        log: stages.map((s) => s.say),
        notes,
        limits,
        result: value,
        reading,
      });
    }

    {
      const notes = [
        `This rule has no simple power scale for ${fmt(exponent)} outside the log-log range. ` +
        'Raise by repeated multiplication on C against D instead.',
      ];
      if (Number.isInteger(exponent) && exponent > 0 && exponent <= 8 && base > 0) {
        // Each pass multiplies the running value by the base, so the slide is
        // set against what we have so far and read at the running product.
        // Reading the base every time would just square it repeatedly instead
        // of raising it.
        let acc = 1;
        const st = [];
        const final = [];
        const repStages = [introStage(['C', 'D'])];
        for (let i = 0; i < exponent; i++) {
          const slideTo = g.posOf('D', acc);
          st.push({
            target: 'slide',
            to: slideTo,
            say: i === 0
              ? `Set the C index against ${fmt(base)} on D.`
              : `Re-set the C index against the running value ${fmt(acc)}.`,
          });
          repStages.push({
            kind: 'slide-to',
            slideScale: 'C',
            indexValue: 1,
            targetScale: 'D',
            targetValue: acc,
            fromRight: false,
            say: i === 0
              ? `Move the C scale to ${fmt(acc)} on the D scale.`
              : `Re-set the C scale to ${fmt(acc)} on the D scale.`,
          });
          const readAt = g.read('D', g.posOf('C', base) + slideTo);
          acc = readAt;
          st.push({
            target: 'cursor',
            to: g.posOf('D', acc),
            say: `That reads ${fmt(acc)} on D.`,
          });
          repStages.push({
            kind: 'cursor-to',
            scale: 'C',
            value: base,
            fromRight: false,
            say: `Move the cursor to ${fmt(base)} on the C scale.`,
          });
          if (i === exponent - 1) {
            repStages.push({
              kind: 'read',
              fromScale: 'C',
              scale: 'D',
              value: acc,
              reading: acc,
              say: 'Read the answer on the D scale.',
            });
          }
          final.push(acc);
        }

        const offRule = final.some((v) => {
          const x = g.posOf('D', v);
          return !Number.isFinite(x) || x < 0 || x > g.axisPx;
        });
        const limitNotes = offRule
          ? [`The running value leaves ${spanText(g)} ` +
             `before the last pass. The result ${fmt(value)} is correct, but the ` +
             'rule cannot hold every intermediate, which is exactly why nobody ' +
             'does large powers this way.']
          : [];
        const allLimits = offRule ? ['intermediate leaves the rule'] : [];

        if (offRule) {
          // Still return the true value, but do not claim the rule performed it.
          return supported({
            operation: 'power',
            scales: ['C', 'D'],
            readScale: 'D',
            steps: st,
            stages: repStages,
            log: repStages.map((s) => s.say),
            notes: notes.concat(limitNotes),
            limits: allLimits,
            result: value,
            reading: value,
          });
        }

        return supported({
          operation: 'power',
          scales: ['C', 'D'],
          readScale: 'D',
          steps: st,
          stages: repStages,
          log: repStages.map((s) => s.say),
          notes,
          result: value,
          reading: acc,
        });
      }
      return unsupported(notes.concat([
        `The answer, ${fmt(value)}, will not fit within ${spanText(g)}, ` +
        'and there is no scale for this power.',
      ]), { result: value, operation: 'power' });
    }
  }

  /**
   * Sine, cosine and tangent, read off the projected S and T scales against D.
   *
   * The trig scales are laid out so that D carries TEN TIMES the trig value:
   * sin 30 degrees sits over D's 5, not over D's 0.5, because both scales share
   * the same one-decade length and a sine never exceeds one. The reader places
   * the decimal point, which is exactly what an instrument of this period asks
   * of them.
   *
   * This replaced a reading against CI. CI at an S graduation shows the
   * reciprocal of the D reading -- the cosecant over ten -- so the plan used to
   * report a number that looked like an answer and was not one. D is printed on
   * both faces, so a sine can be read whichever side is up; that is what settled
   * the old question of whether the two scales had to come from different faces.
   */
  function planTrig(g, name, degrees) {
    let ref;
    let sign = 1;
    if (name === 'sin') {
      const a = ((degrees % 360) + 360) % 360;
      sign = a > 180 ? -1 : 1;
      const q = a % 180;
      ref = q > 90 ? 180 - q : q;
    } else if (name === 'cos') {
      const a = ((degrees % 360) + 360) % 360;
      sign = a > 90 && a < 270 ? -1 : 1;
      const q = a % 180;
      const raw = q > 90 ? 180 - q : q;
      ref = 90 - raw;
    } else {
      const a = ((degrees % 180) + 180) % 180;
      if (Math.abs(a - 90) < 1e-9) {
        return unsupported([`tan(${fmt(degrees)}) is undefined (vertical asymptote).`], {
          operation: 'tan', result: null,
        });
      }
      sign = a > 90 ? -1 : 1;
      ref = a > 90 ? 180 - a : a;
    }

    const rawVal = name === 'tan'
      ? Math.tan(degrees / DEG)
      : (name === 'sin' ? Math.sin : Math.cos)(degrees / DEG);
    const value = Math.abs(rawVal) < 1e-12 ? 0 : rawVal;

    if (ref < 1e-9) {
      return unsupported([`${name}(${fmt(degrees)}) = 0 lies below the logarithmic trig scales.`], {
        operation: name, result: 0,
      });
    }

    const srtMin = 0.01 * DEG;
    if (ref >= srtMin - 1e-6 && ref < (name === 'tan' ? 5.7106 : 5.7392)) {
      const pos = g.posOf('SRT', ref);
      const onD = g.read('D', pos);
      const reading = sign * onD / 100;
      const stages = [
        introStage(['SRT', 'D']),
        {
          kind: 'cursor-to',
          scale: 'SRT',
          value: ref,
          fromRight: false,
          say: `Move the cursor to ${fmt(ref)} degrees on the SRT scale.`,
        },
        {
          kind: 'read',
          fromScale: 'SRT',
          scale: 'D',
          value: onD,
          reading,
          say: 'Read the answer on the D scale.',
        },
      ];
      return supported({
        operation: name,
        scales: ['SRT', 'D'],
        readScale: 'D',
        steps: [
          { target: 'cursor', to: pos, say: `Move the cursor to ${fmt(ref)} degrees on SRT.` },
          { target: 'cursor', to: pos, say: `Read ${fmt(onD)} on D (two places left: ${fmt(reading)}).` },
        ],
        stages,
        log: stages.map((s) => s.say),
        notes: [
          'For small angles (0.573° to 5.73°), sin θ ≈ tan θ ≈ θ in radians, read on D as 100 times the value.',
        ],
        result: value,
        reading,
      });
    }

    if (name === 'tan' && ref > 45 + 1e-9) {
      const comp = 90 - ref;
      const pos = g.posOf('T', comp);
      if (!onRule(g, pos)) {
        return unsupported([
          `${fmt(ref)} degrees exceeds T's range (45° to 84.29° via complement).`,
        ], { operation: 'tan', result: value });
      }
      const onDI = g.read('DI', pos);
      const reading = sign * onDI;
      const stages = [
        introStage(['T', 'DI']),
        {
          kind: 'cursor-to',
          scale: 'T',
          value: comp,
          fromRight: false,
          say: `Move the cursor to the red complement ${fmt(comp)} degrees on the T scale.`,
        },
        {
          kind: 'read',
          fromScale: 'T',
          scale: 'DI',
          value: onDI,
          reading,
          say: 'Read the answer on the DI scale.',
        },
      ];
      return supported({
        operation: 'tan',
        scales: ['T', 'DI'],
        readScale: 'DI',
        steps: [
          { target: 'cursor', to: pos, say: `Move the cursor to ${fmt(comp)}° on T.` },
          { target: 'cursor', to: pos, say: `Read ${fmt(reading)} on DI.` },
        ],
        stages,
        log: stages.map((s) => s.say),
        notes: [
          `For angles above 45°, tan(${fmt(ref)}°) = 1 / tan(${fmt(comp)}°), read on the red complement markings of T against DI.`,
        ],
        result: value,
        reading,
      });
    }

    const scale = name === 'tan' ? 'T' : 'S';
    const onScale = ref;
    const pos = g.posOf(scale, onScale);
    const onD = g.read('D', pos);
    const reading = sign * onD / 10;

    const steps = [
      {
        target: 'cursor',
        to: pos,
        say: name === 'cos'
          ? `Cosine is read as sine of the complement: put the cursor at ${fmt(onScale)} degrees on S, since cos(${fmt(Math.abs(degrees))}) = sin(${fmt(onScale)}).`
          : `Move the cursor to ${fmt(onScale)} degrees on the ${scale} scale.`,
      },
      {
        target: 'cursor',
        to: pos,
        say: `Read the answer on D: ${fmt(onD)}. The ${name} is ${fmt(reading)}, `
          + 'one place left of what D shows.',
      },
    ];

    const notes = [
      name === 'cos'
        ? 'There is no cosine scale on a slide rule. The cosine of an angle is read ' +
          'as the sine of its complement, which is why the cursor is set to ' +
          `${fmt(onScale)} degrees rather than ${fmt(Math.abs(degrees))}.`
        : name === 'sin'
          ? 'Sine is read against D, which carries ten times the trig value. The ' +
            'cursor sits where D shows ' + fmt(onD) + '; the sine is a tenth of that.'
          : 'Tangent is read against D, as ten times the tangent, for the same ' +
            'reason as sine: a tangent below 45 degrees is less than one.',
    ];
    if (sign < 0) notes.push('Negative sign from quadrant is carried by convention.');

    const limits = [];
    if (pos < 0) {
      notes.push(
        `${fmt(onScale)} degrees is smaller than the ${scale} row begins at (and below SRT's 0.573° floor).`,
      );
      limits.push('angle below the row');
    }
    if (pos > g.axisPx + 1e-9) {
      notes.push(`${fmt(onScale)} degrees is past the end of the ${scale} row.`);
      limits.push('angle past the end of the row');
    }

    const stages = [
      introStage([scale, 'D']),
      {
        kind: 'cursor-to',
        scale,
        value: onScale,
        fromRight: false,
        say: name === 'cos'
          ? `Move the cursor to ${fmt(onScale)} degrees on the S scale (complement of ${fmt(Math.abs(degrees))} degrees).`
          : `Move the cursor to ${fmt(onScale)} degrees on the ${scale} scale.`,
      },
      {
        kind: 'read',
        fromScale: scale,
        scale: 'D',
        value: onD,
        reading,
        say: 'Read the answer on the D scale.',
      },
    ];

    return supported({
      operation: name,
      scales: [scale, 'D'],
      readScale: 'D',
      steps,
      stages,
      log: stages.map((s) => s.say),
      notes,
      limits,
      result: value,
      reading,
    });
  }

  /**
   * Inverse trig (asin, acos, atan): reverse hairline read from D/DI onto S, T, or SRT.
   */
  function planInverseTrig(g, name, v) {
    const value = (name === 'asin' ? Math.asin(v) : name === 'acos' ? Math.acos(v) : Math.atan(v)) * DEG;
    const abs = Math.abs(v);
    if (abs < 1e-12) {
      return unsupported([`${name}(0) = ${fmt(value)}° lies off the logarithmic trig scales.`], {
        operation: name, result: value,
      });
    }

    let inScale = 'D';
    let inVal = abs * 10;
    let outScale = name === 'atan' ? 'T' : 'S';
    let complement = false;

    if (name === 'atan' && abs > 1 + 1e-12) {
      if (abs > 10 + 1e-9) {
        return unsupported([`atan(${fmt(v)}) is above 84.29°, outside the T/DI range.`], {
          operation: name, result: value,
        });
      }
      inScale = 'DI';
      inVal = abs;
      outScale = 'T';
      complement = true;
    } else if (abs < 0.1 - 1e-12) {
      if (abs < 0.01 - 1e-12 || name === 'acos') {
        return unsupported([
          `${name}(${fmt(v)}) lies outside the direct S/T/SRT reading range.`,
        ], { operation: name, result: value });
      }
      inScale = 'D';
      inVal = abs * 100;
      outScale = 'SRT';
    }

    const pos = g.posOf(inScale, inVal);
    if (!onRule(g, pos)) {
      return unsupported([`${name}(${fmt(v)}) falls outside the rule's span.`], {
        operation: name, result: value,
      });
    }
    const rawAngle = g.read(outScale, pos);
    let reading;
    if (name === 'acos') {
      const posAngle = 90 - rawAngle;
      reading = v < 0 ? 180 - posAngle : posAngle;
    } else {
      const posAngle = complement ? 90 - rawAngle : rawAngle;
      reading = v < 0 ? -posAngle : posAngle;
    }

    const stages = [
      introStage([inScale, outScale]),
      {
        kind: 'cursor-to',
        scale: inScale,
        value: inVal,
        fromRight: false,
        say: `Move the cursor to ${fmt(inVal)} on the ${inScale} scale.`,
      },
      {
        kind: 'read',
        fromScale: inScale,
        scale: outScale,
        value: rawAngle,
        reading,
        say: `Read the angle on the ${outScale} scale.`,
      },
    ];

    const notes = [
      `${name} reverses the trig reading: set ${fmt(inVal)} on ${inScale} and read `
      + (name === 'acos' || complement ? `the complement (${fmt(rawAngle)}° → ${fmt(reading)}°) on ${outScale}.` : `${fmt(reading)}° on ${outScale}.`),
    ];

    return supported({
      operation: name,
      scales: [inScale, outScale],
      readScale: outScale,
      steps: [
        { target: 'cursor', to: pos, say: stages[1].say },
        { target: 'cursor', to: pos, say: stages[2].say },
      ],
      stages,
      log: stages.map((s) => s.say),
      notes,
      result: value,
      reading,
    });
  }

  function planLn(g, argument) {
    const value = Math.log(argument);
    if (Math.abs(argument - 1) < 1e-12) {
      return unsupported(['ln(1) = 0; log-log scales open away from 1.'], {
        operation: 'ln', result: 0,
      });
    }
    const ll = llScaleFor(argument);
    if (ll) {
      const pos = g.posOf(ll, argument);
      const onD = g.read('D', pos);
      const sign = argument < 1 ? -1 : 1;
      const reading = sign * onD * llDecadeFactor(ll);
      const stages = [
        introStage([ll, 'D']),
        {
          kind: 'cursor-to',
          scale: ll,
          value: argument,
          fromRight: false,
          say: `Move the cursor to ${fmt(argument)} on the ${ll} scale.`,
        },
        {
          kind: 'read',
          fromScale: ll,
          scale: 'D',
          value: onD,
          reading,
          say: 'Read the answer on the D scale.',
        },
      ];
      return supported({
        operation: 'ln',
        scales: [ll, 'D'],
        readScale: 'D',
        steps: [
          { target: 'cursor', to: pos, say: stages[1].say },
          { target: 'cursor', to: pos, say: `Read ${fmt(onD)} on D (scaled to ${fmt(reading)}).` },
        ],
        stages,
        log: stages.map((s) => s.say),
        notes: [
          `The ${ll} scale is graduated in log10(|ln v|), so reading D under ${fmt(argument)} on ${ll} gives ln(${fmt(argument)}) directly.`,
        ],
        result: value,
        reading,
      });
    }

    const nx = onDecade(argument);
    const pos = g.posOf('D', nx.value);
    const common = nx.shift + g.read('L', pos);
    const reading = common * Math.LN10;
    const stages = [
      introStage(['D', 'L']),
      {
        kind: 'cursor-to',
        scale: 'D',
        value: nx.value,
        fromRight: false,
        say: `Move the cursor to ${fmt(nx.value)} on the D scale.`,
      },
      {
        kind: 'read',
        fromScale: 'D',
        scale: 'L',
        value: g.read('L', pos),
        reading,
        say: 'Read the common log mantissa on L, then multiply by ln(10).',
      },
    ];
    return supported({
      operation: 'ln',
      scales: ['D', 'L'],
      readScale: 'L',
      steps: [
        { target: 'cursor', to: pos, say: stages[1].say },
        { target: 'cursor', to: pos, say: `Read L (${fmt(g.read('L', pos))}), add ${nx.shift}, multiply by 2.3026.` },
      ],
      stages,
      log: stages.map((s) => s.say),
      notes: decadeNote([{ from: argument, to: nx.value }]).concat([
        `${fmt(argument)} lies outside the LL scales, so read log10 on L (${fmt(common)}) and multiply by ln(10) ≈ 2.3026.`,
      ]),
      result: value,
      reading,
    });
  }

  function planLog10(g, source, argument) {
    const value = Math.log10(argument);
    const nx = onDecade(argument);
    const pos = g.posOf('D', nx.value);
    const mant = g.read('L', pos);
    const reading = nx.shift + mant;
    const stages = [
      introStage(['D', 'L']),
      {
        kind: 'cursor-to',
        scale: 'D',
        value: nx.value,
        fromRight: false,
        say: `Move the cursor to ${fmt(nx.value)} on the D scale.`,
      },
      {
        kind: 'read',
        fromScale: 'D',
        scale: 'L',
        value: mant,
        reading,
        say: 'Read the answer on the L scale.',
      },
    ];
    return supported({
      operation: source,
      scales: ['D', 'L'],
      readScale: 'L',
      steps: [
        { target: 'cursor', to: pos, say: stages[1].say },
        { target: 'cursor', to: pos, say: `Read ${fmt(mant)} on L (characteristic ${nx.shift} → ${fmt(reading)}).` },
      ],
      stages,
      log: stages.map((s) => s.say),
      notes: decadeNote([{ from: argument, to: nx.value }]),
      result: value,
      reading,
    });
  }

  function appendCompoundNote(planObj, nodes) {
    if (!planObj.supported) return planObj;
    const nested = nodes.filter(isCompound);
    if (nested.length) {
      planObj.notes.push(
        'Compound sub-expression evaluated first; the animation shows the final slide-rule operation.',
      );
    }
    return planObj;
  }

  /**
   * Recursively plan the root of the tree. Returns a supported plan for the
   * outermost operation, or an unsupported one explaining why not.
   */
  function planNode(g, node) {
    const badOp = containsUnsupportedOp(node);
    if (badOp && !(node.kind === 'binary' && (node.operator === '+' || node.operator === '-'))) {
      const word = badOp === '+' ? 'addition' : 'subtraction';
      return unsupported([
        `This expression includes ${word}, which a slide rule cannot perform.`,
      ], { operation: badOp, result: evaluate(node) });
    }

    switch (node.kind) {
      case 'number':
        return unsupported(['That is just a number, not a calculation.']);

      case 'unary': {
        const inner = planNode(g, node.argument);
        if (node.operator === '-' && inner.supported) {
          inner.result = inner.result !== null ? -inner.result : inner.result;
          inner.reading = inner.reading !== null && Number.isFinite(inner.reading) ? -inner.reading : inner.reading;
          inner.notes.unshift('Leading minus sign is carried by convention; the rule operates on magnitude.');
        }
        return inner;
      }

      case 'call': {
        const value = evaluate(node);
        if (node.source === 'sqrt' && node.argument.kind === 'binary' && node.argument.operator === '*') {
          const la = evaluate(node.argument.left);
          const rb = evaluate(node.argument.right);
          if (la > 0 && rb > 0) {
            return appendCompoundNote(planSqrtProduct(g, la, rb), [node.argument.left, node.argument.right]);
          }
        }
        if (node.source === 'sqrt' || node.source === 'cbrt') {
          const inner = evaluate(node.argument);
          return appendCompoundNote(planPower(g, inner, node.source === 'sqrt' ? 0.5 : 1 / 3), [node.argument]);
        }
        if (node.source === 'exp') {
          return appendCompoundNote(planExp(g, evaluate(node.argument)), [node.argument]);
        }
        if (node.source === 'ln') {
          return appendCompoundNote(planLn(g, evaluate(node.argument)), [node.argument]);
        }
        if (node.source === 'log10' || node.source === 'log') {
          return appendCompoundNote(planLog10(g, node.source, evaluate(node.argument)), [node.argument]);
        }
        if (node.source === 'sin' || node.source === 'cos' || node.source === 'tan') {
          return appendCompoundNote(planTrig(g, node.source, evaluate(node.argument)), [node.argument]);
        }
        if (node.source === 'asin' || node.source === 'acos' || node.source === 'atan') {
          return appendCompoundNote(planInverseTrig(g, node.source, evaluate(node.argument)), [node.argument]);
        }
        return unsupported([`${node.source} has no scale on this rule.`], { result: value });
      }

      case 'binary': {
        const op = node.operator;
        if (op === '+' || op === '-') {
          const word = op === '+' ? 'add' : 'subtract';
          return unsupported([
            `A slide rule cannot ${word}. That is the single most important thing ` +
            'to know about the instrument: it multiplies and divides by counting ' +
            'distances, but it has no way to line up two numbers and read the ' +
            'gap between them.',
          ], { operation: op, result: evaluate(node) });
        }
        if (op === '*' || op === '/') {
          // 1 / (pi * x) or 1 / (x * pi) uses D -> CIF directly.
          if (op === '/' && isOneNode(node.left)
            && node.right.kind === 'binary' && node.right.operator === '*') {
            if (isPiNode(node.right.left)) {
              return appendCompoundNote(planFoldedReciprocal(g, evaluate(node.right.right)), [node.right.right]);
            }
            if (isPiNode(node.right.right)) {
              return appendCompoundNote(planFoldedReciprocal(g, evaluate(node.right.left)), [node.right.left]);
            }
          }
          // Back-face A/B/D square-product: a * b^2 or b^2 * a.
          if (op === '*') {
            if (isSquareNode(node.right)) {
              return appendCompoundNote(
                planTimesSquare(g, evaluate(node.left), evaluate(node.right.left)),
                [node.left, node.right.left],
              );
            }
            if (isSquareNode(node.left)) {
              return appendCompoundNote(
                planTimesSquare(g, evaluate(node.right), evaluate(node.left.left)),
                [node.right, node.left.left],
              );
            }
          }
          // Chained multi-factor multiplication/division (3+ leaves).
          const nums = [];
          const dens = [];
          collectMulDiv(node, nums, dens, false);
          if (nums.length + dens.length >= 3) {
            return planChain(
              g,
              nums.map((x) => x.value),
              dens.map((x) => x.value),
              evaluate(node),
              nums.concat(dens).some((x) => isCompound(x.node)),
            );
          }
          // Direct pi multiplication / division on D/DF.
          if (op === '*' && isPiNode(node.right)) {
            return appendCompoundNote(planPiMultiply(g, evaluate(node.left)), [node.left]);
          }
          if (op === '*' && isPiNode(node.left)) {
            return appendCompoundNote(planPiMultiply(g, evaluate(node.right)), [node.right]);
          }
          if (op === '/' && isPiNode(node.right)) {
            return appendCompoundNote(planPiDivide(g, evaluate(node.left)), [node.left]);
          }
          // Direct reciprocal 1 / x on D/CI.
          if (op === '/' && isOneNode(node.left) && !isPiNode(node.right)) {
            return appendCompoundNote(planReciprocal(g, evaluate(node.right)), [node.right]);
          }
          const a = evaluate(node.left);
          const b = evaluate(node.right);
          const out = op === '*' ? planMultiply(g, a, b) : planDivide(g, a, b);
          return appendCompoundNote(out, [node.left, node.right]);
        }
        if (op === '^') {
          const base = evaluate(node.left);
          const exponent = evaluate(node.right);
          return appendCompoundNote(planPower(g, base, exponent), [node.left, node.right]);
        }
        return unsupported([`${op} has no place on a slide rule.`]);
      }

      default:
        return unsupported(['That cannot be planned.']);
    }
  }

  /**
   * Compile expression text into an animation plan.
   *
   * @param {string} text user typed expression
   * @param {{axisPx:number, decades:number}} rule geometry
   * @returns {object} a plan; always has `supported`, `steps`, `notes`
   */
  function plan(text, rule) {
    let ast;
    try {
      ast = parse(text);
    } catch (err) {
      if (err instanceof ParseError) {
        return unsupported([err.message], { error: err });
      }
      throw err;
    }

    let result;
    try {
      result = evaluate(ast);
    } catch (err) {
      if (err instanceof ParseError) {
        return unsupported([err.message], { error: err });
      }
      throw err;
    }

    // The default geometry is the instrument's own: one decade, and the axis the
    // graduated length is measured at in rule units. A caller that passes its own
    // `rule` -- the page does -- overrides both.
    const g = geometry(rule || { axisPx: 1544, decades: 1 });
    const out = planNode(g, ast);

    // Fill in what every plan reports, using the true arithmetic result so the
    // UI can always show what the answer is even when the rule cannot show it.
    out.text = text;
    out.ast = ast;
    if (out.result === null || out.result === undefined) out.result = result;

    if (out.supported && out.reading !== null && Number.isFinite(out.reading)) {
      out.error = out.result !== 0
        ? Math.abs((out.reading - out.result) / out.result) * 100
        : 0;
    }
    return out;
  }

  return { plan };
});