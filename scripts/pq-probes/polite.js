'use strict';

const USER_AGENT = 'jarvisclark-pq-monitor/1.0 (+https://jarvisclark.com/pq-monitor/)';

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Run async tasks with bounded concurrency and per-host pacing.
 * Ensures we never burst or overwhelm upstream servers.
 */
async function runWithConcurrency(items, worker, options) {
  const opts = options || {};
  const maxConcurrency = Math.max(1, Math.min(2, opts.maxConcurrency ?? 2));
  const minDelayMs = Math.max(0, opts.minDelayMs ?? 600);
  const getHost = typeof opts.getHost === 'function' ? opts.getHost : () => 'default';
  const nowFn = typeof opts.now === 'function' ? opts.now : () => Date.now();
  const sleepFn = typeof opts.sleep === 'function' ? opts.sleep : sleep;

  const list = Array.from(items || []);
  const results = new Array(list.length);
  const lastHostStart = new Map();
  let nextIdx = 0;

  // Serialize per-host pacing reservations so concurrent workers never start
  // two requests to the same host within minDelayMs.
  let pacingChain = Promise.resolve();
  function reserveHostSlot(host) {
    const p = pacingChain.then(async () => {
      const prev = lastHostStart.get(host);
      const now = nowFn();
      if (prev !== undefined) {
        const wait = minDelayMs - (now - prev);
        if (wait > 0) {
          await sleepFn(wait);
        }
      }
      lastHostStart.set(host, nowFn());
    });
    pacingChain = p.catch(() => {});
    return p;
  }

  async function runNext() {
    while (true) {
      const idx = nextIdx;
      nextIdx += 1;
      if (idx >= list.length) {
        return;
      }
      const item = list[idx];
      const host = String(getHost(item) || 'default');
      await reserveHostSlot(host);
      results[idx] = await worker(item, idx);
    }
  }

  const workers = [];
  const count = Math.min(maxConcurrency, list.length);
  for (let i = 0; i < count; i += 1) {
    workers.push(runNext());
  }
  await Promise.all(workers);
  return results;
}

/**
 * Polite HTTP documentation/release check with User-Agent, conditional validators,
 * HEAD -> GET fallback on 405/501, and zero retries on 429/403.
 */
async function fetchPolite(url, options) {
  const opts = options || {};
  const method = (opts.method || 'HEAD').toUpperCase();
  const fallbackGet = opts.fallbackGet !== false;
  const timeoutMs = opts.timeoutMs ?? 8000;
  const retryOnce = opts.retryOnce !== false;
  const fetchImpl = opts.fetchImpl || fetch;
  const sleepFn = typeof opts.sleep === 'function' ? opts.sleep : sleep;
  const validator = opts.validator || null;

  function buildHeaders(useValidators) {
    const headers = { 'User-Agent': USER_AGENT };
    if (useValidators && validator) {
      if (validator.etag) headers['If-None-Match'] = validator.etag;
      if (validator.lastModified) headers['If-Modified-Since'] = validator.lastModified;
    }
    if (opts.headers) {
      Object.assign(headers, opts.headers);
    }
    return headers;
  }

  async function attempt(reqMethod, canRetry) {
    try {
      const resp = await fetchImpl(url, {
        method: reqMethod,
        redirect: 'follow',
        headers: buildHeaders(true),
        signal: AbortSignal.timeout(timeoutMs),
      });

      if (resp.status === 304) {
        return {
          url,
          ok: true,
          status: 304,
          notModified: true,
          etag: resp.headers.get('etag') || (validator && validator.etag) || null,
          lastModified: resp.headers.get('last-modified') || (validator && validator.lastModified) || null,
        };
      }

      if ((resp.status === 405 || resp.status === 501) && reqMethod === 'HEAD' && fallbackGet) {
        return attempt('GET', canRetry);
      }

      // Never retry rate-limits or blocks.
      if (resp.status === 429 || resp.status === 403) {
        return {
          url,
          ok: false,
          status: resp.status,
          notModified: false,
          blockedOrLimited: true,
          etag: null,
          lastModified: null,
        };
      }

      const ok = resp.status >= 200 && resp.status < 400;
      const out = {
        url,
        ok,
        status: resp.status,
        notModified: false,
        etag: resp.headers.get('etag') || null,
        lastModified: resp.headers.get('last-modified') || null,
      };
      if (opts.readJson && ok) {
        out.json = await resp.json();
      } else if (opts.readText && ok) {
        out.text = await resp.text();
      }
      return out;
    } catch (err) {
      if (canRetry) {
        await sleepFn(500);
        return attempt(reqMethod, false);
      }
      return {
        url,
        ok: false,
        status: null,
        notModified: false,
        error: err && err.message ? err.message : String(err),
      };
    }
  }

  return attempt(method, retryOnce);
}

/**
 * Strip volatile heartbeat fields so semantic comparisons ignore run timestamps.
 */
function stripVolatileFields(value) {
  if (Array.isArray(value)) {
    return value.map(stripVolatileFields);
  }
  if (value && typeof value === 'object') {
    const out = {};
    for (const key of Object.keys(value).sort()) {
      if (key === 'lastChecked' || key === 'lastChanged' || key === 'lastVerified' || key === 'sshBanner') {
        continue;
      }
      out[key] = stripVolatileFields(value[key]);
    }
    return out;
  }
  return value;
}

function semanticEqual(a, b) {
  return JSON.stringify(stripVolatileFields(a)) === JSON.stringify(stripVolatileFields(b));
}

module.exports = {
  USER_AGENT,
  sleep,
  runWithConcurrency,
  fetchPolite,
  stripVolatileFields,
  semanticEqual,
};
