'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

const { buildDocNavigation } = require(path.resolve(__dirname, '../src/_lib/docs-nav.js'));
const { assetPrefixFor, stripFrontmatter } = require(path.resolve(__dirname, '../src/_lib/paths.js'));

test('assetPrefixFor computes relative depth prefixes accurately', () => {
  assert.equal(assetPrefixFor('/'), '.');
  assert.equal(assetPrefixFor('/projects/'), '..');
  assert.equal(assetPrefixFor('/projects/keytog/'), '../..');
  assert.equal(assetPrefixFor('/docs/site/authoring/'), '../../..');
});

test('stripFrontmatter removes leading YAML frontmatter without altering body', () => {
  const input = '---\ntitle: Test\n---\n# Heading\n\nBody text.\n';
  assert.equal(stripFrontmatter(input), '# Heading\n\nBody text.\n');
  assert.equal(stripFrontmatter('# Plain\n'), '# Plain\n');
});

test('buildDocNavigation orders siblings, excludes drafts, and builds breadcrumbs and pager', () => {
  const docs = [
    {
      data: {
        docProject: 'site',
        docProjectTitle: 'Site Architecture',
        docLanding: false,
        order: 2,
        title: 'Second',
        basePath: '/docs/site/second/',
      },
    },
    {
      data: {
        docProject: 'site',
        docProjectTitle: 'Site Architecture',
        docLanding: true,
        order: 0,
        title: 'Landing',
        basePath: '/docs/site/',
      },
    },
    {
      data: {
        docProject: 'site',
        docProjectTitle: 'Site Architecture',
        docLanding: false,
        order: 1,
        title: 'Draft Page',
        draft: true,
        basePath: '/docs/site/draft/',
      },
    },
    {
      data: {
        docProject: 'other',
        docProjectTitle: 'Other',
        docLanding: true,
        order: 0,
        title: 'Other',
        basePath: '/docs/other/',
      },
    },
  ];

  const navLanding = buildDocNavigation(docs, docs[1]);
  assert.equal(navLanding.sidebar.length, 2);
  assert.equal(navLanding.sidebar[0].title, 'Landing');
  assert.equal(navLanding.sidebar[0].active, true);
  assert.equal(navLanding.sidebar[1].title, 'Second');
  assert.equal(navLanding.prev, null);
  assert.equal(navLanding.next.title, 'Second');
  assert.equal(navLanding.breadcrumbs.length, 2);

  const navSecond = buildDocNavigation(docs, docs[0]);
  assert.equal(navSecond.prev.title, 'Landing');
  assert.equal(navSecond.next, null);
  assert.equal(navSecond.breadcrumbs.length, 3);
  assert.equal(navSecond.breadcrumbs[2].current, true);
});
