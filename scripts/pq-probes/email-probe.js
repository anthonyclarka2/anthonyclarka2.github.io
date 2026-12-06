'use strict';

const { fetchPolite } = require('./polite.js');
const { queryDohJson } = require('./dns-probe.js');
const { probeTlsEndpoint } = require('./tls-kex.js');

function parsePrimaryMx(mxAnswers) {
  const parsed = (mxAnswers || [])
    .map((a) => {
      const parts = String(a.data || '').trim().split(/\s+/);
      if (parts.length < 2) return null;
      return {
        priority: Number(parts[0]) || 999,
        host: parts[1].replace(/\.$/, ''),
      };
    })
    .filter(Boolean)
    .sort((a, b) => (a.priority - b.priority) || a.host.localeCompare(b.host));
  return parsed[0] ? parsed[0].host : null;
}

async function probeEmailDomainPolicy(domainEntry) {
  const domain = domainEntry.domain;
  const [mxRes, mtaStsTxt, dmarcTxt, mtaStsPolicy] = await Promise.all([
    queryDohJson(domain, 'MX'),
    queryDohJson(`_mta-sts.${domain}`, 'TXT'),
    queryDohJson(`_dmarc.${domain}`, 'TXT'),
    fetchPolite(`https://mta-sts.${domain}/.well-known/mta-sts.txt`, {
      method: 'GET',
      readText: true,
      timeoutMs: 6000,
    }),
  ]);

  const primaryMx = parsePrimaryMx(mxRes.answers);
  let daneSupported = false;
  if (primaryMx) {
    const tlsa = await queryDohJson(`_25._tcp.${primaryMx}`, 'TLSA');
    daneSupported = Boolean(tlsa.ok && tlsa.answers.length > 0);
  }

  const mtaStsEnabled = Boolean(
    (mtaStsTxt.ok && mtaStsTxt.answers.some((a) => /v=STSv1/i.test(a.data))) ||
    (mtaStsPolicy.ok && mtaStsPolicy.text && /mode:\s*enforce/i.test(mtaStsPolicy.text))
  );

  const dmarcEnforced = Boolean(
    dmarcTxt.ok && dmarcTxt.answers.some((a) => /v=DMARC1/i.test(a.data))
  );

  return {
    id: domainEntry.id,
    ok: mxRes.ok || mtaStsTxt.ok || dmarcTxt.ok,
    primaryMx,
    mtaStsEnabled,
    daneSupported,
    dmarcEnforced,
  };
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

function reconcileEmailStatus(manifest, domainMap, endpointMap) {
  const next = structuredClone(manifest);

  for (const d of next.domains || []) {
    const p = domainMap.get(d.id);
    if (!p || !p.ok) continue;
    if (p.primaryMx) d.primaryMx = p.primaryMx;
    d.mtaSts = Boolean(p.mtaStsEnabled);
    d.daneTlsa = Boolean(p.daneSupported);
    d.dmarc = Boolean(p.dmarcEnforced);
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
