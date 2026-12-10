'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const { CHALLENGES, evaluateChallenge } = require('../../src/tools/slide-rule/challenge.js');
const { geometry } = require('../../src/tools/slide-rule/geometry.js');
const rule669 = require('../../src/tools/slide-rule/rule669.js');

const g = geometry({ axisPx: rule669.AXIS_W, decades: 1 });

test('CHALLENGES exposes 5 distinct bench challenges', () => {
  assert.equal(CHALLENGES.length, 5);
  assert.deepEqual(CHALLENGES.map((c) => c.id), ['mul', 'wrap', 'div', 'cube', 'ln']);
});

test('evaluateChallenge checks face, slide requirement, pass, close, and miss states', () => {
  const mul = CHALLENGES[0];
  const wrongFace = evaluateChallenge(mul, g, { face: 'back', slide: 100, cursor: 500 });
  assert.equal(wrongFace.status, 'wrong-face');
  assert.equal(wrongFace.passed, false);

  const unmoved = evaluateChallenge(mul, g, { face: 'front', slide: 0, cursor: g.posOf('D', 9.25) });
  assert.equal(unmoved.status, 'miss');
  assert.equal(unmoved.passed, false);
  assert.match(unmoved.message, /Move the middle slide/);

  const exact = evaluateChallenge(mul, g, {
    face: 'front',
    slide: g.posOf('D', 3.7),
    cursor: g.posOf('D', 9.25),
  });
  assert.equal(exact.status, 'pass');
  assert.equal(exact.passed, true);

  const close = evaluateChallenge(mul, g, {
    face: 'front',
    slide: g.posOf('D', 3.7),
    cursor: g.posOf('D', 9.45),
  });
  assert.equal(close.status, 'close');
  assert.equal(close.passed, false);

  const miss = evaluateChallenge(mul, g, {
    face: 'front',
    slide: g.posOf('D', 3.7),
    cursor: g.posOf('D', 4.0),
  });
  assert.equal(miss.status, 'miss');
  assert.equal(miss.passed, false);
});

test('evaluateChallenge passes wrap, div, cube, and ln at their target alignments', () => {
  const wrap = CHALLENGES[1];
  assert.equal(evaluateChallenge(wrap, g, {
    face: 'front',
    slide: g.posOf('D', 9) - g.axisPx,
    cursor: g.posOf('D', 7.2),
  }).passed, true);

  const div = CHALLENGES[2];
  assert.equal(evaluateChallenge(div, g, {
    face: 'front',
    slide: g.posOf('D', 1.44) - g.posOf('C', 1.2),
    cursor: g.posOf('D', 1.2),
  }).passed, true);

  const cube = CHALLENGES[3];
  assert.equal(evaluateChallenge(cube, g, {
    face: 'back',
    slide: 0,
    cursor: g.posOf('D', 7),
  }).passed, true);

  const ln = CHALLENGES[4];
  assert.equal(evaluateChallenge(ln, g, {
    face: 'front',
    slide: 0,
    cursor: g.posOf('LL3', 20),
  }).passed, true);
});
