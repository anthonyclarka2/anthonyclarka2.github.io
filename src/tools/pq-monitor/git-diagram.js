/**
 * Pure SVG architecture renderer for the Post-Quantum Git & YubiKey flow.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.PqGitDiagram = factory();
  }
})(typeof self !== 'undefined' ? self : globalThis, function () {
  'use strict';

  function escapeXml(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function renderBadge(node, x, y, radius) {
    const r = radius || 11;
    const ok = Boolean(node.compliant);
    const cls = ok ? 'svg-badge badge-compliant' : 'svg-badge badge-noncompliant';
    const label = `${node.title}: ${ok ? 'Compliant' : 'Not compliant'}. Open official documentation`;
    const icon = ok
      ? '<path class="badge-icon" d="M-4 0.5 L-1.2 3.3 L4.2 -3.2" fill="none" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"/>'
      : '<path class="badge-icon" d="M-3.8 -3.8 L3.8 3.8 M3.8 -3.8 L-3.8 3.8" fill="none" stroke-width="2.1" stroke-linecap="round"/>';

    return (
      `<a class="${cls}" href="${escapeXml(node.docUrl)}" target="_blank" rel="noopener noreferrer" ` +
      `aria-label="${escapeXml(label)}" data-badge-node="${escapeXml(node.id)}">` +
      `<g transform="translate(${x}, ${y})">` +
      `<circle class="badge-ring" r="${r}" stroke-width="1.7"/>` +
      icon +
      `<title>${escapeXml(label)}</title>` +
      `</g></a>`
    );
  }

  function renderKexPill(kex, x, y) {
    if (!kex || !kex.supported) {
      return '';
    }
    return (
      `<g class="kex-pill" transform="translate(${x}, ${y})">` +
      `<rect width="104" height="19" rx="9.5"/>` +
      `<text x="52" y="13" text-anchor="middle" font-size="10.5" class="mono kex-pill-text">${escapeXml(kex.label)}</text>` +
      `</g>`
    );
  }

  function selectedAttr(viewState, nodeId) {
    return viewState.selectedNodeId === nodeId ? ' is-selected' : '';
  }

  function renderSvg(viewState) {
    const n = viewState.nodes;
    const host = viewState.host;
    const ykSign = n['yubikey-commit-sign'];
    const ykAuth = n['yubikey-storage'];
    const gpgAgent = n['gpg-agent'];
    const gitCommit = n['git-commit'];
    const macSsh = n['macos-openssh'];
    const brewSsh = n['homebrew-openssh'];
    const hostCommit = n['host-commit'];
    const hostSsh = n['host-ssh'];

    return `<svg id="pq-diagram-svg" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 980 390" class="diagram-svg" role="img" aria-labelledby="svg-title svg-desc">
  <title id="svg-title">Post-Quantum Git and YubiKey Compliance Diagram</title>
  <desc id="svg-desc">Data flow from YubiKey OpenPGP signing and authentication subkeys to gpg-agent, branching to a signed Git commit and OpenSSH clients, then connecting to ${escapeXml(host.name)}.</desc>
  <defs>
    <marker id="pq-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6.5" markerHeight="6.5" orient="auto-start-reverse">
      <path d="M 1 1.5 L 8.5 5 L 1 8.5" fill="none" class="svg-arrow-head" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>
    </marker>
    <pattern id="pq-dots" width="24" height="24" patternUnits="userSpaceOnUse">
      <circle cx="2" cy="2" r="1" class="svg-dot"/>
    </pattern>
  </defs>

  <rect width="980" height="390" rx="14" class="svg-canvas"/>
  <rect width="980" height="390" rx="14" class="svg-dots-layer" fill="url(#pq-dots)"/>

  <g transform="translate(26, 46)">
    <rect x="-12" y="106" width="16" height="72" rx="3" class="svg-usb-metal"/>
    <line x1="-8" y1="122" x2="0" y2="122" class="svg-usb-pin" stroke-width="3" stroke-linecap="round"/>
    <line x1="-8" y1="135" x2="0" y2="135" class="svg-usb-pin" stroke-width="3" stroke-linecap="round"/>
    <line x1="-8" y1="148" x2="0" y2="148" class="svg-usb-pin" stroke-width="3" stroke-linecap="round"/>
    <line x1="-8" y1="161" x2="0" y2="161" class="svg-usb-pin" stroke-width="3" stroke-linecap="round"/>

    <rect x="4" y="0" width="186" height="298" rx="18" class="svg-card"/>
    <circle cx="97" cy="30" r="14" class="svg-yk-ring" stroke-width="2.5"/>
    <text x="97" y="34" text-anchor="middle" font-size="12" font-weight="700" class="svg-ink">y</text>
    <text x="97" y="62" text-anchor="middle" font-size="13.5" font-weight="700" class="svg-ink">YubiKey</text>
    <text x="97" y="79" text-anchor="middle" font-size="12" class="svg-muted">OpenPGP Applet</text>

    <g class="svg-node${selectedAttr(viewState, ykSign.id)}" data-node-id="${escapeXml(ykSign.id)}" role="button" tabindex="0" aria-label="Inspect ${escapeXml(ykSign.title)}" transform="translate(16, 94)">
      <rect width="162" height="84" rx="10" class="svg-subcard"/>
      <text x="12" y="23" font-size="12" font-weight="700" class="svg-ink">PQ Signing Subkey</text>
      <text x="12" y="41" font-size="12" class="mono svg-muted">[S] RFC 9980</text>
      <text x="12" y="60" font-size="12" class="svg-muted">Commit sign (#2)</text>
      ${renderBadge(ykSign, 146, 16, 10.5)}
    </g>

    <g class="svg-node${selectedAttr(viewState, ykAuth.id)}" data-node-id="${escapeXml(ykAuth.id)}" role="button" tabindex="0" aria-label="Inspect ${escapeXml(ykAuth.title)}" transform="translate(16, 194)">
      <rect width="162" height="84" rx="10" class="svg-subcard"/>
      <text x="12" y="23" font-size="12" font-weight="700" class="svg-ink">PQ Auth Subkey</text>
      <text x="12" y="41" font-size="12" class="mono svg-muted">[A] ML-DSA / SSH</text>
      <text x="12" y="60" font-size="12" class="svg-muted">Key storage (#1)</text>
      ${renderBadge(ykAuth, 146, 16, 10.5)}
    </g>
  </g>

  <path d="M 204 182 C 234 182, 236 176, 264 176" fill="none" class="svg-flow" stroke-width="2" marker-end="url(#pq-arrow)"/>
  <path d="M 204 282 C 234 282, 236 212, 264 212" fill="none" class="svg-flow" stroke-width="2" marker-end="url(#pq-arrow)"/>

  <g class="svg-node${selectedAttr(viewState, gpgAgent.id)}" data-node-id="${escapeXml(gpgAgent.id)}" role="button" tabindex="0" aria-label="Inspect ${escapeXml(gpgAgent.title)}" transform="translate(270, 118)">
    <rect width="152" height="152" rx="14" class="svg-card"/>
    <rect x="14" y="14" width="42" height="22" rx="6" class="svg-chip"/>
    <text x="35" y="29" text-anchor="middle" font-size="12" font-weight="700" class="mono svg-accent">GPG</text>
    <text x="14" y="60" font-size="14" font-weight="700" class="svg-ink">gpg-agent</text>
    <text x="14" y="79" font-size="12" class="svg-muted">GnuPG 2.5+ (#3)</text>
    <text x="14" y="103" font-size="12" class="mono svg-muted">• git signing</text>
    <text x="14" y="123" font-size="12" class="mono svg-muted">• ssh-agent bridge</text>
    ${renderBadge(gpgAgent, 134, 18, 11)}
  </g>

  <path d="M 422 168 C 452 168, 454 98, 486 98" fill="none" class="svg-flow" stroke-width="2" marker-end="url(#pq-arrow)"/>
  <path d="M 422 218 C 452 218, 454 268, 486 268" fill="none" class="svg-flow" stroke-width="2" marker-end="url(#pq-arrow)"/>

  <g class="svg-node${selectedAttr(viewState, gitCommit.id)}" data-node-id="${escapeXml(gitCommit.id)}" role="button" tabindex="0" aria-label="Inspect ${escapeXml(gitCommit.title)}" transform="translate(492, 34)">
    <rect width="206" height="122" rx="14" class="svg-card"/>
    <circle cx="26" cy="28" r="8" class="svg-commit-dot" stroke-width="2.2"/>
    <text x="42" y="33" font-size="13.5" font-weight="700" class="svg-ink">Git Commit</text>
    <text x="16" y="59" font-size="12" class="mono svg-muted">commit a4f9c2e</text>
    <text x="16" y="79" font-size="12" class="mono svg-muted">gpgsig BEGIN PGP</text>
    <text x="16" y="102" font-size="12" class="svg-muted">PQ signed commit (#2)</text>
    ${renderBadge(gitCommit, 188, 18, 11)}
  </g>

  <g transform="translate(492, 174)">
    <rect width="206" height="182" rx="14" class="svg-card"/>
    <text x="14" y="27" font-size="13.5" font-weight="700" class="svg-ink">OpenSSH Key &amp; Session</text>
    <text x="14" y="45" font-size="12" class="mono svg-muted">PQ pubkey + ML-KEM KEX</text>

    <g class="svg-node${selectedAttr(viewState, macSsh.id)}" data-node-id="${escapeXml(macSsh.id)}" role="button" tabindex="0" aria-label="Inspect ${escapeXml(macSsh.title)}" transform="translate(12, 56)">
      <rect width="182" height="52" rx="9" class="svg-subcard"/>
      <text x="10" y="20" font-size="12" font-weight="700" class="svg-ink">Apple macOS SSH</text>
      <text x="10" y="38" font-size="11.5" class="mono svg-muted">10.5p1 (#6)</text>
      ${renderKexPill(macSsh.kex, 72, 26)}
      ${renderBadge(macSsh, 166, 14, 9.5)}
    </g>

    <g class="svg-node${selectedAttr(viewState, brewSsh.id)}" data-node-id="${escapeXml(brewSsh.id)}" role="button" tabindex="0" aria-label="Inspect ${escapeXml(brewSsh.title)}" transform="translate(12, 116)">
      <rect width="182" height="52" rx="9" class="svg-subcard"/>
      <text x="10" y="20" font-size="12" font-weight="700" class="svg-ink">Homebrew SSH</text>
      <text x="10" y="38" font-size="11.5" class="mono svg-muted">10.6p2 (#7)</text>
      ${renderKexPill(brewSsh.kex, 72, 26)}
      ${renderBadge(brewSsh, 166, 14, 9.5)}
    </g>
  </g>

  <path d="M 698 98 L 748 98" fill="none" class="svg-flow" stroke-width="2" marker-end="url(#pq-arrow)"/>
  <path d="M 698 268 L 748 268" fill="none" class="svg-flow" stroke-width="2" marker-end="url(#pq-arrow)"/>

  <g transform="translate(754, 34)">
    <rect width="204" height="322" rx="16" class="svg-card svg-host-frame"/>
    <path d="M 16 0 H 188 A 16 16 0 0 1 204 16 V 58 H 0 V 16 A 16 16 0 0 1 16 0 Z" class="svg-host-header"/>

    <g class="svg-step-btn" data-host-step="-1" role="button" tabindex="0" aria-label="Previous remote host" transform="translate(12, 14)">
      <rect width="28" height="30" rx="7" class="svg-step-box"/>
      <path d="M 16 9 L 11 15 L 16 21" fill="none" class="svg-accent-stroke" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
    </g>

    <text x="102" y="27" text-anchor="middle" font-size="13.5" font-weight="700" class="svg-ink">${escapeXml(host.name)}</text>
    <text x="102" y="45" text-anchor="middle" font-size="12" class="svg-muted">${viewState.hostIndex + 1} of ${viewState.hostCount} · Host</text>

    <g class="svg-step-btn" data-host-step="1" role="button" tabindex="0" aria-label="Next remote host" transform="translate(164, 14)">
      <rect width="28" height="30" rx="7" class="svg-step-box"/>
      <path d="M 12 9 L 17 15 L 12 21" fill="none" class="svg-accent-stroke" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
    </g>

    <g class="svg-node${selectedAttr(viewState, hostCommit.id)}" data-node-id="${escapeXml(hostCommit.id)}" role="button" tabindex="0" aria-label="Inspect ${escapeXml(hostCommit.title)}" transform="translate(12, 74)">
      <rect width="180" height="104" rx="10" class="svg-subcard"/>
      <text x="12" y="24" font-size="12.5" font-weight="700" class="svg-ink">Commit Verify</text>
      <text x="12" y="45" font-size="12" class="svg-muted">PQ GPG / SSH sigs</text>
      <text x="12" y="66" font-size="12" class="mono svg-muted">${hostCommit.compliant ? 'Compliant' : 'Classical only'}</text>
      <text x="12" y="89" font-size="12" class="svg-link">Click badge → docs</text>
      ${renderBadge(hostCommit, 162, 18, 10.5)}
    </g>

    <g class="svg-node${selectedAttr(viewState, hostSsh.id)}" data-node-id="${escapeXml(hostSsh.id)}" role="button" tabindex="0" aria-label="Inspect ${escapeXml(hostSsh.title)}" transform="translate(12, 194)">
      <rect width="180" height="114" rx="10" class="svg-subcard"/>
      <text x="12" y="24" font-size="12.5" font-weight="700" class="svg-ink">git+ssh Auth</text>
      <text x="12" y="45" font-size="12" class="svg-muted">PQ user auth keys</text>
      ${renderKexPill(hostSsh.kex, 12, 57)}
      <text x="12" y="99" font-size="12" class="svg-link">Click badge → docs</text>
      ${renderBadge(hostSsh, 162, 18, 10.5)}
    </g>
  </g>
</svg>`;
  }

  return {
    renderSvg,
    escapeXml,
  };
});
