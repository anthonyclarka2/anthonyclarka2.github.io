'use strict';

/**
 * Suppress draft templates from both output permalinks and Eleventy collections
 * so unpublished drafts never leak into _site/, /llms.txt, or Standard.site manifests.
 */
module.exports = {
  permalink(data) {
    if (data.draft === true) {
      return false;
    }
    return data.permalink;
  },
  eleventyExcludeFromCollections(data) {
    if (data.draft === true) {
      return true;
    }
    return data.eleventyExcludeFromCollections;
  },
};
