'use strict';

const crypto = require('node:crypto');
const net = require('node:net');
const tls = require('node:tls');

const HRR_RANDOM_HEX = 'cf21ad74e59a6111be1d8c021e65b891c2a211167abb8c5e079e09e2c8a8339c';

const GROUP_NAMES = {
  0x11ec: 'X25519MLKEM768',
  0x11eb: 'SecP256r1MLKEM768',
  0x6399: 'X25519Kyber768Draft00',
  0x001d: 'x25519',
  0x0017: 'secp256r1',
  0x0018: 'secp384r1',
};

const PQ_GROUP_IDS = new Set([0x11ec, 0x11eb, 0x6399]);

const CIPHER_NAMES = {
  0x1301: 'TLS_AES_128_GCM_SHA256',
  0x1302: 'TLS_AES_256_GCM_SHA384',
  0x1303: 'TLS_CHACHA20_POLY1305_SHA256',
};

function u16(n) {
  const b = Buffer.alloc(2);
  b.writeUInt16BE(n, 0);
  return b;
}

function u24(n) {
  const b = Buffer.alloc(3);
  b[0] = (n >> 16) & 0xff;
  b[1] = (n >> 8) & 0xff;
  b[2] = n & 0xff;
  return b;
}

function vec16(buf) {
  return Buffer.concat([u16(buf.length), buf]);
}

function generateHybridKeyShares() {
  const shares = [];
  let x25519Pub = null;
  try {
    const xk = crypto.generateKeyPairSync('x25519');
    const der = xk.publicKey.export({ type: 'spki', format: 'der' });
    x25519Pub = der.subarray(der.length - 32);
  } catch {
    x25519Pub = null;
  }

  try {
    const mlk = crypto.generateKeyPairSync('ml-kem-768');
    const mlDer = mlk.publicKey.export({ type: 'spki', format: 'der' });
    const mlPub = mlDer.subarray(mlDer.length - 1184);
    if (x25519Pub && mlPub.length === 1184) {
      // RFC / draft-ietf-tls-ecdhe-mlkem: X25519MLKEM768 share = ML-KEM-768 ek (1184) || X25519 (32)
      shares.push({ group: 0x11ec, key: Buffer.concat([mlPub, x25519Pub]) });
    }
  } catch {
    // Runtime without ml-kem-768 falls back to X25519 + HRR observation.
  }

  if (x25519Pub) {
    shares.push({ group: 0x001d, key: x25519Pub });
  }
  return shares;
}

/**
 * Build a minimal RFC 8446 TLS 1.3 ClientHello advertising X25519MLKEM768 + classical groups.
 */
function buildClientHello(options) {
  const opts = options || {};
  const serverName = opts.serverName || 'example.com';
  const alpnList = Array.isArray(opts.alpn) ? opts.alpn : ['h2', 'http/1.1'];
  const shares = Array.isArray(opts.shares) ? opts.shares : generateHybridKeyShares();

  const random = crypto.randomBytes(32);
  const sessionId = crypto.randomBytes(32);
  const cipherSuites = Buffer.concat([u16(0x1301), u16(0x1302), u16(0x1303)]);

  // Extension: server_name (0x0000)
  const hostBuf = Buffer.from(serverName, 'utf8');
  const sniEntry = Buffer.concat([Buffer.from([0x00]), u16(hostBuf.length), hostBuf]);
  const sniExt = Buffer.concat([u16(0x0000), vec16(vec16(sniEntry))]);

  // Extension: supported_versions (0x002b) -> TLS 1.3 (0x0304)
  const svBody = Buffer.concat([Buffer.from([0x02]), u16(0x0304)]);
  const svExt = Buffer.concat([u16(0x002b), vec16(svBody)]);

  // Extension: supported_groups (0x000a)
  const groups = [0x11ec, 0x11eb, 0x6399, 0x001d, 0x0017];
  const groupsBody = vec16(Buffer.concat(groups.map(u16)));
  const groupsExt = Buffer.concat([u16(0x000a), vec16(groupsBody)]);

  // Extension: signature_algorithms (0x000d)
  const sigAlgs = [0x0403, 0x0804, 0x0805, 0x0806, 0x0503, 0x0807];
  const sigExt = Buffer.concat([u16(0x000d), vec16(vec16(Buffer.concat(sigAlgs.map(u16))))]);

  // Extension: key_share (0x0033)
  const shareEntries = Buffer.concat(
    shares.map((s) => Buffer.concat([u16(s.group), vec16(s.key)]))
  );
  const keyShareExt = Buffer.concat([u16(0x0033), vec16(vec16(shareEntries))]);

  const extList = [sniExt, svExt, groupsExt, sigExt, keyShareExt];

  if (alpnList.length > 0) {
    const alpnEntries = Buffer.concat(
      alpnList.map((proto) => {
        const pb = Buffer.from(proto, 'utf8');
        return Buffer.concat([Buffer.from([pb.length]), pb]);
      })
    );
    extList.push(Buffer.concat([u16(0x0010), vec16(vec16(alpnEntries))]));
  }

  const extensions = vec16(Buffer.concat(extList));
  const helloBody = Buffer.concat([
    u16(0x0303), // legacy_version TLS 1.2
    random,
    Buffer.from([sessionId.length]),
    sessionId,
    vec16(cipherSuites),
    Buffer.from([0x01, 0x00]), // compression_methods: null
    extensions,
  ]);

  const handshake = Buffer.concat([Buffer.from([0x01]), u24(helloBody.length), helloBody]);
  return Buffer.concat([Buffer.from([0x16]), u16(0x0301), u16(handshake.length), handshake]);
}

/**
 * Parse a TLS ServerHello / HelloRetryRequest record and extract negotiated group & cipher.
 */
function parseServerHello(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 5) {
    return { ok: false, error: 'Buffer too short for TLS record' };
  }
  const contentType = buffer[0];
  if (contentType === 0x15) {
    const alertDesc = buffer.length >= 7 ? buffer[6] : 0;
    return { ok: false, error: `TLS alert received (code ${alertDesc})` };
  }
  if (contentType !== 0x16) {
    return { ok: false, error: `Unexpected TLS record type 0x${contentType.toString(16)}` };
  }

  const recordLen = buffer.readUInt16BE(3);
  if (buffer.length < 5 + recordLen) {
    return { ok: false, error: 'Incomplete TLS record' };
  }
  const hs = buffer.subarray(5, 5 + recordLen);
  if (hs.length < 4 || hs[0] !== 0x02) {
    return { ok: false, error: 'Handshake message is not ServerHello' };
  }

  const hsLen = (hs[1] << 16) | (hs[2] << 8) | hs[3];
  if (hs.length < 4 + hsLen || hsLen < 38) {
    return { ok: false, error: 'Truncated ServerHello body' };
  }

  let off = 4;
  const legacyVersion = hs.readUInt16BE(off);
  off += 2;
  const serverRandom = hs.subarray(off, off + 32).toString('hex');
  off += 32;
  const isHelloRetryRequest = serverRandom === HRR_RANDOM_HEX;

  const sidLen = hs[off];
  off += 1 + sidLen;
  if (off + 3 > hs.length) {
    return { ok: false, error: 'Truncated ServerHello after session_id' };
  }
  const cipherSuite = hs.readUInt16BE(off);
  off += 3; // cipherSuite (2) + compression (1)

  let selectedVersion = legacyVersion;
  let selectedGroupId = null;

  if (off + 2 <= hs.length) {
    const extTotalLen = hs.readUInt16BE(off);
    off += 2;
    const extEnd = Math.min(hs.length, off + extTotalLen);
    while (off + 4 <= extEnd) {
      const extType = hs.readUInt16BE(off);
      const extLen = hs.readUInt16BE(off + 2);
      off += 4;
      if (off + extLen > extEnd) break;
      const extData = hs.subarray(off, off + extLen);
      off += extLen;

      if (extType === 0x002b && extData.length >= 2) {
        selectedVersion = extData.readUInt16BE(0);
      } else if (extType === 0x0033 && extData.length >= 2) {
        selectedGroupId = extData.readUInt16BE(0);
      }
    }
  }

  const groupName = selectedGroupId != null
    ? (GROUP_NAMES[selectedGroupId] || `0x${selectedGroupId.toString(16)}`)
    : null;

  return {
    ok: true,
    isHelloRetryRequest,
    tlsVersion: selectedVersion === 0x0304 ? 'TLS 1.3' : `0x${selectedVersion.toString(16)}`,
    cipherSuite: CIPHER_NAMES[cipherSuite] || `0x${cipherSuite.toString(16)}`,
    selectedGroupId,
    selectedGroup: groupName,
    pqKexSupported: selectedGroupId != null && PQ_GROUP_IDS.has(selectedGroupId),
  };
}

function probeTlsEndpoint(target) {
  const host = target.host;
  const port = target.port || 443;
  const servername = target.servername || host;
  const alpn = target.alpn || ['h2', 'http/1.1'];
  const starttls = target.starttls || null;
  const timeoutMs = target.timeoutMs || 7000;

  return new Promise((resolve) => {
    const socket = net.connect({ host, port, timeout: timeoutMs });
    let tlsBuf = Buffer.alloc(0);
    let smtpStage = starttls === 'smtp' ? 'banner' : 'tls';
    let textBuf = '';
    let settled = false;

    function done(result) {
      if (settled) return;
      settled = true;
      socket.destroy();
      resolve({ host, port, servername, ...result });
    }

    function sendClientHello() {
      const ch = buildClientHello({ serverName: servername, alpn });
      socket.write(ch);
    }

    socket.on('connect', () => {
      if (smtpStage === 'tls') {
        sendClientHello();
      }
    });

    socket.on('data', (chunk) => {
      if (smtpStage !== 'tls') {
        textBuf += chunk.toString('utf8');
        if (!textBuf.includes('\n')) return;
        const lines = textBuf.split(/\r?\n/);
        const lastComplete = lines.filter(Boolean).pop() || '';
        if (!/^\d{3} /.test(lastComplete)) return;

        const code = Number(lastComplete.slice(0, 3));
        textBuf = '';
        if (smtpStage === 'banner') {
          if (code !== 220) {
            done({ ok: false, error: `SMTP banner error (${code})` });
            return;
          }
          smtpStage = 'ehlo';
          socket.write('EHLO jarvisclark-pq-monitor\r\n');
        } else if (smtpStage === 'ehlo') {
          if (code !== 250) {
            done({ ok: false, error: `SMTP EHLO rejected (${code})` });
            return;
          }
          smtpStage = 'starttls';
          socket.write('STARTTLS\r\n');
        } else if (smtpStage === 'starttls') {
          if (code !== 220) {
            done({ ok: false, error: `SMTP STARTTLS not available (${code})` });
            return;
          }
          smtpStage = 'tls';
          sendClientHello();
        }
        return;
      }

      tlsBuf = Buffer.concat([tlsBuf, chunk]);
      if (tlsBuf.length >= 5) {
        const recLen = tlsBuf.readUInt16BE(3);
        if (tlsBuf.length >= 5 + recLen) {
          const parsed = parseServerHello(tlsBuf);
          done(parsed);
        }
      }
    });

    socket.on('timeout', () => {
      done({ ok: false, error: 'TLS probe timed out' });
    });

    socket.on('error', (err) => {
      done({ ok: false, error: err.code || err.message });
    });
  });
}

function inspectTlsCertificate(target) {
  const host = target.host;
  const port = target.port || 443;
  const servername = target.servername || host;
  const timeoutMs = target.timeoutMs || 6000;

  return new Promise((resolve) => {
    const socket = tls.connect(
      { host, port, servername, rejectUnauthorized: true },
      () => {
        const cert = socket.getPeerCertificate(false);
        const keyType = cert && cert.pubkey ? 'RSA/ECC' : 'Unknown';
        const issuer = cert && cert.issuer ? (cert.issuer.O || cert.issuer.CN || 'Unknown') : 'Unknown';
        const bits = cert && cert.bits ? cert.bits : null;
        const pqCertSupported = Boolean(
          cert && cert.asn1Curve && /mldsa|slhdsa|dilithium/i.test(String(cert.asn1Curve))
        );
        socket.end();
        resolve({
          ok: true,
          issuer,
          keySummary: bits ? `${keyType} (${bits}-bit)` : keyType,
          pqCertSupported,
        });
      }
    );
    socket.setTimeout(timeoutMs, () => {
      socket.destroy();
      resolve({ ok: false, error: 'Certificate inspection timed out' });
    });
    socket.on('error', (err) => {
      resolve({ ok: false, error: err.code || err.message });
    });
  });
}

function reconcileTlsStatus(manifest, probeMap) {
  const next = structuredClone(manifest);
  for (const target of next.targets || []) {
    const res = probeMap.get(target.id);
    if (!res || !res.kex || !res.kex.ok) continue;
    target.tlsVersion = res.kex.tlsVersion;
    target.cipherSuite = res.kex.cipherSuite;
    target.selectedGroup = res.kex.selectedGroup || 'Classical';
    target.pqKexSupported = Boolean(res.kex.pqKexSupported);
    if (res.cert && res.cert.ok) {
      target.certIssuer = res.cert.issuer;
      target.certKeySummary = res.cert.keySummary;
      target.pqCertSupported = Boolean(res.cert.pqCertSupported);
    }
  }
  return next;
}

module.exports = {
  GROUP_NAMES,
  PQ_GROUP_IDS,
  buildClientHello,
  parseServerHello,
  probeTlsEndpoint,
  inspectTlsCertificate,
  reconcileTlsStatus,
};
