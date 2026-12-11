'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const {
  createDiagram,
  createPartsDiagram,
} = require('../../src/tools/slide-rule/tutorial/tutorial.js');

test('the parts diagram points short arrows at six parts, three above and three below', () => {
  const { features, height } = createPartsDiagram();
  assert.equal(features.length, 6);
  assert.equal(features.filter((feature) => feature.side === 'above').length, 3);
  for (const feature of features) {
    const base = feature.side === 'above' ? 3 : height - 3;
    assert.ok(
      Math.abs(feature.tip[1] - base) <= 60,
      `${feature.id} arrow is longer than 60 units`
    );
  }
});

test('the parts diagram draws its arrows at the parts they name', () => {
  const { features } = createPartsDiagram();
  const byId = Object.fromEntries(features.map((feature) => [feature.id, feature]));
  assert.deepEqual(byId.slide.part, 'slide');
  assert.deepEqual(byId.hairline.part, 'cursor');
  assert.ok(byId.slide.tip[0] >= 120 && byId.slide.tip[0] <= 860);
  assert.ok([56, 92].includes(byId.slide.tip[1]), 'slide arrow must touch a slide edge');
  assert.ok([56, 92].includes(byId.index.tip[1]), 'index arrow must touch a slide edge');
  assert.equal(byId.index.part, 'slide');
  assert.equal(byId.cursor.tip[1], 20, 'cursor arrow must touch the glass top');
});

test('moving the slide or cursor keeps every label inside the diagram', () => {
  const { features, width, limits } = createPartsDiagram();
  for (const feature of features.filter((item) => item.part)) {
    for (const offset of limits[feature.part]) {
      const x = feature.tip[0] + offset;
      assert.ok(x >= 0 && x <= width, `${feature.id} leaves the diagram at ${offset}`);
    }
  }
});

test('the slide and cursor are drawn as draggable groups', () => {
  const { content } = createPartsDiagram();
  assert.match(content, /data-drag="slide"/);
  assert.match(content, /data-drag="cursor"/);
});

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
