'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const {
  createDiagram,
  createPartsDiagram,
  layoutOverviewLabels,
} = require('../../src/tools/slide-rule/tutorial/tutorial.js');

test('every part has a short arrow that lands on the edge it names', () => {
  const { features, geometry, height } = createPartsDiagram();
  const landing = {
    stock: geometry.stockTop,
    slide: geometry.slideTop,
    index: geometry.slideTop,
    cursor: geometry.glassTop,
    hairline: geometry.glassBottom,
    scales: geometry.lowerBottom,
  };
  assert.equal(features.length, 6);
  for (const feature of features) {
    const base = feature.side === 'above' ? 3 : height - 3;
    const length = Math.abs(feature.tip[1] - base);
    assert.ok(length >= 10 && length <= 60, `${feature.id} arrow is ${length} units`);
    assert.equal(feature.tip[1], landing[feature.id], `${feature.id} arrow misses its part`);
  }
});

test('the cursor arrow and the hairline arrow do not share an axis', () => {
  const { features } = createPartsDiagram();
  const x = (id) => features.find((feature) => feature.id === id).tip[0];
  assert.ok(Math.abs(x('cursor') - x('hairline')) >= 10);
});

test('every label highlights the part it names', () => {
  const { content } = createPartsDiagram();
  for (const id of ['stock', 'slide', 'scales', 'cursor', 'hairline', 'index']) {
    assert.ok(content.includes(`data-highlight="${id}"`), `${id} has no highlight target`);
  }
});

test('the rule carries C and D with the numerals from the first lesson', () => {
  const { content } = createPartsDiagram();
  assert.ok(content.includes('>C</text>'));
  assert.ok(content.includes('>D</text>'));
  for (const numeral of ['1', '1.2', '2', '3', '4', '5', '6', '7', '8']) {
    assert.ok(content.includes(`>${numeral}</text>`), `missing numeral ${numeral}`);
  }
  assert.equal((content.match(/class="tutorial-overview-numeral"/g) || []).length, 20);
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

test('overview labels do not stagger at home and stagger when colliding', () => {
  const { features } = createPartsDiagram();
  const atHome = layoutOverviewLabels(features, { slide: 0, cursor: 0 });
  for (const item of atHome) {
    assert.equal(item.staggered, false, `${item.id} should not stagger at home`);
  }

  // Cursor moved to far right puts Cursor near Index above the slide.
  const farRight = layoutOverviewLabels(features, { slide: 0, cursor: 360 });
  const above = farRight.filter((item) => item.side === 'above');
  const colliding = above.filter(
    (item) => item.id === 'cursor' || item.id === 'index'
  );
  assert.equal(colliding.length, 2);
  assert.notEqual(
    colliding[0].staggered,
    colliding[1].staggered,
    'cursor and index must sit on different tiers when close'
  );

  // Slide moved left brings Slide/Index near Stock/Cursor.
  const slideLeft = layoutOverviewLabels(features, { slide: -140, cursor: 0 });
  const aboveLeft = slideLeft.filter((item) => item.side === 'above').sort((a, b) => a.x - b.x);
  for (let i = 1; i < aboveLeft.length; i++) {
    if (aboveLeft[i].x - aboveLeft[i - 1].x < 115) {
      assert.ok(
        aboveLeft[i].staggered || aboveLeft[i - 1].staggered,
        `${aboveLeft[i - 1].id} and ${aboveLeft[i].id} overlap on the same tier`
      );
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
