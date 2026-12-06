'use strict';

const {
  renderLandingMarkdown,
  renderToolMarkdown,
  renderLlmsTxt,
  renderLlmsFullTxt,
} = require('./src/_lib/markdown.js');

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

  eleventyConfig.addNunjucksGlobal('landingMarkdown', renderLandingMarkdown);
  eleventyConfig.addNunjucksGlobal('toolMarkdown', renderToolMarkdown);
  eleventyConfig.addNunjucksGlobal('llmsTxt', renderLlmsTxt);
  eleventyConfig.addNunjucksGlobal('llmsFullTxt', renderLlmsFullTxt);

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
