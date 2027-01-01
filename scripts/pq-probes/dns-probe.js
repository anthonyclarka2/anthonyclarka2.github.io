'use strict';

const { USER_AGENT } = require('./polite.js');
const { probeTlsEndpoint } = require('./tls-kex.js');

/**
 * Query DNS records via DNS-over-HTTPS JSON API (reused by DNS and Email domains).
 */
async function queryDohJson(name, type, options) {
  const opts = options || {};
  const fetchImpl = opts.fetchImpl || fetch;
  const timeoutMs = opts.timeoutMs ?? 8000;
  const url = `https://dns.google/resolve?name=${encodeURIComponent(name)}&type=${encodeURIComponent(type)}`;

  try {
    const resp = await fetchImpl(url, {
      method: 'GET',
      headers: {
        'Accept': 'application/dns-json',
        'User-Agent': USER_AGENT,
      },
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!resp.ok) {
      return { ok: false, status: resp.status, answers: [] };
    }
    const json = await resp.json();
    if (json?.TC || (json?.Answer !== undefined && !Array.isArray(json.Answer))) {
      return { ok: false, answers: [], error: 'Incomplete DNS answer' };
    }
    const answers = Array.isArray(json && json.Answer) ? json.Answer : [];
    return {
      ok: json && json.Status === 0,
      statusCode: json ? json.Status : null,
      ad: json?.AD === true,
      answers: answers.map((a) => ({
        name: a.name,
        type: a.type,
        ttl: a.TTL,
        data: a.data,
      })),
    };
  } catch (err) {
    return {
      ok: false,
      answers: [],
      error: err && err.message ? err.message : String(err),
    };
  }
}

async function probeDnsResolver(resolver) {
  const dotHost = resolver.dotHost || resolver.host;
  const dohHost = resolver.dohHost || resolver.host;
  const [dot, doh] = await Promise.all([
    probeTlsEndpoint({ host: dotHost, port: 853, servername: dotHost, alpn: ['dot'] }),
    probeTlsEndpoint({ host: dohHost, port: 443, servername: dohHost, alpn: ['h2', 'http/1.1'] }),
  ]);
  return { id: resolver.id, dot, doh };
}

function reconcileDnsStatus(manifest, probeMap) {
  const next = structuredClone(manifest);
  for (const res of next.resolvers || []) {
    const p = probeMap.get(res.id);
    if (!p) continue;
    if (p.dot && p.dot.ok) {
      res.dot = {
        supported: true,
        tlsVersion: p.dot.tlsVersion,
        selectedGroup: p.dot.selectedGroup || 'Classical',
        pqKexSupported: Boolean(p.dot.pqKexSupported),
      };
    }
    if (p.doh && p.doh.ok) {
      res.doh = {
        supported: true,
        tlsVersion: p.doh.tlsVersion,
        selectedGroup: p.doh.selectedGroup || 'Classical',
        pqKexSupported: Boolean(p.doh.pqKexSupported),
      };
    }
  }
  return next;
}

module.exports = {
  queryDohJson,
  probeDnsResolver,
  reconcileDnsStatus,
};
