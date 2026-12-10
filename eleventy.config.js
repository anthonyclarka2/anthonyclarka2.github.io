'use strict';

const fs = require('node:fs');
const path = require('node:path');
const {
  renderLandingMarkdown,
  renderProjectsIndexMarkdown,
  renderMultiOutputMarkdown,
  renderToolMarkdown,
  renderLlmsTxt,
  renderLlmsFullTxt,
} = require('./src/_lib/markdown.js');
const { stripFrontmatter } = require('./src/_lib/paths.js');
const { buildDocNavigation } = require('./src/_lib/docs-nav.js');
const { createMarkdownEngine } = require('./src/_lib/markdown-engine.js');
const {
  renderSvgFigureMarker,
  expandSvgFigurePlaceholders,
  toAccessibleHtml,
  expandSvgShortcodesInMarkdown,
} = require('./src/_lib/svg-figure.js');
const {
  stripMarkdownToPlainText,
  buildStandardSiteManifest,
  writeStandardSiteManifest,
} = require('./src/_lib/standard-site.js');

function sortByOrder(items) {
  return (items || []).slice().sort((a, b) => {
    const orderDiff = (a.data.order ?? 999) - (b.data.order ?? 999);
    if (orderDiff !== 0) {
      return orderDiff;
    }
    return String(a.data.title || '').localeCompare(String(b.data.title || ''));
  });
}

function buildStructuredLlmsTxt(site, landing, tools, collections, tutorial) {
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
      entries: [
        {
          title: 'Technical Articles',
          path: '/articles/index.html.md',
          description: `Technical articles by ${site.author}.`,
        },
        ...articles.map((item) => ({
          title: item.data.title,
          path: `${item.data.basePath}index.html.md`,
          description: item.data.description,
        })),
      ],
    },
    {
      heading: 'Tools',
      entries: [
        ...Object.values(tools).map((tool) => ({
          title: tool.title,
          path: `/${tool.slug}/index.html.md`,
          description: tool.description,
        })),
        {
          title: tutorial.title,
          path: '/slide-rule/tutorial/index.html.md',
          description: tutorial.description,
        },
      ],
    },
  ];

  return renderLlmsTxt(site, sections);
}

function buildStructuredLlmsFullTxt(site, landing, tools, collections, tutorial) {
  const projects = sortByOrder(collections.projects);
  const docs = sortByOrder(collections.docs);
  const articles = sortByOrder(collections.articles);

  const sections = [
    renderLandingMarkdown(landing, site, projects),
    renderProjectsIndexMarkdown(projects, site),
    ...projects.map((item) => renderMultiOutputMarkdown(item, site)),
    ...docs.map((item) => renderMultiOutputMarkdown(item, site, { transformBody: expandSvgShortcodesInMarkdown })),
    ...articles.map((item) => renderMultiOutputMarkdown(item, site, { transformBody: expandSvgShortcodesInMarkdown })),
    ...Object.values(tools).map((tool) => renderToolMarkdown(tool, site)),
    tutorial.source,
  ];

  return renderLlmsFullTxt(site, sections);
}

module.exports = function (eleventyConfig) {
  // Never publish internal authoring README docs into _site/.
  eleventyConfig.ignores.add('src/**/README.md');

  const tutorialDir = 'src/tools/slide-rule/tutorial';
  const tutorialSource = `${tutorialDir}/lessons.md`;
  eleventyConfig.ignores.add(tutorialSource);
  eleventyConfig.addWatchTarget(tutorialSource);

  // Explicit allowlist passthrough keeps source files, drafts, and manifests out of _site/.
  eleventyConfig.addPassthroughCopy({ 'src/static/CNAME': 'CNAME' });
  eleventyConfig.addPassthroughCopy({
    [`${tutorialDir}/tutorial.css`]: 'slide-rule/tutorial/tutorial.css',
    [`${tutorialDir}/tutorial.js`]: 'slide-rule/tutorial/tutorial.js',
  });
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
  eleventyConfig.addPassthroughCopy({
    'src/tools/pq-monitor/monitor.css': 'pq-monitor/monitor.css',
  });
  eleventyConfig.addPassthroughCopy({
    'src/tools/pq-monitor/git-model.js': 'pq-monitor/git-model.js',
  });
  eleventyConfig.addPassthroughCopy({
    'src/tools/pq-monitor/git-diagram.js': 'pq-monitor/git-diagram.js',
  });
  eleventyConfig.addPassthroughCopy({
    'src/tools/pq-monitor/git-accessible.js': 'pq-monitor/git-accessible.js',
  });
  eleventyConfig.addPassthroughCopy({
    'src/tools/pq-monitor/monitor.js': 'pq-monitor/monitor.js',
  });
  eleventyConfig.addPassthroughCopy({
    'src/tools/pq-monitor/check-pq.sh': 'pq-monitor/check-pq.sh',
  });
  eleventyConfig.addPassthroughCopy({
    'src/tools/slide-rule/slide-rule.css': 'slide-rule/slide-rule.css',
  });
  eleventyConfig.addPassthroughCopy({
    'src/tools/slide-rule/geometry.js': 'slide-rule/geometry.js',
  });
  eleventyConfig.addPassthroughCopy({
    'src/tools/slide-rule/parser.js': 'slide-rule/parser.js',
  });
  eleventyConfig.addPassthroughCopy({
    'src/tools/slide-rule/plan.js': 'slide-rule/plan.js',
  });
  eleventyConfig.addPassthroughCopy({
    'src/tools/slide-rule/tween.js': 'slide-rule/tween.js',
  });
  eleventyConfig.addPassthroughCopy({
    'src/tools/slide-rule/camera.js': 'slide-rule/camera.js',
  });
  eleventyConfig.addPassthroughCopy({
    'src/tools/slide-rule/rule669.js': 'slide-rule/rule669.js',
  });
  eleventyConfig.addPassthroughCopy({
    'src/tools/slide-rule/render.js': 'slide-rule/render.js',
  });
  eleventyConfig.addPassthroughCopy({
    'src/tools/slide-rule/challenge.js': 'slide-rule/challenge.js',
  });
  eleventyConfig.addPassthroughCopy({
    'src/tools/slide-rule/app.js': 'slide-rule/app.js',
  });

  eleventyConfig.setLibrary('md', createMarkdownEngine());

  eleventyConfig.addNunjucksShortcode('svgFigure', (name, caption) => renderSvgFigureMarker(name, caption));

  eleventyConfig.addTransform('svgFigure', function (content) {
    const outputPath = this.page && this.page.outputPath;
    if (outputPath && outputPath.endsWith('.html')) {
      const expanded = expandSvgFigurePlaceholders(content);
      if (outputPath.endsWith('accessible.html')) {
        return toAccessibleHtml(expanded);
      }
      return expanded;
    }
    return content;
  });

  let latestStandardSiteDocs = [];

  eleventyConfig.addCollection('multiOutputPages', (collectionApi) => {
    const items = [
      ...collectionApi.getFilteredByTag('projects'),
      ...collectionApi.getFilteredByTag('docs'),
      ...collectionApi.getFilteredByTag('articles'),
    ];
    const published = items.filter((item) => item && item.data && item.data.draft !== true && item.data.basePath);

    const eligible = published
      .filter((item) => item.data.standardSiteEligible === true)
      .map((item) => {
        const raw = fs.readFileSync(item.page.inputPath, 'utf8');
        const body = expandSvgShortcodesInMarkdown(stripFrontmatter(raw));
        return {
          rkey: item.data.standardSiteRkey,
          path: item.data.basePath,
          title: item.data.title,
          description: item.data.description,
          coverImage: item.data.coverImage,
          publishedAt: item.data.publishedAt,
          updatedAt: item.data.updatedAt,
          tags: item.data.tags,
          textContent: stripMarkdownToPlainText(body),
        };
      });

    const siteData = JSON.parse(fs.readFileSync(path.resolve(__dirname, 'src/_data/site.json'), 'utf8'));
    const toolsData = JSON.parse(fs.readFileSync(path.resolve(__dirname, 'src/_data/tools.json'), 'utf8'));
    for (const tool of Object.values(toolsData)) {
      if (tool && tool.standardSiteEligible === true) {
        eligible.push({
          rkey: tool.standardSiteRkey,
          path: `/${tool.slug}/`,
          title: tool.title,
          description: tool.description,
          coverImage: tool.coverImage,
          publishedAt: tool.publishedAt,
          updatedAt: tool.updatedAt,
          tags: tool.tags,
          textContent: stripMarkdownToPlainText(renderToolMarkdown(tool, siteData)),
        });
      }
    }

    latestStandardSiteDocs = eligible;
    return published;
  });

  eleventyConfig.on('eleventy.after', () => {
    const publication = JSON.parse(fs.readFileSync(path.resolve(__dirname, 'src/_data/publication.json'), 'utf8'));
    const manifest = buildStandardSiteManifest({
      publication,
      documents: latestStandardSiteDocs,
      repoRoot: __dirname,
    });
    writeStandardSiteManifest(manifest, path.resolve(__dirname, '.cache/standard-site-manifest.json'));
  });

  eleventyConfig.addFilter('sortByOrder', sortByOrder);
  eleventyConfig.addFilter('docNav', (docsCollection, page) => {
    const currentItem = (docsCollection || []).find((entry) => entry.page && page && entry.page.inputPath === page.inputPath);
    return buildDocNavigation(docsCollection, currentItem || { data: {} });
  });
  eleventyConfig.addFilter('accessibleHtml', (html) => toAccessibleHtml(html));

  eleventyConfig.addNunjucksGlobal('landingMarkdown', renderLandingMarkdown);
  eleventyConfig.addNunjucksGlobal('projectsIndexMarkdown', renderProjectsIndexMarkdown);
  eleventyConfig.addNunjucksGlobal('multiOutputMarkdown', (item, site) =>
    renderMultiOutputMarkdown(item, site, { transformBody: expandSvgShortcodesInMarkdown })
  );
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
