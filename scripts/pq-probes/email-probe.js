'use strict';

const { fetchPolite } = require('./polite.js');
const { queryDohJson } = require('./dns-probe.js');
const { probeTlsEndpoint } = require('./tls-kex.js');

// undefined means the lookup was inconclusive. null means confirmed absence.
function records(response, type) {
  if (response.statusCode === 3) return [];
  if (!response.ok) return undefined;
  const matches = response.answers.filter((a) => a.type === type);
  if (matches.some((a) => typeof a.data !== 'string' || !a.data.trim())) return undefined;
  return matches.length || !response.answers.length ? matches : undefined;
}

function parsePrimaryMx(answers) {
  const hosts = [];
  for (const answer of answers) {
    if (answer.type !== 15) continue;
    if (typeof answer.data !== 'string') return undefined;
    const match = /^(\d{1,5})\s+([a-z0-9.-]+)$/i.exec(answer.data.trim());
    if (!match || Number(match[1]) > 65535) return undefined;
    const host = match[2].replace(/\.$/, '').toLowerCase();
    if (!host) return answers.length === 1 && match[1] === '0' ? null : undefined;
    if (host.split('.').some((part) => !part || part.length > 63)) return undefined;
    hosts.push({ priority: Number(match[1]), host });
  }
  hosts.sort((a, b) => a.priority - b.priority || a.host.localeCompare(b.host));
  return hosts[0]?.host ?? null;
}

function policyRecord(response, version) {
  const txt = records(response, 16);
  if (!txt) return undefined;
  const matches = txt
    .map((a) => a.data.replace(/"\s*"|^"|"$/g, '').trim())
    .filter((value) => value.split(';')[0].trim() === version);
  return matches.length > 1 ? undefined : (matches[0] ?? null);
}

async function probeEmailDomainPolicy({ id, domain }) {
  const [mx, sts, dmarc] = await Promise.all([
    queryDohJson(domain, 'MX'),
    queryDohJson('_mta-sts.' + domain, 'TXT'),
    queryDohJson('_dmarc.' + domain, 'TXT'),
  ]);
  const mxRecords = records(mx, 15);
  const primaryMx = mxRecords && parsePrimaryMx(mxRecords);
  const evidence = { primaryMx };
  evidence.nullMx = primaryMx === undefined ? undefined : primaryMx === null && mxRecords.length === 1;
  if (primaryMx) {
    const tlsa = await queryDohJson('_25._tcp.' + primaryMx, 'TLSA');
    const rr = records(tlsa, 52);
    evidence.daneTlsa = rr && rr.length > 0;
    evidence.tlsaAuthenticated = rr && (rr.length ? mx.ad && tlsa.ad : null);
  } else {
    evidence.daneTlsa = evidence.tlsaAuthenticated = primaryMx;
  }

  const record = policyRecord(dmarc, 'v=DMARC1');
  evidence.dmarc = record === undefined ? undefined : Boolean(record);
  evidence.dmarcPolicy = record
    ? /;\s*p\s*=\s*(none|quarantine|reject)\s*(?:;|$)/i.exec(record)?.[1].toLowerCase()
    : record;

  const discovery = policyRecord(sts, 'v=STSv1');
  evidence.mtaSts = discovery === undefined ? undefined : Boolean(discovery);
  evidence.mtaStsMode = discovery;
  if (discovery) {
    const policy = await fetchPolite('https://mta-sts.' + domain + '/.well-known/mta-sts.txt', {
      method: 'GET',
      readText: true,
      timeoutMs: 6000,
    });
    evidence.mtaStsMode =
      policy.ok && /^version: *STSv1 *\r?$/m.test(policy.text)
        ? /^mode: *(enforce|testing|none) *\r?$/m.exec(policy.text)?.[1]
        : undefined;
  }
  return { id, ok: Object.values(evidence).some((v) => v !== undefined), evidence };
}

async function probeMailEndpoint(ep) {
  if (ep.port === 25) {
    throw new Error('Outbound TCP port 25 is intentionally disabled (blocked on GitHub-hosted runners)');
  }
  const res = await probeTlsEndpoint({
    host: ep.host,
    port: ep.port,
    servername: ep.host,
    alpn: [],
    starttls: ep.port === 587 ? 'smtp' : null,
    timeoutMs: 7000,
  });
  return { id: ep.id, ...res };
}

function reconcileEmailStatus(manifest, domainMap, endpointMap, today = new Date().toISOString().slice(0, 10)) {
  const next = structuredClone(manifest);

  for (const d of next.domains || []) {
    const evidence = domainMap.get(d.id)?.evidence;
    if (!evidence) continue;
    if (evidence.primaryMx !== undefined && evidence.primaryMx !== d.primaryMx) {
      // A previous host's TLSA records cannot describe a replacement host.
      delete d.daneTlsa;
      delete d.tlsaAuthenticated;
      delete d.staleSince?.daneTlsa;
      delete d.staleSince?.tlsaAuthenticated;
    }
    for (const [key, value] of Object.entries(evidence)) {
      if (value === undefined) {
        (d.staleSince ??= {})[key] ??= today;
      } else {
        d[key] = value;
        delete d.staleSince?.[key];
      }
    }
    if (d.staleSince && !Object.keys(d.staleSince).length) delete d.staleSince;
  }

  for (const ep of next.endpoints || []) {
    const p = endpointMap.get(ep.id);
    if (!p || !p.ok) continue;
    ep.tlsVersion = p.tlsVersion;
    ep.selectedGroup = p.selectedGroup || 'Classical';
    ep.pqKexSupported = Boolean(p.pqKexSupported);
  }

  return next;
}

module.exports = {
  parsePrimaryMx,
  probeEmailDomainPolicy,
  probeMailEndpoint,
  reconcileEmailStatus,
};
