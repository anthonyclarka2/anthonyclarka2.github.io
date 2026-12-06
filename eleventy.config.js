'use strict';

const {
  renderLandingMarkdown,
  renderProjectsIndexMarkdown,
  renderMultiOutputMarkdown,
  renderToolMarkdown,
  renderLlmsTxt,
  renderLlmsFullTxt,
} = require('./src/_lib/markdown.js');
const { buildDocNavigation } = require('./src/_lib/docs-nav.js');

function sortByOrder(items) {
  return (items || []).slice().sort((a, b) => {
    const orderDiff = (a.data.order ?? 999) - (b.data.order ?? 999);
    if (orderDiff !== 0) {
      return orderDiff;
    }
    return String(a.data.title || '').localeCompare(String(b.data.title || ''));
  });
}

function buildStructuredLlmsTxt(site, landing, tools, collections) {
  const projects = sortByOrder(collections.projects);
  const docs = sortByOrder(collections.docs);
  const articles = sortByOrder(collections.articles);

  const sections = [
    {
      heading: 'Home',
      entries: [
        {
          title: landing.about.name,
          path: '/index.html.md',
          description: landing.description,
        },
      ],
    },
    {
      heading: 'Projects',
      entries: [
        {
          title: 'Open Source Projects',
          path: '/projects/index.html.md',
          description: `Public open source projects by ${site.author}.`,
        },
        ...projects.map((item) => ({
          title: item.data.title,
          path: `${item.data.basePath}index.html.md`,
          description: item.data.description,
        })),
      ],
    },
    {
      heading: 'Documentation',
      entries: docs.map((item) => ({
        title: `${item.data.docProjectTitle}: ${item.data.title}`,
        path: `${item.data.basePath}index.html.md`,
        description: item.data.description,
      })),
    },
    {
      heading: 'Articles',
      entries: articles.map((item) => ({
        title: item.data.title,
        path: `${item.data.basePath}index.html.md`,
        description: item.data.description,
      })),
    },
    {
      heading: 'Tools',
      entries: [
        {
          title: tools.telescopeCalculator.title,
          path: '/telescope-calculator/index.html.md',
          description: tools.telescopeCalculator.description,
        },
      ],
    },
  ];

  return renderLlmsTxt(site, sections);
}

function buildStructuredLlmsFullTxt(site, landing, tools, collections) {
  const projects = sortByOrder(collections.projects);
  const docs = sortByOrder(collections.docs);
  const articles = sortByOrder(collections.articles);

  const sections = [
    renderLandingMarkdown(landing, site, projects),
    renderProjectsIndexMarkdown(projects, site),
    ...projects.map((item) => renderMultiOutputMarkdown(item, site)),
    ...docs.map((item) => renderMultiOutputMarkdown(item, site)),
    ...articles.map((item) => renderMultiOutputMarkdown(item, site)),
    renderToolMarkdown(tools.telescopeCalculator, site),
  ];

  return renderLlmsFullTxt(site, sections);
}

module.exports = function (eleventyConfig) {
  // Explicit allowlist passthrough keeps source files, drafts, and manifests out of _site/.
  eleventyConfig.addPassthroughCopy({ 'src/static/CNAME': 'CNAME' });
  eleventyConfig.addPassthroughCopy({
    'src/static/.well-known/site.standard.publication': '.well-known/site.standard.publication',
  });
  eleventyConfig.addPassthroughCopy({ 'src/assets': 'assets' });
  eleventyConfig.addPassthroughCopy({
    'src/tools/telescope-calculator/calc.css': 'telescope-calculator/calc.css',
  });
  eleventyConfig.addPassthroughCopy({
    'src/tools/telescope-calculator/calc.js': 'telescope-calculator/calc.js',
  });

  eleventyConfig.addCollection('multiOutputPages', (collectionApi) => {
    const items = [
      ...collectionApi.getFilteredByTag('projects'),
      ...collectionApi.getFilteredByTag('docs'),
      ...collectionApi.getFilteredByTag('articles'),
    ];
    return items.filter((item) => item && item.data && item.data.draft !== true && item.data.basePath);
  });

  eleventyConfig.addFilter('sortByOrder', sortByOrder);
  eleventyConfig.addFilter('docNav', (docsCollection, page) => {
    const currentItem = (docsCollection || []).find((entry) => entry.page && page && entry.page.inputPath === page.inputPath);
    return buildDocNavigation(docsCollection, currentItem || { data: {} });
  });
  eleventyConfig.addFilter('accessibleHtml', (html) => String(html || ''));

  eleventyConfig.addNunjucksGlobal('landingMarkdown', renderLandingMarkdown);
  eleventyConfig.addNunjucksGlobal('projectsIndexMarkdown', renderProjectsIndexMarkdown);
  eleventyConfig.addNunjucksGlobal('multiOutputMarkdown', renderMultiOutputMarkdown);
  eleventyConfig.addNunjucksGlobal('toolMarkdown', renderToolMarkdown);
  eleventyConfig.addNunjucksGlobal('llmsTxt', renderLlmsTxt);
  eleventyConfig.addNunjucksGlobal('llmsFullTxt', renderLlmsFullTxt);
  eleventyConfig.addNunjucksGlobal('buildLlmsTxt', buildStructuredLlmsTxt);
  eleventyConfig.addNunjucksGlobal('buildLlmsFullTxt', buildStructuredLlmsFullTxt);

  return {
    dir: {
      input: 'src',
      output: '_site',
      includes: '_includes',
      data: '_data',
    },
    templateFormats: ['njk', 'md'],
    markdownTemplateEngine: 'njk',
    htmlTemplateEngine: 'njk',
  };
};
