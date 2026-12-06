'use strict';

// ATProto base32-sortable alphabet (RFC 4648 lowercase subset used by TIDs).
const B32_CHARS = '234567abcdefghijklmnopqrstuvwxyz';
const TID_REGEX = /^[234567a-j][234567a-z]{12}$/;

/**
 * Generate a 13-character ATProto TID (Timestamp Identifier) from a microsecond
 * timestamp and 10-bit clock ID. Keeps MSB = 0 as required by the TID spec.
 */
function generateTid(nowUs, clockId) {
  const micros = BigInt(nowUs !== undefined ? nowUs : Date.now() * 1000);
  const clk = BigInt((clockId !== undefined ? clockId : Math.floor(Math.random() * 1024)) & 0x3ff);
  // Mask timestamp to 53 bits so bit 63 stays 0.
  const value = ((micros & ((1n << 53n) - 1n)) << 10n) | clk;

  let out = '';
  let v = value;
  for (let i = 0; i < 13; i += 1) {
    out = B32_CHARS[Number(v & 31n)] + out;
    v >>= 5n;
  }
  return out;
}

/**
 * Validate an ATProto TID string (13 chars, base32-sortable, first char 2-7/a-j).
 */
function isValidTid(value) {
  return typeof value === 'string' && TID_REGEX.test(value);
}

module.exports = {
  B32_CHARS,
  generateTid,
  isValidTid,
};
