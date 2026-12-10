'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { resolve } = require('node:path');

const { SITE_DIR } = require('./helpers/site-dir');

test('the homepage points to the publication URI served by the verification endpoint', () => {
  const docs = SITE_DIR;
  const endpoint = readFileSync(
    resolve(docs, '.well-known/site.standard.publication'),
    'utf8',
  );
  const uri = endpoint.trimEnd();
  assert.match(
    uri,
    /^at:\/\/did:[a-z0-9]+:[^/\s]+\/site\.standard\.publication\/[234567a-z]{13}$/,
  );

  const homepage = readFileSync(resolve(docs, 'index.html'), 'utf8');
  const head = homepage.slice(0, homepage.indexOf('</head>'));
  assert.ok(
    head.includes(`<link rel="site.standard.publication" href="${uri}">`),
  );
});
