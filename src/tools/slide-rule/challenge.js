/**
 * Bench Challenge definitions and reading evaluator for the K&E 4181-3.
 *
 * Pure data + arithmetic with zero DOM dependencies so it can be unit-tested
 * directly in Node.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.SlideRuleChallenge = factory();
})(typeof self !== 'undefined' ? self : globalThis, function () {
  'use strict';

  const CHALLENGES = [
    {
      id: 'mul',
      title: 'Multiply two numbers',
      expr: '2.5 * 3.7',
      face: 'front',
      readScale: 'D',
      targetReading: 9.25,
      displayAnswer: '9.25',
      requiresSlide: true,
      prompt: 'Slide C\'s left index (1) to 3.7 on D, then drag the cursor hairline to 2.5 on C.',
      hint: 'First drag the middle sliding bar so C\'s 1 sits over 3.7 on D, then drag the cursor glass right to 2.5 on C.',
    },
    {
      id: 'wrap',
      title: 'Right-hand index wrap',
      expr: '8 * 9',
      face: 'front',
      readScale: 'D',
      targetReading: 7.2,
      displayAnswer: '72 (read 7.2 on D)',
      requiresSlide: true,
      prompt: '8 × 9 passes 10. Slide C\'s right-hand index (1) left to 9 on D, then move the cursor to 8 on C.',
      hint: 'Drag the slide LEFT until C\'s right-hand 1 lines up with 9 on D, then place the cursor on 8 on C.',
    },
    {
      id: 'div',
      title: 'Divide on C and D',
      expr: '144 / 12',
      face: 'front',
      readScale: 'D',
      targetReading: 1.2,
      displayAnswer: '12 (read 1.2 on D)',
      requiresSlide: true,
      prompt: 'Place the cursor on 1.44 on D, slide 1.2 on C under it, then move the cursor to C\'s left index (1).',
      hint: 'With 1.2 on C aligned under 1.44 on D, C\'s left index (1) sits right above 1.2 on D.',
    },
    {
      id: 'cube',
      title: 'Cube on the back face',
      expr: '7 ^ 3',
      face: 'back',
      readScale: 'K',
      targetReading: 343,
      displayAnswer: '343 on K',
      requiresSlide: false,
      prompt: 'Switch to the Back face and drag the cursor to 7 on D to read 7³ on K.',
      hint: 'Click Back in Overview, leave the slide at home (0), and drag the cursor to 7 on D.',
    },
    {
      id: 'ln',
      title: 'Natural log via LL3',
      expr: 'ln(20)',
      face: 'front',
      readScale: 'D',
      targetReading: Math.log(20),
      displayAnswer: '≈ 3.00 on D',
      requiresSlide: false,
      prompt: 'Drag the cursor to 20 on LL3 and read ln(20) directly on D.',
      hint: 'Leave the slide at home and drag the cursor to the 20 graduation on LL3 (just below D); D reads just under 3.',
    },
  ];

  function evaluateChallenge(challenge, g, state) {
    if (!challenge || !g || !state) {
      return { status: 'miss', passed: false, message: 'No challenge loaded.' };
    }
    if (state.face !== challenge.face) {
      return {
        status: 'wrong-face',
        passed: false,
        message: `Switch to the ${challenge.face === 'back' ? 'Back' : 'Front'} face for this challenge.`,
      };
    }

    const slide = state.slide || 0;
    const cursor = state.cursor || 0;
    const actual = g.read(challenge.readScale, cursor, slide);
    const errPct = (Math.abs(actual - challenge.targetReading) / Math.abs(challenge.targetReading)) * 100;

    if (challenge.requiresSlide && Math.abs(slide) < 5) {
      return {
        status: 'miss',
        passed: false,
        reading: actual,
        errPct,
        message: 'Move the middle slide first before reading under the hairline.',
      };
    }

    if (errPct <= 1.2) {
      return {
        status: 'pass',
        passed: true,
        reading: actual,
        errPct,
        message: `Spot on! Hairline reads ${Number(actual.toPrecision(4))} on ${challenge.readScale} (${errPct.toFixed(2)}% off; answer: ${challenge.displayAnswer}).`,
      };
    }

    if (errPct <= 4.0) {
      return {
        status: 'close',
        passed: false,
        reading: actual,
        errPct,
        message: `Close — hairline reads ${Number(actual.toPrecision(4))} on ${challenge.readScale} (${errPct.toFixed(1)}% off). Nudge the hairline a bit finer.`,
      };
    }

    return {
      status: 'miss',
      passed: false,
      reading: actual,
      errPct,
      message: `Hairline currently reads ${Number(actual.toPrecision(4))} on ${challenge.readScale}. ${challenge.hint}`,
    };
  }

  return { CHALLENGES, evaluateChallenge };
});
