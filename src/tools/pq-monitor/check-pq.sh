#!/bin/sh
# macOS Git and OpenSSH diagnostic. Pass --card to query an OpenPGP card.
# Emits JSON to stdout for pasting into /pq-monitor/ ("Verify your Mac locally").
# GnuPG and its helpers can start agents and update local state.

set -eu

escape_lines() {
  LC_ALL=C tr '\000-\011\013-\037' ' ' | sed 's/\\/\\\\/g; s/"/\\"/g'
}

json_escape() {
  printf '%s' "$1" | escape_lines | tr '\n' ' '
}

lines_to_json_array() {
  escape_lines | awk 'NF {
    printf "%s\"%s\"", (n++ ? "," : ""), $0
  } END { if (!n) printf "" }'
}

inspect_ssh() {
  bin_path="$1"
  if [ ! -x "$bin_path" ]; then
    printf '{"present":false,"version":"","pqKeyAlgorithms":[],"pqKexAlgorithms":[]'
    return
  fi
  ver=$("$bin_path" -V 2>&1 | head -n 1 || true)
  keys=$("$bin_path" -Q key 2>/dev/null | grep -iE 'mldsa|slhdsa|dilithium|sphincs' | lines_to_json_array || true)
  kex=$("$bin_path" -Q kex 2>/dev/null | grep -iE 'mlkem|sntrup|kyber' | lines_to_json_array || true)
  printf '{"present":true,"version":"%s","pqKeyAlgorithms":[%s],"pqKexAlgorithms":[%s]' \
    "$(json_escape "$ver")" "$keys" "$kex"
}

apple_override=false
if [ -f /etc/ssh/crypto/apple.conf ] && grep -qE '^\s*KexAlgorithms\s+\^ecdh-' /etc/ssh/crypto/apple.conf 2>/dev/null; then
  apple_override=true
fi

mac_json="$(inspect_ssh /usr/bin/ssh),\"appleConfForcesClassicalKex\":$apple_override}"

brew_bin=""
if [ -x /opt/homebrew/bin/ssh ]; then
  brew_bin="/opt/homebrew/bin/ssh"
elif [ -x /usr/local/bin/ssh ]; then
  brew_bin="/usr/local/bin/ssh"
fi
if [ -n "$brew_bin" ]; then
  brew_json="$(inspect_ssh "$brew_bin")}"
else
  brew_json='{"present":false,"version":"","pqKeyAlgorithms":[],"pqKexAlgorithms":[]}'
fi

if command -v gpg >/dev/null 2>&1; then
  gpg_ver=$(gpg --version 2>/dev/null | head -n 1 | sed 's/gpg (GnuPG) //' || true)
  pub_raw=$(gpg --with-colons --list-config pubkeyname 2>/dev/null | sed 's/^cfg:pubkeyname://' | tr ';' '\n' || true)
  pub_arr=$(printf '%s\n' "$pub_raw" | lines_to_json_array)
  has_pq_sign=false
  if printf '%s\n' "$pub_raw" | grep -qiE 'mldsa|dilithium|slhdsa'; then
    has_pq_sign=true
  fi
  gpg_json=$(printf '{"present":true,"version":"%s","pubkeys":[%s],"hasPqSigning":%s}' \
    "$(json_escape "$gpg_ver")" "$pub_arr" "$has_pq_sign")
else
  gpg_json='{"present":false,"version":"","pubkeys":[],"hasPqSigning":false}'
fi

yk_present=false
yk_summary="OpenPGP card not checked. Use --card to request a check."
if [ "$#" -gt 0 ]; then
  if [ "$#" -ne 1 ] || [ "$1" != "--card" ]; then
    echo "Usage: sh check-pq.sh [--card]" >&2
    exit 2
  fi
  if command -v gpg >/dev/null 2>&1 && gpg --card-status >/dev/null 2>&1; then
    yk_present=true
    yk_summary="GnuPG detected an OpenPGP card. The model and capabilities are unknown."
  else
    yk_summary="Card status unavailable. Check GnuPG and the card connection."
  fi
fi

printf '{"macosOpenSsh":%s,"homebrewOpenSsh":%s,"gnupg":%s,"yubikey":{"present":%s,"summary":"%s"}}\n' \
  "$mac_json" "$brew_json" "$gpg_json" "$yk_present" "$(json_escape "$yk_summary")"
