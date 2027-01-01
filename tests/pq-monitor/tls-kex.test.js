'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  buildClientHello,
  parseServerHello,
  reconcileTlsStatus,
} = require('../../scripts/pq-probes/tls-kex.js');

function buildMockServerHello({ groupId, cipher = 0x1301, hrr = false }) {
  const random = hrr
    ? Buffer.from('cf21ad74e59a6111be1d8c021e65b891c2a211167abb8c5e079e09e2c8a8339c', 'hex')
    : Buffer.alloc(32, 0x11);
  const extSv = Buffer.from([0x00, 0x2b, 0x00, 0x02, 0x03, 0x04]);
  const extKs = groupId != null
    ? Buffer.from([0x00, 0x33, 0x00, 0x04, (groupId >> 8) & 0xff, groupId & 0xff, 0x00, 0x00])
    : Buffer.alloc(0);
  const exts = Buffer.concat([extSv, extKs]);
  const extVec = Buffer.alloc(2 + exts.length);
  extVec.writeUInt16BE(exts.length, 0);
  exts.copy(extVec, 2);

  const body = Buffer.concat([
    Buffer.from([0x03, 0x03]),
    random,
    Buffer.from([0x00]),
    Buffer.from([(cipher >> 8) & 0xff, cipher & 0xff, 0x00]),
    extVec,
  ]);
  const hs = Buffer.concat([
    Buffer.from([0x02, (body.length >> 16) & 0xff, (body.length >> 8) & 0xff, body.length & 0xff]),
    body,
  ]);
  const rec = Buffer.alloc(5 + hs.length);
  rec[0] = 0x16;
  rec[1] = 0x03;
  rec[2] = 0x03;
  rec.writeUInt16BE(hs.length, 3);
  hs.copy(rec, 5);
  return rec;
}

test('fragmented SMTP replies wait for a complete final line before TLS', async (t) => {
  const socket = new (require('node:events').EventEmitter)();
  socket.destroy = t.mock.fn();
  socket.write = t.mock.fn();
  t.mock.method(require('node:net'), 'connect', () => socket);
  const pending = require('../../scripts/pq-probes/tls-kex.js').probeTlsEndpoint({
    host: 'example.test', starttls: 'smtp',
  });
  socket.emit('data', Buffer.from('220 OK\r\n'));
  socket.emit('data', Buffer.from('250-hello\r\n250 STAR'));
  assert.equal(socket.write.mock.callCount(), 1);
  socket.emit('data', Buffer.from('TTLS\r\n'));
  socket.emit('data', Buffer.from('220 OK\r\n'));
  const record = buildMockServerHello({ groupId: 0x001d });
  socket.emit('data', record.subarray(0, 4));
  socket.emit('data', record.subarray(4));
  socket.emit('close');
  assert.equal((await pending).ok, true);
  assert.equal(socket.destroy.mock.callCount(), 1);
});

test('buildClientHello produces valid TLS 1.3 ClientHello with X25519MLKEM768', () => {
  const pkt = buildClientHello({ serverName: 'example.com' });
  assert.equal(pkt[0], 0x16);
  assert.equal(pkt[5], 0x01);
  assert.ok(pkt.includes(Buffer.from('example.com', 'utf8')));
});

test('parseServerHello detects X25519MLKEM768, classical x25519, and HelloRetryRequest', () => {
  const pq = parseServerHello(buildMockServerHello({ groupId: 0x11ec, cipher: 0x1302 }));
  assert.equal(pq.ok, true);
  assert.equal(pq.tlsVersion, 'TLS 1.3');
  assert.equal(pq.selectedGroup, 'X25519MLKEM768');
  assert.equal(pq.pqKexSupported, true);

  const cl = parseServerHello(buildMockServerHello({ groupId: 0x001d }));
  assert.equal(cl.ok, true);
  assert.equal(cl.selectedGroup, 'x25519');
  assert.equal(cl.pqKexSupported, false);

  const hrr = parseServerHello(buildMockServerHello({ groupId: 0x11ec, hrr: true }));
  assert.equal(hrr.ok, true);
  assert.equal(hrr.isHelloRetryRequest, true);
  assert.equal(hrr.pqKexSupported, true);
});

test('reconcileTlsStatus updates live TLS targets while preserving failed probes', () => {
  const manifest = {
    domain: 'tls',
    targets: [
      { id: 'cf', host: 'cloudflare.com', selectedGroup: 'x25519', pqKexSupported: false },
      { id: 'gh', host: 'github.com', selectedGroup: 'x25519', pqKexSupported: false },
    ],
  };
  const probeMap = new Map([
    ['cf', { kex: { ok: true, tlsVersion: 'TLS 1.3', cipherSuite: 'TLS_AES_256_GCM_SHA384', selectedGroup: 'X25519MLKEM768', pqKexSupported: true }, cert: { ok: true, issuer: 'GTS', keySummary: 'RSA/ECC', pqCertSupported: false } }],
    ['gh', { kex: { ok: false, error: 'timeout' } }],
  ]);
  const next = reconcileTlsStatus(manifest, probeMap);
  assert.equal(next.targets[0].pqKexSupported, true);
  assert.equal(next.targets[0].selectedGroup, 'X25519MLKEM768');
  assert.equal(next.targets[1].pqKexSupported, false);
});
