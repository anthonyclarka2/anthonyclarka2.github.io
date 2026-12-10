'use strict';

const { assetPrefixFor } = require('../_lib/paths.js');

/**
 * Compute canonical trailing-slash basePath for multi-output content items
 * (projects, docs, articles) while respecting explicit overrides.
 */
function computeBasePath(data) {
  if (data.basePath) {
    return data.basePath;
  }
  const fileSlug = data.slug || (data.page && data.page.fileSlug) || '';
  if (data.contentType === 'project' && fileSlug) {
    return `/projects/${fileSlug}/`;
  }
  if (data.contentType === 'doc' && data.docProject) {
    if (data.docLanding === true || fileSlug === data.docProject) {
      return `/docs/${data.docProject}/`;
    }
    if (fileSlug) {
      return `/docs/${data.docProject}/${fileSlug}/`;
    }
  }
  if (data.contentType === 'article' && fileSlug) {
    return `/articles/${fileSlug}/`;
  }
  return undefined;
}

/**
 * Suppress draft templates from both output permalinks and Eleventy collections
 * so unpublished drafts never leak into _site/, /llms.txt, or Standard.site manifests.
 */
module.exports = {
  basePath(data) {
    return computeBasePath(data);
  },
  assetPrefix(data) {
    if (data.assetPrefix) {
      return data.assetPrefix;
    }
    const basePath = computeBasePath(data);
    return basePath ? assetPrefixFor(basePath) : undefined;
  },
  permalink(data) {
    if (data.draft === true) {
      return false;
    }
    if (data.permalink !== undefined) {
      return data.permalink;
    }
    const basePath = computeBasePath(data);
    if (basePath) {
      return `${basePath}index.html`;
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
