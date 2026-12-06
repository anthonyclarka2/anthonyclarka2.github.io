#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { generateTid, isValidTid } = require('../src/_lib/tid.js');

/**
 * Insert or validate standardSiteRkey in a Markdown file's YAML frontmatter.
 * Idempotent: leaves an existing valid TID untouched.
 */
function assignRkeyToFile(filePath, opts) {
  const absPath = path.resolve(filePath);
  const raw = fs.readFileSync(absPath, 'utf8');
  const match = raw.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?/);
  if (!match) {
    throw new Error(`Missing YAML frontmatter in ${filePath}`);
  }

  const frontmatter = match[1];
  const existing = frontmatter.match(/^standardSiteRkey:\s*["']?([^"'\r\n]+)["']?\s*$/m);
  if (existing) {
    const current = existing[1].trim();
    if (!isValidTid(current)) {
      throw new Error(`Invalid existing standardSiteRkey "${current}" in ${filePath}`);
    }
    return { filePath: absPath, rkey: current, changed: false };
  }

  const rkey = (opts && opts.rkey) || generateTid();
  const updatedFrontmatter = `${frontmatter.trimEnd()}\nstandardSiteRkey: ${rkey}`;
  const updated = `---\n${updatedFrontmatter}\n---\n${raw.slice(match[0].length)}`;
  fs.writeFileSync(absPath, updated, 'utf8');
  return { filePath: absPath, rkey, changed: true };
}

if (require.main === module) {
  const files = process.argv.slice(2);
  if (files.length === 0) {
    console.error('Usage: node scripts/assign-rkey.js <file.md> [...]');
    process.exit(1);
  }
  for (const file of files) {
    const res = assignRkeyToFile(file);
    console.log(`${res.changed ? 'assigned' : 'kept'} ${res.rkey} -> ${path.relative(process.cwd(), res.filePath)}`);
  }
}

module.exports = {
  assignRkeyToFile,
};
