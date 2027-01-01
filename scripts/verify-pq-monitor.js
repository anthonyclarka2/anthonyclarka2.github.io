#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { runWithConcurrency, fetchPolite, semanticEqual } = require('./pq-probes/polite.js');
const { probeSshHost, fetchHomebrewOpenSsh, reconcileGitStatus } = require('./pq-probes/ssh-kex.js');
const { probeTlsEndpoint, inspectTlsCertificate, reconcileTlsStatus } = require('./pq-probes/tls-kex.js');
const { probeDnsResolver, reconcileDnsStatus } = require('./pq-probes/dns-probe.js');
const { probeEmailDomainPolicy, probeMailEndpoint, reconcileEmailStatus } = require('./pq-probes/email-probe.js');
const { reconcileMessagingStatus } = require('./pq-probes/messaging-probe.js');

const DATA_DIR = path.resolve(__dirname, '../src/_data/pq-monitor');
const VALIDATOR_CACHE_PATH = path.resolve(__dirname, '../.cache/pq-http-validators.json');

function loadValidators() {
  try {
    if (fs.existsSync(VALIDATOR_CACHE_PATH)) {
      return JSON.parse(fs.readFileSync(VALIDATOR_CACHE_PATH, 'utf8'));
    }
  } catch {
    // Ignore corrupt cache.
  }
  return {};
}

function saveValidators(cache) {
  fs.mkdirSync(path.dirname(VALIDATOR_CACHE_PATH), { recursive: true });
  fs.writeFileSync(VALIDATOR_CACHE_PATH, JSON.stringify(cache, null, 2) + '\n', 'utf8');
}

function urlHost(url) {
  try {
    return new URL(url).hostname;
  } catch {
    return 'unknown';
  }
}

async function checkUrlsPolitely(urls, validators) {
  const uniqueUrls = Array.from(new Set(urls.filter(Boolean)));
  const results = await runWithConcurrency(
    uniqueUrls,
    async (url) => {
      const res = await fetchPolite(url, {
        method: 'HEAD',
        fallbackGet: true,
        validator: validators[url] || null,
      });
      if (res.ok && (res.etag || res.lastModified)) {
        validators[url] = {
          etag: res.etag || null,
          lastModified: res.lastModified || null,
        };
      }
      return res;
    },
    { maxConcurrency: 2, minDelayMs: 600, getHost: urlHost }
  );
  return results;
}

async function verifyGitDomain(manifest, validators) {
  const sshProbes = await runWithConcurrency(
    manifest.hosts,
    (h) => probeSshHost(h.sshHost),
    { maxConcurrency: 2, minDelayMs: 600, getHost: (h) => h.sshHost }
  );
  const probeMap = new Map(sshProbes.map((p) => [p.host, p]));

  const urls = [];
  for (const comp of Object.values(manifest.components || {})) {
    if (!comp.skipLinkCheck && comp.docUrl) urls.push(comp.docUrl);
    if (!comp.skipLinkCheck && comp.secondaryDocUrl) urls.push(comp.secondaryDocUrl);
  }
  for (const host of manifest.hosts || []) {
    if (host.commitVerify && !host.commitVerify.skipLinkCheck && host.commitVerify.docUrl) {
      urls.push(host.commitVerify.docUrl);
    }
    if (host.sshAuth && !host.sshAuth.skipLinkCheck && host.sshAuth.docUrl) {
      urls.push(host.sshAuth.docUrl);
    }
    if (host.sshAuth && !host.sshAuth.skipLinkCheck && host.sshAuth.kexDocUrl) {
      urls.push(host.sshAuth.kexDocUrl);
    }
  }

  const [linkResults, brewVer] = await Promise.all([
    checkUrlsPolitely(urls, validators),
    fetchHomebrewOpenSsh(),
  ]);

  let probeSuccesses = 0;
  let probeFailures = 0;
  for (const p of sshProbes) {
    if (p.ok) {
      probeSuccesses += 1;
      process.stdout.write(`[git] SSH OK: ${p.host} (${p.banner}) -> PQ KEX: [${p.pqKex.join(', ')}]\n`);
    } else {
      probeFailures += 1;
      process.stderr.write(`[git] SSH WARN (preserving last-known-good): ${p.host}: ${p.error}\n`);
    }
  }

  let docFailures = 0;
  for (const l of linkResults) {
    if (l.ok) {
      process.stdout.write(`[git] DOC OK (${l.status}${l.notModified ? ' cached' : ''}): ${l.url}\n`);
    } else {
      docFailures += 1;
      process.stderr.write(`[git] DOC WARN: ${l.url} (${l.status || l.error})\n`);
    }
  }
  if (brewVer) {
    process.stdout.write(`[git] Homebrew openssh stable: ${brewVer}\n`);
  }

  const next = reconcileGitStatus(manifest, probeMap, brewVer);
  return {
    next,
    allLiveProbesFailed: sshProbes.length > 0 && probeSuccesses === 0,
    probeFailures,
    docFailures,
  };
}

async function verifyTlsDomain(manifest, validators) {
  const targets = manifest.targets || [];
  const probeResults = await runWithConcurrency(
    targets,
    async (t) => {
      const kex = await probeTlsEndpoint({ host: t.host, port: t.port || 443 });
      const cert = await inspectTlsCertificate({ host: t.host, port: t.port || 443 });
      return { id: t.id, host: t.host, kex, cert };
    },
    { maxConcurrency: 2, minDelayMs: 600, getHost: (t) => t.host }
  );
  const probeMap = new Map(probeResults.map((r) => [r.id, r]));

  const urls = targets.filter((t) => !t.skipLinkCheck && t.docUrl).map((t) => t.docUrl);
  const linkResults = await checkUrlsPolitely(urls, validators);

  let probeSuccesses = 0;
  let probeFailures = 0;
  for (const r of probeResults) {
    if (r.kex && r.kex.ok) {
      probeSuccesses += 1;
      process.stdout.write(
        `[tls] TLS OK: ${r.host} (${r.kex.tlsVersion}, group=${r.kex.selectedGroup}, pq=${r.kex.pqKexSupported})\n`
      );
    } else {
      probeFailures += 1;
      process.stderr.write(`[tls] TLS WARN (preserving last-known-good): ${r.host}: ${r.kex && r.kex.error}\n`);
    }
  }

  let docFailures = 0;
  for (const l of linkResults) {
    if (l.ok) {
      process.stdout.write(`[tls] DOC OK (${l.status}${l.notModified ? ' cached' : ''}): ${l.url}\n`);
    } else {
      docFailures += 1;
      process.stderr.write(`[tls] DOC WARN: ${l.url} (${l.status || l.error})\n`);
    }
  }

  return {
    next: reconcileTlsStatus(manifest, probeMap),
    allLiveProbesFailed: targets.length > 0 && probeSuccesses === 0,
    probeFailures,
    docFailures,
  };
}

async function verifyDnsDomain(manifest, validators) {
  const resolvers = manifest.resolvers || [];
  const probeResults = await runWithConcurrency(
    resolvers,
    (r) => probeDnsResolver(r),
    { maxConcurrency: 2, minDelayMs: 600, getHost: (r) => r.dohHost || r.dotHost }
  );
  const probeMap = new Map(probeResults.map((r) => [r.id, r]));

  const urls = [
    ...resolvers.filter((r) => !r.skipLinkCheck && r.docUrl).map((r) => r.docUrl),
    ...(manifest.dnssec || []).filter((d) => !d.skipLinkCheck && d.docUrl).map((d) => d.docUrl),
  ];
  const linkResults = await checkUrlsPolitely(urls, validators);

  let probeSuccesses = 0;
  let probeFailures = 0;
  for (const r of probeResults) {
    const dotOk = r.dot && r.dot.ok;
    const dohOk = r.doh && r.doh.ok;
    if (dotOk || dohOk) {
      probeSuccesses += 1;
      process.stdout.write(
        `[dns] DNS OK: ${r.id} (DoT=${dotOk ? r.dot.selectedGroup : 'err'}, DoH=${dohOk ? r.doh.selectedGroup : 'err'})\n`
      );
    } else {
      probeFailures += 1;
      process.stderr.write(`[dns] DNS WARN (preserving last-known-good): ${r.id}\n`);
    }
  }

  let docFailures = 0;
  for (const l of linkResults) {
    if (l.ok) {
      process.stdout.write(`[dns] DOC OK (${l.status}${l.notModified ? ' cached' : ''}): ${l.url}\n`);
    } else {
      docFailures += 1;
      process.stderr.write(`[dns] DOC WARN: ${l.url} (${l.status || l.error})\n`);
    }
  }

  return {
    next: reconcileDnsStatus(manifest, probeMap),
    allLiveProbesFailed: resolvers.length > 0 && probeSuccesses === 0,
    probeFailures,
    docFailures,
  };
}

async function verifyEmailDomain(manifest, validators) {
  const domainResults = await runWithConcurrency(
    manifest.domains || [],
    (d) => probeEmailDomainPolicy(d),
    { maxConcurrency: 2, minDelayMs: 600, getHost: (d) => d.domain }
  );
  const endpointResults = await runWithConcurrency(
    manifest.endpoints || [],
    (ep) => probeMailEndpoint(ep),
    { maxConcurrency: 2, minDelayMs: 600, getHost: (ep) => ep.host }
  );

  const domainMap = new Map(domainResults.map((r) => [r.id, r]));
  const endpointMap = new Map(endpointResults.map((r) => [r.id, r]));

  const urls = [
    ...(manifest.domains || []).filter((d) => !d.skipLinkCheck && d.docUrl).map((d) => d.docUrl),
    ...(manifest.standards || []).filter((s) => !s.skipLinkCheck && s.docUrl).map((s) => s.docUrl),
  ];
  const linkResults = await checkUrlsPolitely(urls, validators);

  let epSuccesses = 0;
  let probeFailures = 0;
  for (const r of endpointResults) {
    if (r.ok) {
      epSuccesses += 1;
      process.stdout.write(`[email] MAIL OK: ${r.host}:${r.port} (${r.tlsVersion}, group=${r.selectedGroup}, pq=${r.pqKexSupported})\n`);
    } else {
      probeFailures += 1;
      process.stderr.write(`[email] MAIL WARN (preserving last-known-good): ${r.host}:${r.port}: ${r.error}\n`);
    }
  }
  for (const d of domainResults) {
    const missing = Object.keys(d.evidence).filter((key) => d.evidence[key] === undefined);
    if (missing.length) {
      probeFailures += 1;
      process.stderr.write(`[email] Policy unknown for ${d.id}: ${missing.join(', ')}\n`);
    } else {
      process.stdout.write(`[email] Policy checked: ${d.id}\n`);
    }
  }

  let docFailures = 0;
  for (const l of linkResults) {
    if (l.ok) {
      process.stdout.write(`[email] DOC OK (${l.status}${l.notModified ? ' cached' : ''}): ${l.url}\n`);
    } else {
      docFailures += 1;
      process.stderr.write(`[email] DOC WARN: ${l.url} (${l.status || l.error})\n`);
    }
  }

  return {
    next: reconcileEmailStatus(manifest, domainMap, endpointMap),
    allLiveProbesFailed: (endpointResults.length > 0 && epSuccesses === 0) ||
      (domainResults.length > 0 && !domainResults.some((d) => d.ok)),
    probeFailures,
    docFailures,
  };
}

async function verifyMessagingDomain(manifest, validators) {
  const entries = manifest.entries || [];
  const urls = entries.filter((e) => !e.skipLinkCheck && e.docUrl).map((e) => e.docUrl);
  const linkResults = await checkUrlsPolitely(urls, validators);
  const linkMap = new Map(linkResults.map((r) => [r.url, r]));

  let docFailures = 0;
  for (const l of linkResults) {
    if (l.ok) {
      process.stdout.write(`[messaging] DOC OK (${l.status}${l.notModified ? ' cached' : ''}): ${l.url}\n`);
    } else {
      docFailures += 1;
      process.stderr.write(`[messaging] DOC WARN: ${l.url} (${l.status || l.error})\n`);
    }
  }

  return {
    next: reconcileMessagingStatus(manifest, linkMap),
    allLiveProbesFailed: linkResults.length > 0 && linkResults.every((r) => !r.ok),
    probeFailures: 0,
    docFailures,
  };
}

const DOMAIN_VERIFIERS = {
  git: verifyGitDomain,
  tls: verifyTlsDomain,
  dns: verifyDnsDomain,
  email: verifyEmailDomain,
  messaging: verifyMessagingDomain,
};

function parseArgs(argv) {
  let domain = 'all';
  const idx = argv.indexOf('--domain');
  if (idx !== -1 && argv[idx + 1]) {
    domain = argv[idx + 1];
  }
  return {
    domain,
    write: argv.includes('--write'),
    dryRun: argv.includes('--dry-run'),
  };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const domainOrder = Object.keys(DOMAIN_VERIFIERS);
  const selected = args.domain === 'all' ? domainOrder : [args.domain];

  const validators = loadValidators();
  const today = new Date().toISOString().slice(0, 10);
  let semanticChanged = false;
  let hardFailure = false;

  for (const dom of selected) {
    const incomplete = () => process.stderr.write(`Incomplete verification for ${dom}\n`);
    process.once('beforeExit', incomplete);
    try {
      if (!domainOrder.includes(dom)) throw new Error('Unknown domain');
      const filePath = path.join(DATA_DIR, `${dom}.json`);
      const current = JSON.parse(fs.readFileSync(filePath, 'utf8'));
      const res = await DOMAIN_VERIFIERS[dom](current, validators);
      if (!res?.next) throw new Error('No result returned');
      if (res.allLiveProbesFailed) throw new Error('All probes failed. Keeping the previous snapshot.');
      if (semanticEqual(current, res.next)) {
        process.stdout.write(`[${dom}] No semantic PQ status changes.\n`);
        continue;
      }
      res.next.lastChanged = today;
      if (args.write && !args.dryRun) {
        fs.writeFileSync(filePath, JSON.stringify(res.next, null, 2) + '\n', 'utf8');
        process.stdout.write(`[${dom}] Updated ${path.relative(process.cwd(), filePath)} (lastChanged=${today})\n`);
      } else {
        process.stdout.write(`[${dom}] Semantic change detected (dry-run; not written)\n`);
      }
      semanticChanged = true;
    } catch (error) {
      hardFailure = true;
      process.stderr.write(`[${dom}] ERROR: ${error.message}\n`);
    } finally {
      process.off('beforeExit', incomplete);
    }
  }

  if (!args.dryRun) {
    saveValidators(validators);
  }
  process.stdout.write(`SEMANTIC_CHANGED=${semanticChanged}\n`);

  return hardFailure ? 1 : 0;
}

if (require.main === module) {
  // A pending Promise alone cannot keep Node alive. Only a completed run can succeed.
  process.exitCode = 1;
  main().then((code) => { process.exitCode = code; }).catch((error) => {
    process.stderr.write(`Verification failed: ${error.message}\n`);
  });
}

module.exports = {
  parseArgs,
  DOMAIN_VERIFIERS,
};
