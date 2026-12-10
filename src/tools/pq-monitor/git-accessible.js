/**
 * Screen-reader and low-vision linearized architecture renderer for Git/SSH/YubiKey.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.PqGitAccessible = factory();
  }
})(typeof self !== 'undefined' ? self : globalThis, function () {
  'use strict';

  function escapeHtml(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function statusBadgeHtml(node) {
    const ok = Boolean(node.compliant);
    const cls = ok ? 'status-pill is-compliant' : 'status-pill is-noncompliant';
    const symbol = ok ? '✓' : '✕';
    const label = ok ? 'Compliant' : 'Not compliant';
    return `<span class="${cls}"><span aria-hidden="true">${symbol}</span> ${label}</span>`;
  }

  function renderStepCard(stepNumber, connectionText, node, selectedId) {
    const isSelected = selectedId === node.id;
    const kexLine = node.kex && node.kex.supported
      ? `<p class="a11y-kex"><strong>PQ Transport KEX:</strong> ${escapeHtml(node.kex.label)} (${escapeHtml((node.kex.algorithms || []).join(', '))})</p>`
      : '';
    const localLine = node.localStatus
      ? `<p class="a11y-local"><strong>Your Mac:</strong> ${escapeHtml(node.localStatus)}</p>`
      : '';

    return `<li class="a11y-step${isSelected ? ' is-selected' : ''}">
  <div class="a11y-step-head">
    <div>
      <span class="a11y-step-num">Step ${stepNumber}</span>
      <h3 class="a11y-step-title">${escapeHtml(node.title)}</h3>
      <p class="a11y-step-sub">${escapeHtml(node.subtitle || '')}</p>
    </div>
    ${statusBadgeHtml(node)}
  </div>
  <p class="a11y-connection"><strong>Flow:</strong> ${escapeHtml(connectionText)}</p>
  <p class="a11y-summary">${escapeHtml(node.summary)}</p>
  ${kexLine}
  ${localLine}
  <div class="a11y-step-actions">
    <button type="button" class="btn btn-secondary" data-node-id="${escapeHtml(node.id)}" aria-pressed="${isSelected ? 'true' : 'false'}">
      ${isSelected ? 'Selected in details' : 'Inspect details'}
    </button>
    <a class="btn btn-link" href="${escapeHtml(node.docUrl)}" target="_blank" rel="noopener noreferrer">
      Official documentation <span aria-hidden="true">↗</span>
    </a>
  </div>
</li>`;
  }

  function renderAccessibleFlow(viewState) {
    const n = viewState.nodes;
    const host = viewState.host;
    const steps = [
      renderStepCard(1, 'Hardware storage on YubiKey OpenPGP [A] slot feeds gpg-agent for SSH.', n['yubikey-storage'], viewState.selectedNodeId),
      renderStepCard(2, 'Hardware signing key on YubiKey OpenPGP [S] slot feeds gpg-agent for Git commits.', n['yubikey-commit-sign'], viewState.selectedNodeId),
      renderStepCard(3, 'gpg-agent receives subkey operations from YubiKey and branches to Git Commit signing and OpenSSH.', n['gpg-agent'], viewState.selectedNodeId),
      renderStepCard(4, `Signed Git Commit travels to ${host.name} for commit signature verification.`, n['git-commit'], viewState.selectedNodeId),
      renderStepCard(5, `Apple macOS OpenSSH connects to ${host.sshHost} for git+ssh authentication and transport KEX.`, n['macos-openssh'], viewState.selectedNodeId),
      renderStepCard(6, `Homebrew OpenSSH connects to ${host.sshHost} for git+ssh authentication and transport KEX.`, n['homebrew-openssh'], viewState.selectedNodeId),
      renderStepCard(7, `${host.name} checks incoming Git Commit signatures.`, n['host-commit'], viewState.selectedNodeId),
      renderStepCard(8, `${host.name} checks incoming git+ssh user keys and negotiates SSH transport KEX.`, n['host-ssh'], viewState.selectedNodeId),
    ];

    return `<div class="a11y-flow" aria-label="Linearized post-quantum Git compliance flow for ${escapeHtml(host.name)}">
  <ol class="a11y-flow-list">
    ${steps.join('\n    ')}
  </ol>
</div>`;
  }

  function formatHostAnnouncement(viewState) {
    const h = viewState.host;
    const commitText = h.commitVerify.compliant ? 'Compliant' : 'Not compliant';
    const sshText = h.sshAuth.compliant ? 'Compliant' : 'Not compliant';
    const kexText = h.kex && h.kex.supported ? h.kex.label : 'No PQ KEX';
    return `Selected remote host ${h.name} (${viewState.hostIndex + 1} of ${viewState.hostCount}). Commit verification: ${commitText}. git+ssh auth: ${sshText}. Transport ${kexText}.`;
  }

  return {
    renderAccessibleFlow,
    formatHostAnnouncement,
    escapeHtml,
  };
});
