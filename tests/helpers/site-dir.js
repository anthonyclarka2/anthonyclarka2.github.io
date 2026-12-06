'use strict';

const path = require('node:path');

// Default to Eleventy's build directory (_site) while allowing override via SITE_DIR.
const SITE_DIR = path.resolve(process.env.SITE_DIR || path.resolve(__dirname, '../../_site'));

module.exports = { SITE_DIR };
