'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { createMarkdownEngine } = require('../_lib/markdown-engine.js');
const {
  createDiagram,
  createPartsDiagram,
  names,
} = require('../tools/slide-rule/tutorial/tutorial.js');

module.exports = () => {
  const source = fs.readFileSync(
    path.join(__dirname, '../tools/slide-rule/tutorial/lessons.md'),
    'utf8'
  );
  const [introSource, overviewSource, ...groupSources] = source
    .trim()
    .split(/(?=^## )/m);
  const markdown = createMarkdownEngine();
  const described = new Map(
    [...overviewSource.matchAll(/^- \*\*(.+?):\*\* (.+)$/gm)].map(
      ([, label, description]) => [
        label.toLowerCase(),
        { label, description },
      ]
    )
  );
  const partsDrawing = createPartsDiagram();
  if (described.size !== partsDrawing.features.length)
    throw new Error('Every slide-rule part needs a description');
  const features = partsDrawing.features.map((feature) => {
    const text = described.get(feature.id);
    if (!text) throw new Error(`Missing description for ${feature.id}`);
    return { ...feature, ...text };
  });

  let lessonIndex = 0;
  const groups = groupSources.map((groupSource) => {
    const [heading, ...sections] = groupSource
      .trim()
      .split(/(?=^### )/m);
    const title = heading.match(/^## (.+)$/m)?.[1];
    if (!title) throw new Error('Every tutorial group needs a heading');

    return {
      id: title.toLowerCase(),
      title,
      lessons: sections.map((section) => {
        const name = names[lessonIndex];
        lessonIndex += 1;
        if (!name) throw new Error('Every tutorial lesson needs a diagram');
        const diagram = createDiagram(name);
        const steps = markdown
          .parse(section, {})
          .filter((token) => token.type === 'list_item_open');
        if (steps.length !== diagram.count)
          throw new Error(`Step count disagrees for ${name}`);

        return {
          name,
          title: section.split('\n')[0].slice(4),
          slide: diagram.hasSlide,
          html: markdown.render(section),
          drawing: diagram.drawing(),
        };
      }),
    };
  });
  if (lessonIndex !== names.length)
    throw new Error('Every tutorial diagram needs a lesson');

  return {
    source,
    title: introSource.split('\n')[0].slice(2),
    description:
      'A labeled diagram and seven worked lessons on the K&E 4181-3 slide rule.',
    intro: markdown.render(introSource),
    overview: markdown.render(
      overviewSource.replace(/^- \*\*.+?:\*\* .+$/gm, '').trim()
    ),
    partsDrawing: { ...partsDrawing, features },
    groups,
  };
};
