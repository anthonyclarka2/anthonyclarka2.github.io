/**
 * Pure domain model for Post-Quantum Git & YubiKey compliance state.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.PqGitModel = factory();
  }
})(typeof self !== 'undefined' ? self : globalThis, function () {
  'use strict';

  const MAX_AUDIT_BYTES = 65536;
  const REQUIRED_COMPONENTS = [
    'yubikey-storage',
    'yubikey-commit-sign',
    'gpg-agent',
    'macos-openssh',
    'homebrew-openssh',
  ];

  function isHttpsUrl(value) {
    return typeof value === 'string' && /^https:\/\/[^\s]+$/i.test(value);
  }

  function validateManifest(manifest) {
    const errors = [];
    if (!manifest || typeof manifest !== 'object') {
      return { ok: false, errors: ['Manifest must be an object'] };
    }
    if (!Array.isArray(manifest.hosts) || manifest.hosts.length === 0) {
      errors.push('hosts must be a non-empty array');
    }
    if (!manifest.components || typeof manifest.components !== 'object') {
      errors.push('components must be an object');
    } else {
      for (const id of REQUIRED_COMPONENTS) {
        const comp = manifest.components[id];
        if (!comp) {
          errors.push(`Missing component: ${id}`);
          continue;
        }
        if (typeof comp.compliant !== 'boolean') {
          errors.push(`Component ${id}.compliant must be boolean`);
        }
        if (!isHttpsUrl(comp.docUrl)) {
          errors.push(`Component ${id}.docUrl must be an https:// URL`);
        }
      }
    }

    if (Array.isArray(manifest.hosts)) {
      manifest.hosts.forEach((host, i) => {
        if (!host || typeof host.id !== 'string' || !host.name) {
          errors.push(`Host at index ${i} missing id or name`);
          return;
        }
        for (const gate of ['commitVerify', 'sshAuth']) {
          const g = host[gate];
          if (!g || typeof g.compliant !== 'boolean' || !isHttpsUrl(g.docUrl)) {
            errors.push(`Host ${host.id}.${gate} must have boolean compliant and https:// docUrl`);
          }
        }
      });
    }

    return { ok: errors.length === 0, errors };
  }

  function stepHost(hosts, currentId, delta) {
    if (!Array.isArray(hosts) || hosts.length === 0) {
      return null;
    }
    const idx = hosts.findIndex((h) => h.id === currentId);
    if (idx === -1) {
      return hosts[0];
    }
    const nextIdx = (idx + delta + hosts.length) % hosts.length;
    return hosts[nextIdx];
  }

  function parseLocalAudit(rawText) {
    if (typeof rawText !== 'string' || !rawText.trim()) {
      return { ok: false, error: 'Paste JSON output from check-pq.sh first.' };
    }
    if (rawText.length > MAX_AUDIT_BYTES) {
      return { ok: false, error: 'Audit JSON exceeds 64 KB size limit.' };
    }

    let parsed;
    try {
      parsed = JSON.parse(rawText);
    } catch {
      return { ok: false, error: 'Invalid JSON. Run sh src/tools/pq-monitor/check-pq.sh and paste the full output.' };
    }

    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { ok: false, error: 'Audit payload must be a JSON object.' };
    }

    const nodes = {};

    if (parsed.macosOpenSsh && typeof parsed.macosOpenSsh === 'object') {
      const m = parsed.macosOpenSsh;
      const keys = Array.isArray(m.pqKeyAlgorithms) ? m.pqKeyAlgorithms.map(String) : [];
      const kex = Array.isArray(m.pqKexAlgorithms) ? m.pqKexAlgorithms.map(String) : [];
      const appleCaveat = m.appleConfForcesClassicalKex
        ? 'Detected /etc/ssh/crypto/apple.conf forcing classical ^ecdh-sha2-nistp256 unless overridden in ~/.ssh/config.'
        : null;
      nodes['macos-openssh'] = {
        compliant: m.present ? keys.length > 0 : false,
        localStatus: m.present
          ? `Local ${m.version || 'macOS ssh'}: ${keys.length} PQ key alg(s), ${kex.length} PQ KEX alg(s).`
          : 'Local /usr/bin/ssh not detected.',
        localCaveat: appleCaveat,
      };
    }

    if (parsed.homebrewOpenSsh && typeof parsed.homebrewOpenSsh === 'object') {
      const b = parsed.homebrewOpenSsh;
      const keys = Array.isArray(b.pqKeyAlgorithms) ? b.pqKeyAlgorithms.map(String) : [];
      const kex = Array.isArray(b.pqKexAlgorithms) ? b.pqKexAlgorithms.map(String) : [];
      nodes['homebrew-openssh'] = {
        compliant: b.present ? keys.length > 0 : false,
        localStatus: b.present
          ? `Local ${b.version || 'Homebrew ssh'}: ${keys.length} PQ key alg(s), ${kex.length} PQ KEX alg(s).`
          : 'Homebrew OpenSSH not installed at /opt/homebrew/bin/ssh or /usr/local/bin/ssh.',
        localCaveat: null,
      };
    }

    if (parsed.gnupg && typeof parsed.gnupg === 'object') {
      const g = parsed.gnupg;
      const pubkeys = Array.isArray(g.pubkeys) ? g.pubkeys.map(String) : [];
      nodes['gpg-agent'] = {
        compliant: Boolean(g.hasPqSigning),
        localStatus: g.present
          ? `Local GnuPG ${g.version || ''}: Pubkey [${pubkeys.join(', ')}] (PQ signing: ${g.hasPqSigning ? 'yes' : 'no'}).`
          : 'Local gpg binary not found.',
        localCaveat: null,
      };
    }

    if (parsed.yubikey && typeof parsed.yubikey === 'object') {
      const y = parsed.yubikey;
      const msg = y.summary ? String(y.summary) : (y.present ? 'YubiKey detected.' : 'No YubiKey detected.');
      nodes['yubikey-storage'] = {
        compliant: false,
        localStatus: msg,
        localCaveat: null,
      };
      nodes['yubikey-commit-sign'] = {
        compliant: false,
        localStatus: msg,
        localCaveat: null,
      };
    }

    if (Object.keys(nodes).length === 0) {
      return { ok: false, error: 'JSON did not contain macosOpenSsh, homebrewOpenSsh, gnupg, or yubikey fields.' };
    }

    return { ok: true, overlay: { nodes } };
  }

  function applyLocal(node, localOverlay) {
    const patch = localOverlay && localOverlay.nodes && localOverlay.nodes[node.id];
    if (!patch) {
      return node;
    }
    const caveats = Array.isArray(node.caveats) ? node.caveats.slice() : [];
    if (patch.localCaveat) {
      caveats.unshift(patch.localCaveat);
    }
    return Object.assign({}, node, {
      compliant: typeof patch.compliant === 'boolean' ? patch.compliant : node.compliant,
      localStatus: patch.localStatus || null,
      localApplied: true,
      caveats,
    });
  }

  function resolveViewState(manifest, options) {
    const opts = options || {};
    const hosts = manifest.hosts || [];
    const hostIdx = Math.max(0, hosts.findIndex((h) => h.id === opts.hostId));
    const host = hosts[hostIdx] || hosts[0];
    const overlay = opts.localOverlay || null;

    const components = {};
    for (const key of Object.keys(manifest.components)) {
      components[key] = applyLocal(manifest.components[key], overlay);
    }

    const gitCommitNode = {
      id: 'git-commit',
      title: 'Signed Git Commit',
      shortTitle: 'Git Commit',
      subtitle: 'Local PQ OpenPGP commit (#2)',
      verificationMethod: 'spec-and-release',
      compliant: components['yubikey-commit-sign'].compliant && components['gpg-agent'].compliant,
      algorithms: ['OpenPGP gpgsig header'],
      summary: 'A Git commit signed by a YubiKey-resident PQ subkey via gpg-agent requires both hardware PQ subkey storage and GnuPG PQ signing.',
      caveats: components['yubikey-commit-sign'].caveats,
      docUrl: components['yubikey-commit-sign'].docUrl,
    };

    const hostCommitNode = {
      id: 'host-commit',
      title: `${host.name} — Commit Verification`,
      shortTitle: 'Commit Verification',
      subtitle: `Remote verification on ${host.name}`,
      verificationMethod: host.commitVerify.verificationMethod || 'spec-and-release',
      compliant: host.commitVerify.compliant,
      summary: host.commitVerify.summary,
      docUrl: host.commitVerify.docUrl,
      caveats: [],
    };

    const hostSshNode = {
      id: 'host-ssh',
      title: `${host.name} — git+ssh Auth`,
      shortTitle: 'git+ssh Auth',
      subtitle: `SSH access on ${host.sshHost}`,
      verificationMethod: host.sshAuth.verificationMethod || 'spec-and-release',
      compliant: host.sshAuth.compliant,
      kex: host.kex,
      summary: host.sshAuth.summary,
      docUrl: host.sshAuth.docUrl,
      secondaryDocUrl: host.sshAuth.kexDocUrl || null,
      caveats: host.sshBanner ? [`Live SSH banner observed: ${host.sshBanner}`] : [],
    };

    const allNodes = {
      'yubikey-storage': components['yubikey-storage'],
      'yubikey-commit-sign': components['yubikey-commit-sign'],
      'gpg-agent': components['gpg-agent'],
      'git-commit': gitCommitNode,
      'macos-openssh': components['macos-openssh'],
      'homebrew-openssh': components['homebrew-openssh'],
      'host-commit': hostCommitNode,
      'host-ssh': hostSshNode,
    };

    const selectedId = allNodes[opts.selectedNodeId] ? opts.selectedNodeId : 'yubikey-storage';
    const anyClientSshReady = components['macos-openssh'].compliant || components['homebrew-openssh'].compliant;

    return {
      lastVerified: manifest.lastChanged || manifest.lastVerified,
      hosts,
      host,
      hostIndex: hostIdx,
      hostCount: hosts.length,
      nodes: allNodes,
      selectedNodeId: selectedId,
      selectedNode: allNodes[selectedId],
      hasLocalOverlay: Boolean(overlay),
      chains: {
        commitSigningReady: Boolean(
          components['yubikey-storage'].compliant &&
          components['yubikey-commit-sign'].compliant &&
          components['gpg-agent'].compliant &&
          hostCommitNode.compliant
        ),
        sshAuthReady: Boolean(anyClientSshReady && hostSshNode.compliant),
        transportKexReady: Boolean(
          (components['macos-openssh'].kex.supported || components['homebrew-openssh'].kex.supported) &&
          host.kex &&
          host.kex.supported
        ),
      },
    };
  }

  return {
    validateManifest,
    stepHost,
    parseLocalAudit,
    resolveViewState,
  };
});
