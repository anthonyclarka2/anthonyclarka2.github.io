'use strict';

const fs = require('node:fs');
const path = require('node:path');

const DOMAIN_ORDER = ['git', 'tls', 'dns', 'email', 'messaging'];

function policyLabels(d) {
  function label(field, value, detail) {
    if (d[field] === undefined) return 'Unknown';
    const since = d.staleSince?.[field] || d.staleSince?.[detail];
    return since ? value + ' (stale since ' + since + ')' : value;
  }
  const dnssec = d.tlsaAuthenticated ? 'MX and TLSA authenticated' : 'DNSSEC unconfirmed';
  const policy = d.dmarcPolicy ? 'p=' + d.dmarcPolicy : 'policy unknown';
  return {
    mx: label('primaryMx', d.primaryMx || (d.nullMx ? 'Null MX' : 'No MX')),
    mtaSts: label(
      'mtaSts',
      d.mtaSts ? 'Discovered · ' + (d.mtaStsMode || 'mode unknown') : 'Not discovered',
      'mtaStsMode'
    ),
    tlsa: label(
      'daneTlsa',
      d.daneTlsa === null ? 'No MX' : d.daneTlsa ? 'Present · ' + dnssec : 'Absent',
      'tlsaAuthenticated'
    ),
    dmarc: label('dmarc', d.dmarc ? 'Present · ' + policy : 'Absent', 'dmarcPolicy'),
  };
}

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
    if (id === 'email') {
      for (const row of data.domains) row.labels = policyLabels(row);
    }
    domains[id] = data;
    domainList.push(data);
    if (data.lastChanged && data.lastChanged > latestChanged) {
      latestChanged = data.lastChanged;
    }
  }

  return {
    auditRevision: /^[0-9a-f]{40}$/.test(process.env.GITHUB_SHA) ? process.env.GITHUB_SHA : null,
    auditDigest: fs.readFileSync(path.resolve(__dirname, '../../scripts/check-pq.sha256'), 'utf8').split(' ')[0],
    lastChanged: latestChanged || '2026-12-06',
    domainOrder: domainList.map((d) => d.domain),
    domains,
    domainList,
  };
};

module.exports.policyLabels = policyLabels;
