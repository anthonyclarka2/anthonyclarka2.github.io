'use strict';

const net = require('node:net');
const { fetchPolite } = require('./polite.js');

const PQ_KEX_RE = /mlkem|sntrup|kyber/i;
const PQ_KEY_RE = /mldsa|slhdsa|dilithium|sphincs/i;

/**
 * Parse an RFC 4253 binary SSH_MSG_KEXINIT packet and extract PQ algorithms.
 */
function parseKexInit(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 22) {
    return { ok: false, error: 'Buffer too short for SSH_MSG_KEXINIT' };
  }
  const packetLen = buffer.readUInt32BE(0);
  const paddingLen = buffer[4];
  if (packetLen < 18 || buffer.length < 4 + packetLen) {
    return { ok: false, error: 'Incomplete SSH packet' };
  }
  const payload = buffer.subarray(5, 4 + packetLen - paddingLen);
  if (payload.length < 17 || payload[0] !== 20) {
    return { ok: false, error: 'Packet is not SSH_MSG_KEXINIT (type 20)' };
  }

  let off = 17; // 1 byte msg type + 16 bytes cookie
  function readNameList() {
    if (off + 4 > payload.length) {
      throw new Error('Truncated name-list');
    }
    const len = payload.readUInt32BE(off);
    off += 4;
    if (off + len > payload.length) {
      throw new Error('Name-list exceeds payload');
    }
    const raw = payload.subarray(off, off + len).toString('utf8');
    off += len;
    return raw ? raw.split(',').filter(Boolean) : [];
  }

  try {
    const kexAlgorithms = readNameList();
    const hostKeyAlgorithms = readNameList();
    return {
      ok: true,
      kexAlgorithms,
      hostKeyAlgorithms,
      pqKex: kexAlgorithms.filter((a) => PQ_KEX_RE.test(a)),
      pqHostKeys: hostKeyAlgorithms.filter((a) => PQ_KEY_RE.test(a)),
    };
  } catch (err) {
    return { ok: false, error: err.message };
  }
}

function probeSshHost(host, timeoutMs = 6000) {
  return new Promise((resolve) => {
    const socket = net.connect({ host, port: 22, timeout: timeoutMs });
    let buf = Buffer.alloc(0);
    let banner = '';
    let settled = false;

    function done(result) {
      if (settled) return;
      settled = true;
      socket.destroy();
      resolve(result);
    }

    socket.on('connect', () => {
      socket.write('SSH-2.0-jarvisclark-pq-monitor\r\n');
    });

    socket.on('data', (chunk) => {
      buf = Buffer.concat([buf, chunk]);
      if (!banner) {
        const nl = buf.indexOf('\n');
        if (nl === -1) return;
        banner = buf.subarray(0, nl).toString('utf8').trim();
        buf = buf.subarray(nl + 1);
      }
      if (buf.length >= 5) {
        const packetLen = buf.readUInt32BE(0);
        if (buf.length >= 4 + packetLen) {
          const parsed = parseKexInit(buf);
          done({ host, banner, ...parsed });
        }
      }
    });

    socket.on('timeout', () => {
      done({ host, ok: false, error: 'SSH connection timed out' });
    });

    socket.on('error', (err) => {
      done({ host, ok: false, error: err.code || err.message });
    });
  });
}

async function fetchHomebrewOpenSsh(options) {
  const res = await fetchPolite('https://formulae.brew.sh/api/formula/openssh.json', {
    method: 'GET',
    readJson: true,
    timeoutMs: 8000,
    ...(options || {}),
  });
  if (!res.ok || !res.json || !res.json.versions) {
    return null;
  }
  return res.json.versions.stable || null;
}

/**
 * Produce an updated git manifest from probe results without mutating input.
 * Preserves last-known-good values for any host whose probe failed.
 */
function reconcileGitStatus(manifest, probeMap, brewVersion) {
  const next = structuredClone(manifest);

  for (const host of next.hosts) {
    const probe = probeMap.get(host.sshHost);
    if (!probe || !probe.ok) continue;
    if (probe.banner) {
      host.sshBanner = probe.banner;
    }
    if (Array.isArray(probe.pqKex)) {
      host.kex = {
        supported: probe.pqKex.length > 0,
        label: probe.pqKex.some((a) => /mlkem768/i.test(a)) ? 'KEX: mlkem768' : (probe.pqKex[0] || 'Classical'),
        algorithms: probe.pqKex,
      };
    }
  }

  if (brewVersion && next.components && next.components['homebrew-openssh']) {
    const comp = next.components['homebrew-openssh'];
    comp.subtitle = `/opt/homebrew/bin/ssh (OpenSSH ${brewVersion}) (#7)`;
    comp.summary = `Homebrew OpenSSH (${brewVersion}) supports standardized ssh-mldsa44-ed25519 authentication keys and defaults to mlkem768x25519-sha256 transport KEX without macOS crypto overrides.`;
  }

  return next;
}

module.exports = {
  parseKexInit,
  probeSshHost,
  fetchHomebrewOpenSsh,
  reconcileGitStatus,
};
