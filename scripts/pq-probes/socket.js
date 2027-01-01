'use strict';

// A socket inactivity timeout alone cannot stop a slow stream of partial replies.
function watchProbe(socket, timeoutMs, resolve, onData) {
  let settled = false;
  let bytes = 0;
  const timeout = () => done({ ok: false, error: 'Probe timed out' });
  const deadline = setTimeout(timeout, timeoutMs);

  function done(result) {
    if (settled) return;
    settled = true;
    clearTimeout(deadline);
    socket.destroy();
    resolve(result);
  }

  const closed = () => done({ ok: false, error: 'Connection closed before a complete response' });
  socket.once('end', closed);
  socket.once('close', closed);
  socket.once('timeout', timeout);
  socket.on('error', (err) => done({ ok: false, error: err.code || err.message }));
  if (onData) {
    socket.on('data', (chunk) => {
      if (settled) return;
      bytes += chunk.length;
      if (bytes > 65536) return done({ ok: false, error: 'Probe response exceeds 64 KiB limit' });
      onData(chunk);
    });
  }
  return done;
}

module.exports = { watchProbe };
