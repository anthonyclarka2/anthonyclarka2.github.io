'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const {
  createDiagram,
} = require('../../src/tools/slide-rule/tutorial/tutorial.js');

test('guided steps restore exact C/D alignment after manual adjustment', () => {
  const multiply = createDiagram('multiply');
  const overflow = createDiagram('overflow');
  multiply.move(1);
  assert.deepEqual(multiply.readings(), { C: 1, D: 2 });
  multiply.move(1);
  assert.deepEqual(multiply.readings(), { C: 3, D: 6 });

  multiply.adjust('cursor', 320);
  assert.deepEqual(multiply.readings(), { C: 5, D: 10 });
  assert.deepEqual(overflow.readings(), { C: 1, D: 1 });

  multiply.move(-1);
  multiply.move(1);
  assert.deepEqual(multiply.readings(), { C: 3, D: 6 });
  multiply.reset();
  assert.deepEqual(multiply.readings(), { C: 1, D: 1 });
});

test('the right index keeps an otherwise off-scale product on D', () => {
  const diagram = createDiagram('overflow');
  diagram.move(1);
  assert.deepEqual(diagram.readings(), { C: 3, D: null });
  diagram.move(1);
  assert.deepEqual(diagram.readings(), { C: 10, D: 4 });
  diagram.move(1);
  assert.deepEqual(diagram.readings(), { C: 3, D: 1.2 });
});

test('the remaining worked readings agree with the instrument geometry', () => {
  for (const [name, steps, readings] of [
    ['divide', 3, { C: 1, D: 4 }],
    ['square', 1, { A: 16, D: 4 }],
    ['sine', 2, { S: 30, D: 5 }],
  ]) {
    const diagram = createDiagram(name);
    for (let index = 0; index < steps; index++) diagram.move(1);
    assert.deepEqual(diagram.readings(), readings);
  }
  const tour = createDiagram('tour');
  tour.move(1);
  assert.match(tour.drawing().content, />CF</);
  tour.move(1);
  assert.match(tour.drawing().content, />SRT</);
  tour.reset();
  assert.match(tour.drawing().content, />CF</);
});
