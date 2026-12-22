'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { createMarkdownEngine } = require('../_lib/markdown-engine.js');
const {
  createDiagram,
  names,
} = require('../tools/slide-rule/tutorial/tutorial.js');

module.exports = () => {
  const source = fs.readFileSync(
    path.join(__dirname, '../tools/slide-rule/tutorial/lessons.md'),
    'utf8'
  );
  const [intro, ...sections] = source.trim().split(/(?=^## )/m);
  const markdown = createMarkdownEngine();
  if (sections.length !== names.length)
    throw new Error('Every tutorial lesson needs a diagram');

  return {
    source,
    title: intro.split('\n')[0].slice(2),
    description: 'Seven worked lessons on the K&E 4181-3 slide rule.',
    intro: markdown.render(intro),
    lessons: sections.map((section, index) => {
      const name = names[index];
      const diagram = createDiagram(name);
      const steps = markdown
        .parse(section, {})
        .filter((token) => token.type === 'list_item_open');
      if (steps.length !== diagram.count)
        throw new Error(`Step count disagrees for ${name}`);
      return {
        name,
        title: section.split('\n')[0].slice(3),
        slide: diagram.hasSlide,
        html: markdown.render(section),
        drawing: diagram.drawing(),
      };
    }),
  };
};
