'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { parseKexInit, reconcileGitStatus } = require('../../scripts/pq-probes/ssh-kex.js');

function buildKexInitPacket(kexList, hostKeyList) {
  const cookie = Buffer.alloc(16, 0xaa);
  function encodeNameList(items) {
    const str = items.join(',');
    const buf = Buffer.alloc(4 + Buffer.byteLength(str));
    buf.writeUInt32BE(Buffer.byteLength(str), 0);
    buf.write(str, 4, 'utf8');
    return buf;
  }
  const payload = Buffer.concat([
    Buffer.from([20]),
    cookie,
    encodeNameList(kexList),
    encodeNameList(hostKeyList),
  ]);
  const paddingLen = 8;
  const packetLen = 1 + payload.length + paddingLen;
  const header = Buffer.alloc(5);
  header.writeUInt32BE(packetLen, 0);
  header[4] = paddingLen;
  return Buffer.concat([header, payload, Buffer.alloc(paddingLen)]);
}

test('a fragmented banner and SSH packet complete before close', async (t) => {
  const socket = new (require('node:events').EventEmitter)();
  socket.destroy = t.mock.fn();
  t.mock.method(require('node:net'), 'connect', () => socket);
  const pending = require('../../scripts/pq-probes/ssh-kex.js').probeSshHost('example.test');
  const packet = buildKexInitPacket(['curve25519-sha256'], ['ssh-ed25519']);
  for (const byte of Buffer.concat([Buffer.from('SSH-2.0-example\r\n'), packet])) {
    socket.emit('data', Buffer.from([byte]));
  }
  socket.emit('close');
  assert.equal((await pending).ok, true);
  assert.equal(socket.destroy.mock.callCount(), 1);
});

test('parseKexInit extracts PQ KEX and PQ host key algorithms', () => {
  const pkt = buildKexInitPacket(
    ['mlkem768x25519-sha256', 'curve25519-sha256'],
    ['ssh-mldsa44-ed25519', 'ssh-ed25519']
  );
  const res = parseKexInit(pkt);
  assert.equal(res.ok, true);
  assert.deepEqual(res.pqKex, ['mlkem768x25519-sha256']);
  assert.deepEqual(res.pqHostKeys, ['ssh-mldsa44-ed25519']);
});

test('reconcileGitStatus updates live SSH banners/KEX and Homebrew version while preserving failed probes', () => {
  const manifest = {
    domain: 'git',
    lastChanged: '2026-12-01',
    components: {
      'homebrew-openssh': {
        id: 'homebrew-openssh',
        subtitle: '/opt/homebrew/bin/ssh (OpenSSH 10.6p2) (#7)',
        summary: 'old',
      },
    },
    hosts: [
      { id: 'github', sshHost: 'github.com', sshBanner: 'old', kex: { supported: false, label: 'Classical', algorithms: [] } },
      { id: 'gitlab', sshHost: 'gitlab.com', sshBanner: 'keep-me', kex: { supported: true, label: 'KEX: mlkem768', algorithms: ['mlkem768x25519-sha256'] } },
    ],
  };

  const probeMap = new Map([
    ['github.com', { ok: true, banner: 'SSH-2.0-new', pqKex: ['mlkem768x25519-sha256'] }],
    ['gitlab.com', { ok: false, error: 'timeout' }],
  ]);

  const next = reconcileGitStatus(manifest, probeMap, '10.6p3');
  assert.equal(next.hosts[0].sshBanner, 'SSH-2.0-new');
  assert.equal(next.hosts[0].kex.supported, true);
  assert.equal(next.hosts[1].sshBanner, 'keep-me');
  assert.match(next.components['homebrew-openssh'].subtitle, /10\.6p3/);
});
