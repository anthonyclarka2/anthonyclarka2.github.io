'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const { createTween, createTimeline, createBeatTimeline, easeInOut, positionAt } = require('../../src/tools/slide-rule/tween.js');

const close = (actual, expected, what) =>
  assert.ok(Math.abs(actual - expected) < 1e-9,
    `${what}: expected ${expected}, got ${actual}`);

/* -------------------------------------------------------------- easing */

test('easing starts at zero and ends at one', () => {
  close(easeInOut(0), 0, 'ease at 0');
  close(easeInOut(1), 1, 'ease at 1');
});

test('easing is monotonic, so the slide never reverses mid-move', () => {
  let previous = -Infinity;
  for (let i = 0; i <= 100; i++) {
    const v = easeInOut(i / 100);
    assert.ok(v >= previous, `easing went backwards at ${i / 100}`);
    previous = v;
  }
});

test('easing stays within the unit interval', () => {
  for (let i = 0; i <= 100; i++) {
    const v = easeInOut(i / 100);
    assert.ok(v >= 0 && v <= 1, `easing escaped [0,1] at ${i / 100}: ${v}`);
  }
});

/* ------------------------------------------------------------ positions */

test('position before any step sits at home', () => {
  const steps = [
    { target: 'slide', to: 100 },
    { target: 'cursor', to: 250 },
  ];
  const p = positionAt(steps, 0);
  assert.equal(p.slide, 0, 'slide starts home');
  assert.equal(p.cursor, 0, 'cursor starts home');
});

test('position advances through each step in turn', () => {
  const steps = [
    { target: 'slide', to: 100 },
    { target: 'cursor', to: 250 },
    { target: 'cursor', to: 400 },
  ];
  assert.equal(positionAt(steps, 1).slide, 100, 'slide moved');
  assert.equal(positionAt(steps, 1).cursor, 0, 'cursor not yet moved');
  assert.equal(positionAt(steps, 2).cursor, 250, 'cursor first move');
  assert.equal(positionAt(steps, 3).cursor, 400, 'cursor second move');
});

test('a step only moves the target it names', () => {
  const steps = [
    { target: 'slide', to: 100 },
    { target: 'cursor', to: 250 },
  ];
  const p = positionAt(steps, 2);
  assert.equal(p.slide, 100, 'slide held');
  assert.equal(p.cursor, 250, 'cursor moved');
});

test('an unbounded progress past the end holds the final position', () => {
  const steps = [{ target: 'slide', to: 100 }];
  assert.equal(positionAt(steps, 99).slide, 100, 'clamps at the end');
});

test('the final position survives a target that moves more than once', () => {
  // The cursor moves three times. At and past the end it must sit at the LAST
  // value, not fall back to the first.
  const steps = [
    { target: 'cursor', to: 100 },
    { target: 'slide', to: 50 },
    { target: 'cursor', to: 400 },
    { target: 'cursor', to: 275 },
  ];
  const end = positionAt(steps, steps.length);
  assert.equal(end.cursor, 275, 'holds the last cursor position');
  assert.equal(end.slide, 50, 'holds the last slide position');
  assert.equal(positionAt(steps, 99).cursor, 275, 'clamps there too');
});

test('a tween interpolates smoothly between two steps', () => {
  const steps = [
    { target: 'slide', to: 0 },
    { target: 'slide', to: 400 },
  ];
  const t = createTween({ steps, duration: 1000 });
  // These two steps are genuinely different moves (to 0, then to 400), so
  // nothing collapses and the tween runs for two step durations.
  assert.equal(t.steps.length, 2, 'two real moves');
  close(t.stateAt(0).slide, 0, 'start');
  close(t.stateAt(2000).slide, 400, 'end');
  const mid = t.stateAt(1500).slide;
  assert.ok(mid > 0 && mid < 400, `interpolates, got ${mid}`);
});

test('progress is measured in steps reached, so it ends at the step count', () => {
  const t = createTween({ steps: [{ target: 'slide', to: 100 }], duration: 500 });
  close(t.progressAt(0), 0, 'at the start');
  close(t.progressAt(250), 0.5, 'halfway');
  close(t.progressAt(500), 1, 'at the end, one step');
  close(t.progressAt(9999), 1, 'past the end clamps');
  close(t.progressAt(-50), 0, 'before the start clamps');
});

test('a two step tween reaches both steps by the end of its duration', () => {
  // Scaling elapsed time to a progress of 1 would stop after the first step and
  // leave the rule parked short of where it ends.
  const t = createTween({
    steps: [{ target: 'slide', to: 0 }, { target: 'slide', to: 400 }],
    duration: 1000,
  });
  close(t.progressAt(2000), t.steps.length, 'progress reaches the step count');
  close(t.stateAt(2000).slide, 400, 'ends at the final position');
  // At exactly one step's worth of time, step 0 has settled and step 1 has not
  // begun, so the slide is at 0 rather than mid-travel.
  close(t.stateAt(1000).slide, 0, 'a settled step boundary, not a tween');
  close(t.stateAt(1500).slide, 200, 'midway through the second step');
});

test('a tween agrees with a plain replay of its steps at every boundary', () => {
  // The one invariant the animation depends on. Replaying completed steps in
  // order has no off-by-one ambiguity, so this catches any drift between the
  // interpolation and the plain cases.
  const steps = [
    { target: 'slide', to: 120 },
    { target: 'cursor', to: 300 },
    { target: 'cursor', to: 475 },
    { target: 'slide', to: 60 },
  ];
  const replay = (progress) => {
    let slide = 0;
    let cursor = 0;
    const done = Math.min(Math.floor(progress), steps.length);
    for (let i = 0; i < done; i++) {
      if (steps[i].target === 'slide') slide = steps[i].to;
      else cursor = steps[i].to;
    }
    return { slide, cursor };
  };

  for (let p = 0; p <= steps.length; p++) {
    const got = positionAt(steps, p);
    const want = replay(p);
    assert.deepEqual(got, want, `progress ${p}`);
  }
});

test('a mid-move position lies strictly between where it was and where it lands', () => {
  const steps = [
    { target: 'slide', to: 0 },
    { target: 'slide', to: 400 },
  ];
  let previous = -Infinity;
  for (let p = 1.05; p < 2; p += 0.05) {
    const v = positionAt(steps, p).slide;
    assert.ok(v >= previous, `slide moved backwards at ${p}: ${v} < ${previous}`);
    previous = v;
  }
  assert.ok(previous > 0, 'it actually moved');
});

test('a zero duration tween completes instantly', () => {
  // Reduced motion sets the duration to zero, and a tween that never advances
  // would leave the animation stuck on its first frame forever.
  const t = createTween({ steps: [{ target: 'slide', to: 300 }], duration: 0 });
  close(t.valueAt(0), 300, 'jumps straight to the end');
});

test('an empty step list is handled without dividing by zero', () => {
  const t = createTween({ steps: [], duration: 100 });
  assert.ok(Number.isFinite(t.valueAt(50)), 'produces a finite position');
});

/* --------------------------------------------------------------- timeline */

test('createTimeline computes stepTimes, tick fractions, and totalWallMs with pauses', () => {
  const tl = createTimeline({
    physSteps: 3,
    readSteps: 3,
    stepMs: 1350,
    readMs: 825,
    pauseMs: 500,
  });
  assert.equal(tl.totalSteps, 6);
  assert.deepEqual(tl.stepTimes, [0, 1350, 2700, 4050, 4875, 5700, 6525]);
  assert.equal(tl.motionTotalMs, 6525);
  // 5 interior ticks (indices 1..5) * 500ms = 2500ms of pauses.
  assert.equal(tl.totalWallMs, 6525 + 2500);
  assert.equal(tl.ticks.length, 7);
  close(tl.ticks[0].fraction, 0, 'tick 0');
  close(tl.ticks[6].fraction, 1, 'tick 6');
  assert.equal(tl.ticks[3].kind, 'move');
  assert.equal(tl.ticks[4].kind, 'read');
});

test('motionAt pauses for 500ms on every interior step tick', () => {
  const tl = createTimeline({
    physSteps: 2,
    readSteps: 2,
    stepMs: 1350,
    readMs: 825,
    pauseMs: 500,
  });
  // First step moves 0..1350, then pauses 1350..1850 at motionMs = 1350.
  close(tl.motionAt(675), 675, 'mid first move');
  close(tl.motionAt(1350), 1350, 'arrives at tick 1');
  assert.equal(tl.isPausedAt(1500), true, 'paused on tick 1');
  close(tl.motionAt(1600), 1350, 'holds still during pause');
  close(tl.motionAt(1850), 1350, 'end of pause on tick 1');
  // Second step moves 1850..3200 -> motionMs 1350..2700.
  close(tl.motionAt(2000), 1500, 'advances 1:1 after pause');
  close(tl.motionAt(3200), 2700, 'arrives at tick 2');
  assert.equal(tl.isPausedAt(3400), true, 'paused on tick 2');
  // Final tick (tick 4) has no trailing pause.
  assert.equal(tl.isPausedAt(tl.totalWallMs), false);
  close(tl.motionAt(tl.totalWallMs), tl.motionTotalMs, 'ends at motionTotalMs');
});

test('revealedAt increments at reading ticks and absorbs scrub rounding', () => {
  const tl = createTimeline({
    physSteps: 3,
    readSteps: 3,
    stepMs: 1350,
    readMs: 825,
    pauseMs: 500,
  });
  assert.equal(tl.revealedAt(0), 0);
  assert.equal(tl.revealedAt(4050), 0, 'at physical end, before reading step 1');
  assert.equal(tl.revealedAt(4052), 0, 'absorbs +2ms scrub rounding at step 3');
  assert.equal(tl.revealedAt(4873), 1, 'absorbs -2ms scrub rounding at step 4');
  assert.equal(tl.revealedAt(4875), 1, 'at reading step 1');
  assert.equal(tl.revealedAt(5700), 2, 'at reading step 2');
  assert.equal(tl.revealedAt(6525), 3, 'at reading step 3');
});

test('wallForMotion inverts motionAt at every step boundary', () => {
  const tl = createTimeline({
    physSteps: 3,
    readSteps: 3,
    stepMs: 1350,
    readMs: 825,
    pauseMs: 500,
  });
  for (const tick of tl.ticks) {
    const w = tl.wallForMotion(tick.motionMs);
    close(tl.motionAt(w), tick.motionMs, `round-trip tick ${tick.index}`);
  }
});

test('zero-duration reduced-motion timeline completes instantly', () => {
  const tl = createTimeline({
    physSteps: 3,
    readSteps: 3,
    stepMs: 0,
    readMs: 0,
    pauseMs: 0,
  });
  assert.equal(tl.totalWallMs, 0);
  assert.equal(tl.motionTotalMs, 0);
  assert.equal(tl.revealedAt(0), 3);
});

/* ----------------------------------------------------------- beat timeline */

test('createBeatTimeline computes stepTimes, pauses, and wallForMotion round-trip', () => {
  const beats = [
    { major: 0, minor: false, kind: 'scales', durationMs: 1200, slide: 0, cursor: 0, focusX: 0, focusY: 100, focusOn: false, zoomMode: 'overview', introScales: ['C', 'D'], answerScale: null, marks: [], label: 'Intro' },
    { major: 1, minor: true, kind: 'mark', durationMs: 800, slide: 0, cursor: 0, focusX: 0, focusY: 90, focusOn: true, zoomMode: 'close', introScales: [], answerScale: null, marks: [{ rowName: 'C', x: 0, printed: true }], label: 'C 1' },
    { major: 1, minor: false, kind: 'move', durationMs: 900, slide: 400, cursor: 0, focusX: 400, focusY: 100, focusOn: true, zoomMode: 'close', introScales: [], answerScale: null, marks: [{ rowName: 'D', x: 400, printed: false }], label: 'D 3.7' },
  ];
  const bt = createBeatTimeline(beats, { pauseMs: 500 });
  assert.equal(bt.totalSteps, 3);
  assert.deepEqual(bt.stepTimes, [0, 1200, 2000, 2900]);
  assert.equal(bt.motionTotalMs, 2900);
  // 2 interior ticks * 500ms = 1000ms pause
  assert.equal(bt.totalWallMs, 3900);
  assert.equal(bt.isPausedAt(1400), true);
  assert.equal(bt.isPausedAt(2700), true);
  assert.equal(bt.isPausedAt(3900), false);

  for (const tick of bt.ticks) {
    const w = bt.wallForMotion(tick.motionMs);
    close(bt.motionAt(w), tick.motionMs, `beat tick ${tick.index}`);
  }
});

test('createBeatTimeline stateAt interpolates smoothly and avoids focus fly-in', () => {
  const beats = [
    { major: 0, minor: false, kind: 'scales', durationMs: 1000, slide: 0, cursor: 0, focusX: 0, focusY: 100, focusOn: false, zoomMode: 'overview', introScales: ['C', 'D'], answerScale: null, marks: [], label: 'Intro' },
    { major: 1, minor: false, kind: 'move', durationMs: 1000, slide: 400, cursor: 200, focusX: 600, focusY: 80, focusOn: true, zoomMode: 'close', introScales: [], answerScale: null, marks: [{ rowName: 'D', x: 400, printed: false }], label: 'Move' },
  ];
  const bt = createBeatTimeline(beats, { pauseMs: 500 });

  const s0 = bt.stateAt(0);
  assert.equal(s0.focusOn, false);
  assert.equal(s0.zoomBlend, 0);

  // Mid-beat 1: focusOn turns on from false, so focusX/focusY jump to target instead of flying in from (0, 100).
  const mid = bt.stateAt(1500);
  close(mid.slide, 200, 'mid slide');
  close(mid.cursor, 100, 'mid cursor');
  close(mid.focusX, 600, 'focusX starts at target when turning on');
  close(mid.focusY, 80, 'focusY starts at target when turning on');
  assert.equal(mid.focusOn, true);

  const end = bt.stateAt(2000);
  close(end.slide, 400, 'end slide');
  close(end.cursor, 200, 'end cursor');
  assert.equal(end.zoomBlend, 1);
});

test('createBeatTimeline with scale=0 completes instantly for reduced motion', () => {
  const beats = [
    { major: 0, minor: false, kind: 'scales', durationMs: 1200, slide: 0, cursor: 0, focusX: 0, focusY: 100, focusOn: false, zoomMode: 'overview', introScales: ['C', 'D'], answerScale: null, marks: [], label: 'Intro' },
    { major: 1, minor: false, kind: 'read', durationMs: 850, slide: 400, cursor: 600, focusX: 600, focusY: 100, focusOn: true, zoomMode: 'close', introScales: [], answerScale: 'D', marks: [{ rowName: 'D', x: 600, printed: false }], label: 'Read' },
  ];
  const bt = createBeatTimeline(beats, { pauseMs: 500, scale: 0 });
  assert.equal(bt.totalWallMs, 0);
  assert.equal(bt.motionTotalMs, 0);
  const st = bt.stateAt(0);
  close(st.slide, 400, 'instant final slide');
  close(st.cursor, 600, 'instant final cursor');
  assert.equal(st.answerScale, 'D');
});