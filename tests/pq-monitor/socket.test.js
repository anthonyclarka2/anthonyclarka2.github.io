'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const net = require('node:net');
const tls = require('node:tls');
const { probeSshHost } = require('../../scripts/pq-probes/ssh-kex.js');
const { probeTlsEndpoint, inspectTlsCertificate } = require('../../scripts/pq-probes/tls-kex.js');

const host = 'mail.example.test';
for (const [name, transport, start] of [
  ['SSH', net, (timeoutMs) => probeSshHost(host, timeoutMs)],
  ['TLS', net, (timeoutMs) => probeTlsEndpoint({ host, timeoutMs })],
  ['SMTP', net, (timeoutMs) => probeTlsEndpoint({ host, starttls: 'smtp', timeoutMs })],
  ['certificate', tls, (timeoutMs) => inspectTlsCertificate({ host, timeoutMs })],
]) {
  test(name + ' ends on EOF, close, error, inactivity or deadline exactly once', { timeout: 2000 }, async (t) => {
    let socket;
    t.mock.method(transport, 'connect', () => {
      socket = new EventEmitter();
      socket.destroy = t.mock.fn();
      socket.setTimeout = (ms, fn) => socket.once('timeout', fn);
      return socket;
    });
    for (const event of ['end', 'close', 'timeout', 'error', 'deadline']) {
      const outcome = start(30);
      if (event !== 'deadline') socket.emit(event, new Error('offline'));
      const result = await outcome;
      assert.equal(result.ok, false);
      assert.match(
        result.error,
        event === 'error' ? /offline/ : event === 'end' || event === 'close' ? /closed/i : /timed out/i
      );
      socket.emit('close');
      assert.equal(socket.destroy.mock.callCount(), 1);
    }
  });
  if (transport === net) {
    test(name + ' bounds accumulated partial responses', { timeout: 2000 }, async (t) => {
      const socket = new EventEmitter();
      socket.destroy = () => {};
      t.mock.method(net, 'connect', () => socket);
      const outcome = start(50);
      const chunk = Buffer.alloc(16384, 65);
      if (name === 'TLS') chunk.writeUInt16BE(65535, 3);
      for (let i = 0; i < 5; i++) socket.emit('data', chunk);
      assert.match((await outcome).error, /limit/);
    });
  }
}
