'use strict';

const fs = require('node:fs');
const path = require('node:path');

const DOMAIN_ORDER = ['git', 'tls', 'dns', 'email', 'messaging'];

module.exports = function () {
  const dir = path.join(__dirname, 'pq-monitor');
  const domains = {};
  const domainList = [];
  let latestChanged = '';

  for (const id of DOMAIN_ORDER) {
    const filePath = path.join(dir, `${id}.json`);
    if (!fs.existsSync(filePath)) {
      continue;
    }
    const data = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    domains[id] = data;
    domainList.push(data);
    if (data.lastChanged && data.lastChanged > latestChanged) {
      latestChanged = data.lastChanged;
    }
  }

  return {
    lastChanged: latestChanged || '2026-12-06',
    domainOrder: domainList.map((d) => d.domain),
    domains,
    domainList,
  };
};
