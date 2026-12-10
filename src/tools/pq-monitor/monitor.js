/**
 * DOM controller for the unified Post-Quantum Cryptography Monitor (/pq-monitor/).
 * Reads exclusively from build-compiled window.PqMonitorData (zero runtime fetches).
 */
(function () {
  'use strict';

  const data = window.PqMonitorData || { domains: {} };
  const { stepHost, parseLocalAudit, resolveViewState } = window.PqGitModel;
  const { renderSvg } = window.PqGitDiagram;
  const { renderAccessibleFlow, formatHostAnnouncement, escapeHtml } = window.PqGitAccessible;

  const $ = (id) => document.getElementById(id);

  const gitManifest = data.domains.git;
  let currentHostId = gitManifest ? gitManifest.hosts[0].id : null;
  let selectedNodeId = 'yubikey-storage';
  let localOverlay = null;

  function announce(message) {
    const el = $('live-announcer');
    if (el && message) {
      el.textContent = message;
    }
  }

  function statusPill(compliant, trueText, falseText) {
    const ok = Boolean(compliant);
    const cls = ok ? 'status-pill is-compliant' : 'status-pill is-noncompliant';
    const sym = ok ? '✓' : '✕';
    const label = ok ? trueText : falseText;
    return `<span class="${cls}"><span aria-hidden="true">${sym}</span> ${escapeHtml(label)}</span>`;
  }

  function methodBadge(method) {
    if (!method) return '';
    const label = method === 'live-probe' ? 'live-probe' : 'spec-and-release';
    return `<span class="method-badge">${escapeHtml(label)}</span>`;
  }

  function renderHostControls(view) {
    const pillsEl = $('host-pills');
    const selectEl = $('host-select');
    if (pillsEl) {
      pillsEl.innerHTML = view.hosts
        .map((h) => {
          const active = h.id === view.host.id ? 'true' : 'false';
          return `<button type="button" class="host-pill" data-host-id="${escapeHtml(h.id)}" aria-pressed="${active}">${escapeHtml(h.name)}</button>`;
        })
        .join('');
    }
    if (selectEl) {
      selectEl.innerHTML = view.hosts
        .map((h) => `<option value="${escapeHtml(h.id)}"${h.id === view.host.id ? ' selected' : ''}>${escapeHtml(h.name)}</option>`)
        .join('');
    }
  }

  function renderChainSummary(view) {
    const el = $('chain-summary');
    if (!el) return;
    const c = view.chains;
    el.innerHTML = [
      `<div class="chain-card"><div><div class="chain-label">Commit Signing Chain</div><div class="chain-sub">YubiKey → gpg-agent → ${escapeHtml(view.host.name)}</div></div>${statusPill(c.commitSigningReady, 'Ready', 'Blocked')}</div>`,
      `<div class="chain-card"><div><div class="chain-label">git+ssh Auth Chain</div><div class="chain-sub">OpenSSH client → ${escapeHtml(view.host.name)}</div></div>${statusPill(c.sshAuthReady, 'Ready', 'Blocked')}</div>`,
      `<div class="chain-card"><div><div class="chain-label">SSH Transport KEX</div><div class="chain-sub">Hybrid ML-KEM in transit</div></div>${statusPill(c.transportKexReady, 'Protected', 'Classical')}</div>`,
    ].join('');
  }

  function renderInspector(view) {
    const el = $('detail-inspector');
    if (!el) return;
    const node = view.selectedNode;
    const algs = node.keyAlgorithms || node.algorithms || [];
    const kexAlgs = node.kex && node.kex.algorithms ? node.kex.algorithms : [];
    const caveats = Array.isArray(node.caveats) ? node.caveats : [];

    const kexBadge = node.kex && node.kex.supported
      ? `<span class="status-pill is-kex"><span aria-hidden="true">✓</span> ${escapeHtml(node.kex.label)}</span>`
      : '';

    const localNote = node.localStatus
      ? `<p><strong>Local Mac audit:</strong> ${escapeHtml(node.localStatus)}</p>`
      : '';

    const algsHtml = algs.length
      ? `<p><strong>Key / signature algorithms:</strong> <code>${escapeHtml(algs.join(', '))}</code></p>`
      : '';

    const kexHtml = kexAlgs.length
      ? `<p><strong>SSH KEX algorithms:</strong> <code>${escapeHtml(kexAlgs.join(', '))}</code></p>`
      : '';

    const caveatsHtml = caveats.length
      ? `<ul class="inspector-list">${caveats.map((c) => `<li>${escapeHtml(c)}</li>`).join('')}</ul>`
      : '';

    const secondaryBtn = node.secondaryDocUrl
      ? `<a class="btn" href="${escapeHtml(node.secondaryDocUrl)}" target="_blank" rel="noopener noreferrer">Additional specification / docs <span aria-hidden="true">↗</span></a>`
      : '';

    el.innerHTML = `
      <div class="inspector-head">
        <div>
          <h2>${escapeHtml(node.title)}</h2>
          <p class="inspector-sub">${escapeHtml(node.subtitle || '')}</p>
        </div>
        <div class="inspector-badges">
          ${methodBadge(node.verificationMethod)}
          ${statusPill(node.compliant, 'Compliant', 'Not compliant')}
          ${kexBadge}
        </div>
      </div>
      <p>${escapeHtml(node.summary)}</p>
      ${localNote}
      ${algsHtml}
      ${kexHtml}
      ${caveatsHtml}
      <div class="inspector-actions">
        <a class="btn btn-primary" href="${escapeHtml(node.docUrl)}" target="_blank" rel="noopener noreferrer">
          Open official documentation <span aria-hidden="true">↗</span>
        </a>
        ${secondaryBtn}
      </div>
    `;
  }

  function renderMatrix(view) {
    const body = $('matrix-body');
    if (!body) return;
    body.innerHTML = view.hosts
      .map((h) => {
        const active = h.id === view.host.id ? ' class="is-active-host"' : '';
        const kexCell = h.kex && h.kex.supported
          ? `<span class="status-pill is-kex"><span aria-hidden="true">✓</span> ${escapeHtml(h.kex.label)}</span>`
          : statusPill(false, 'Supported', 'Classical');
        return `<tr${active}>
  <th scope="row">
    <button type="button" class="row-select-btn" data-host-id="${escapeHtml(h.id)}">${escapeHtml(h.name)}</button>
  </th>
  <td>
    ${statusPill(h.commitVerify.compliant, 'Compliant', 'Not compliant')}
    <a href="${escapeHtml(h.commitVerify.docUrl)}" target="_blank" rel="noopener noreferrer">Docs ↗</a>
  </td>
  <td>
    ${statusPill(h.sshAuth.compliant, 'Compliant', 'Not compliant')}
    <a href="${escapeHtml(h.sshAuth.docUrl)}" target="_blank" rel="noopener noreferrer">Docs ↗</a>
  </td>
  <td>${kexCell}</td>
</tr>`;
      })
      .join('');
  }

  function renderGitDomain(announcement) {
    if (!gitManifest) return;
    const view = resolveViewState(gitManifest, {
      hostId: currentHostId,
      selectedNodeId,
      localOverlay,
    });
    currentHostId = view.host.id;
    selectedNodeId = view.selectedNodeId;

    renderHostControls(view);
    const diagMount = $('diagram-mount');
    if (diagMount) diagMount.innerHTML = renderSvg(view);
    const a11yMount = $('accessible-stage');
    if (a11yMount) a11yMount.innerHTML = renderAccessibleFlow(view);
    renderChainSummary(view);
    renderInspector(view);
    renderMatrix(view);

    if (announcement) {
      announce(announcement);
    }
  }

  function selectHost(hostId) {
    currentHostId = hostId;
    const view = resolveViewState(gitManifest, { hostId: currentHostId, selectedNodeId, localOverlay });
    renderGitDomain(formatHostAnnouncement(view));
  }

  function moveHost(delta) {
    if (!gitManifest) return;
    const next = stepHost(gitManifest.hosts, currentHostId, delta);
    if (next) selectHost(next.id);
  }

  function selectNode(nodeId) {
    selectedNodeId = nodeId;
    const view = resolveViewState(gitManifest, { hostId: currentHostId, selectedNodeId, localOverlay });
    renderGitDomain(`Inspecting ${view.selectedNode.title}: ${view.selectedNode.compliant ? 'Compliant' : 'Not compliant'}.`);
  }

  function activateDomainTab(domainId) {
    const tabs = Array.from(document.querySelectorAll('#domain-tabs [role="tab"]'));
    const panels = Array.from(document.querySelectorAll('[role="tabpanel"]'));
    tabs.forEach((tab) => {
      const active = tab.getAttribute('data-domain') === domainId;
      tab.setAttribute('aria-selected', active ? 'true' : 'false');
    });
    panels.forEach((panel) => {
      const active = panel.id === `panel-${domainId}`;
      panel.classList.toggle('is-hidden', !active);
      if (active) {
        panel.removeAttribute('hidden');
      } else {
        panel.setAttribute('hidden', '');
      }
    });
    const dom = data.domains[domainId];
    const activeTab = tabs.find((tab) => tab.getAttribute('data-domain') === domainId);
    if (activeTab && typeof activeTab.scrollIntoView === 'function') {
      activeTab.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }
    if (dom) {
      announce(`Showing ${dom.title}.`);
    }
  }

  function bindEvents() {
    const tabsContainer = $('domain-tabs');
    if (tabsContainer) {
      tabsContainer.addEventListener('click', (e) => {
        const tab = e.target.closest('[data-domain]');
        if (tab) activateDomainTab(tab.getAttribute('data-domain'));
      });
      tabsContainer.addEventListener('keydown', (e) => {
        if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
        const tabs = Array.from(tabsContainer.querySelectorAll('[role="tab"]'));
        const idx = tabs.indexOf(document.activeElement);
        if (idx === -1) return;
        e.preventDefault();
        const nextIdx = (idx + (e.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length;
        tabs[nextIdx].focus();
        activateDomainTab(tabs[nextIdx].getAttribute('data-domain'));
      });
    }

    const prevBtn = $('prev-host-btn');
    const nextBtn = $('next-host-btn');
    const hostSelect = $('host-select');
    if (prevBtn) prevBtn.addEventListener('click', () => moveHost(-1));
    if (nextBtn) nextBtn.addEventListener('click', () => moveHost(1));
    if (hostSelect) hostSelect.addEventListener('change', (e) => selectHost(e.target.value));

    document.addEventListener('click', (e) => {
      const badge = e.target.closest('[data-badge-node]');
      if (badge) {
        e.stopPropagation();
        return;
      }
      const stepEl = e.target.closest('[data-host-step]');
      if (stepEl) {
        moveHost(Number(stepEl.getAttribute('data-host-step')));
        return;
      }
      const hostBtn = e.target.closest('[data-host-id]');
      if (hostBtn) {
        selectHost(hostBtn.getAttribute('data-host-id'));
        return;
      }
      const nodeEl = e.target.closest('[data-node-id]');
      if (nodeEl) {
        selectNode(nodeEl.getAttribute('data-node-id'));
      }
    });

    document.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      const stepEl = e.target.closest('[data-host-step]');
      if (stepEl) {
        e.preventDefault();
        moveHost(Number(stepEl.getAttribute('data-host-step')));
        return;
      }
      const nodeEl = e.target.closest('g[data-node-id]');
      if (nodeEl) {
        e.preventDefault();
        selectNode(nodeEl.getAttribute('data-node-id'));
      }
    });

    const applyBtn = $('apply-audit-btn');
    const clearBtn = $('clear-audit-btn');
    if (applyBtn) {
      applyBtn.addEventListener('click', () => {
        const feedback = $('audit-feedback');
        const res = parseLocalAudit($('audit-json-input').value);
        if (!res.ok) {
          feedback.className = 'audit-feedback is-error';
          feedback.textContent = res.error;
          announce(res.error);
          return;
        }
        localOverlay = res.overlay;
        feedback.className = 'audit-feedback is-ok';
        feedback.textContent = 'Applied local Mac audit overlay to diagram and inspector.';
        renderGitDomain('Applied local Mac audit overlay.');
      });
    }
    if (clearBtn) {
      clearBtn.addEventListener('click', () => {
        localOverlay = null;
        $('audit-json-input').value = '';
        const feedback = $('audit-feedback');
        feedback.className = 'audit-feedback';
        feedback.textContent = 'Cleared local overlay.';
        renderGitDomain('Cleared local Mac audit overlay.');
      });
    }
  }

  function renderTlsDomain() {
    const mount = $('domain-mount-tls');
    const tls = data.domains.tls;
    if (!mount || !tls) return;
    const targets = tls.targets || [];
    const pqCount = targets.filter((t) => t.pqKexSupported).length;
    const rows = targets.map((t) => `<tr>
  <th scope="row">${escapeHtml(t.name)} <span class="method-badge">${escapeHtml(t.verificationMethod)}</span></th>
  <td><code>${escapeHtml(t.host)}:${t.port || 443}</code></td>
  <td>${escapeHtml(t.tlsVersion)} · <code>${escapeHtml(t.selectedGroup)}</code></td>
  <td>${statusPill(t.pqKexSupported, 'PQ KEX', 'Classical')}</td>
  <td>${escapeHtml(t.certIssuer || 'Unknown')} <a href="${escapeHtml(t.docUrl)}" target="_blank" rel="noopener noreferrer">Docs ↗</a></td>
</tr>`).join('');

    mount.innerHTML = `
      <section class="win" aria-labelledby="tls-summary-heading">
        <h2 id="tls-summary-heading" class="win-tab tab-blue">02 · Check Types &amp; Summary</h2>
        <div class="win-card">
          <div class="chain-strip">
            <div class="chain-card"><div><div class="chain-label">Endpoints with PQ KEX</div><div class="chain-sub">X25519MLKEM768 / ML-KEM</div></div><span class="status-pill is-compliant">${pqCount} / ${targets.length}</span></div>
            <div class="chain-card"><div><div class="chain-label">PQ Leaf Certificates</div><div class="chain-sub">ML-DSA / SLH-DSA WebPKI</div></div>${statusPill(false, 'Supported', 'Classical CA')}</div>
            <div class="chain-card"><div><div class="chain-label">Probe Method</div><div class="chain-sub">Weekly RFC 8446 ClientHello</div></div><span class="method-badge">live-probe</span></div>
          </div>
        </div>
      </section>
      <section class="win" aria-labelledby="tls-table-heading">
        <h2 id="tls-table-heading" class="win-tab tab-apricot">03 · Check Results — ${escapeHtml(tls.title)} Endpoints</h2>
        <div class="win-card">
          <p class="win-lead">${escapeHtml(tls.description)}</p>
          <div class="table-wrap">
            <table>
              <thead>
                <tr>
                  <th scope="col">Target</th>
                  <th scope="col">Host</th>
                  <th scope="col">Negotiated Group</th>
                  <th scope="col">PQ Transport</th>
                  <th scope="col">Certificate</th>
                </tr>
              </thead>
              <tbody>${rows}</tbody>
            </table>
          </div>
        </div>
      </section>
    `;
  }

  function renderDnsDomain() {
    const mount = $('domain-mount-dns');
    const dns = data.domains.dns;
    if (!mount || !dns) return;
    const resolvers = dns.resolvers || [];
    const pqCount = resolvers.filter((r) => (r.dot && r.dot.pqKexSupported) || (r.doh && r.doh.pqKexSupported)).length;
    const resolverRows = resolvers.map((r) => `<tr>
  <th scope="row">${escapeHtml(r.name)} <span class="method-badge">${escapeHtml(r.verificationMethod)}</span></th>
  <td>${statusPill(r.dot && r.dot.pqKexSupported, 'PQ KEX', 'Classical')} <code>${escapeHtml(r.dot && r.dot.selectedGroup)}</code></td>
  <td>${statusPill(r.doh && r.doh.pqKexSupported, 'PQ KEX', 'Classical')} <code>${escapeHtml(r.doh && r.doh.selectedGroup)}</code></td>
  <td><a href="${escapeHtml(r.docUrl)}" target="_blank" rel="noopener noreferrer">Docs ↗</a></td>
</tr>`).join('');

    const dnssecRows = (dns.dnssec || []).map((d) => `<tr>
  <th scope="row">${escapeHtml(d.name)} <span class="method-badge">${escapeHtml(d.verificationMethod)}</span></th>
  <td>${statusPill(d.compliant, 'Compliant', 'Not compliant')}</td>
  <td>${escapeHtml(d.summary)} <a href="${escapeHtml(d.docUrl)}" target="_blank" rel="noopener noreferrer">Docs ↗</a></td>
</tr>`).join('');

    mount.innerHTML = `
      <section class="win" aria-labelledby="dns-summary-heading">
        <h2 id="dns-summary-heading" class="win-tab tab-blue">02 · Check Types &amp; Summary</h2>
        <div class="win-card">
          <div class="chain-strip">
            <div class="chain-card"><div><div class="chain-label">Resolvers with PQ Transport</div><div class="chain-sub">DoT (853) / DoH (443)</div></div><span class="status-pill is-compliant">${pqCount} / ${resolvers.length}</span></div>
            <div class="chain-card"><div><div class="chain-label">DNSSEC PQ Signing</div><div class="chain-sub">IETF / IANA / Root Zone</div></div>${statusPill(false, 'Deployed', 'Classical')}</div>
            <div class="chain-card"><div><div class="chain-label">Verification Mix</div><div class="chain-sub">Transport live · DNSSEC spec</div></div><span class="method-badge">mixed</span></div>
          </div>
        </div>
      </section>
      <section class="win" aria-labelledby="dns-resolver-heading">
        <h2 id="dns-resolver-heading" class="win-tab tab-apricot">03 · Check Results — DoT &amp; DoH Resolvers</h2>
        <div class="win-card">
          <div class="table-wrap">
            <table>
              <thead>
                <tr>
                  <th scope="col">Resolver</th>
                  <th scope="col">DoT (port 853)</th>
                  <th scope="col">DoH (port 443)</th>
                  <th scope="col">Docs</th>
                </tr>
              </thead>
              <tbody>${resolverRows}</tbody>
            </table>
          </div>
        </div>
      </section>
      <section class="win" aria-labelledby="dnssec-heading">
        <h2 id="dnssec-heading" class="win-tab tab-sage">04 · Check Results — DNSSEC Standardization</h2>
        <div class="win-card">
          <div class="table-wrap">
            <table>
              <thead>
                <tr>
                  <th scope="col">Component</th>
                  <th scope="col">Status</th>
                  <th scope="col">Details</th>
                </tr>
              </thead>
              <tbody>${dnssecRows}</tbody>
            </table>
          </div>
        </div>
      </section>
    `;
  }

  function renderEmailDomain() {
    const mount = $('domain-mount-email');
    const email = data.domains.email;
    if (!mount || !email) return;
    const endpoints = email.endpoints || [];
    const pqCount = endpoints.filter((ep) => ep.pqKexSupported).length;

    const domainRows = (email.domains || []).map((d) => `<tr>
  <th scope="row">${escapeHtml(d.name)} (<code>${escapeHtml(d.domain)}</code>) <span class="method-badge">${escapeHtml(d.verificationMethod)}</span></th>
  <td><code>${escapeHtml(d.primaryMx || '—')}</code></td>
  <td>${statusPill(d.mtaSts, 'Yes', 'No')}</td>
  <td>${statusPill(d.daneTlsa, 'Yes', 'No')}</td>
  <td>${statusPill(d.dmarc, 'Yes', 'No')}</td>
</tr>`).join('');

    const epRows = endpoints.map((ep) => `<tr>
  <th scope="row">${escapeHtml(ep.name)} <span class="method-badge">${escapeHtml(ep.verificationMethod)}</span></th>
  <td><code>${escapeHtml(ep.host)}:${ep.port}</code> (${escapeHtml(ep.protocol)})</td>
  <td>${escapeHtml(ep.tlsVersion)} · <code>${escapeHtml(ep.selectedGroup)}</code></td>
  <td>${statusPill(ep.pqKexSupported, 'PQ KEX', 'Classical')}</td>
</tr>`).join('');

    const stdRows = (email.standards || []).map((s) => `<tr>
  <th scope="row">${escapeHtml(s.name)} <span class="method-badge">${escapeHtml(s.verificationMethod)}</span></th>
  <td>${statusPill(s.compliant, 'Compliant', 'Not compliant')}</td>
  <td>${escapeHtml(s.summary)} <a href="${escapeHtml(s.docUrl)}" target="_blank" rel="noopener noreferrer">Docs ↗</a></td>
</tr>`).join('');

    mount.innerHTML = `
      <section class="win" aria-labelledby="email-summary-heading">
        <h2 id="email-summary-heading" class="win-tab tab-blue">02 · Check Types &amp; Summary</h2>
        <div class="win-card">
          <div class="chain-strip">
            <div class="chain-card"><div><div class="chain-label">Mail Endpoints with PQ KEX</div><div class="chain-sub">SMTPS / STARTTLS / IMAPS</div></div><span class="status-pill is-compliant">${pqCount} / ${endpoints.length}</span></div>
            <div class="chain-card"><div><div class="chain-label">E2E Email PQC</div><div class="chain-sub">OpenPGP RFC 9980 &amp; S/MIME</div></div>${statusPill(false, 'Supported', 'Classical')}</div>
            <div class="chain-card"><div><div class="chain-label">Port 25 Policy</div><div class="chain-sub">Blocked on GitHub runners</div></div><span class="method-badge">465/587/993 only</span></div>
          </div>
        </div>
      </section>
      <section class="win" aria-labelledby="email-ep-heading">
        <h2 id="email-ep-heading" class="win-tab tab-apricot">03 · Check Results — Submission &amp; IMAPS PQ TLS</h2>
        <div class="win-card">
          <p class="win-lead">${escapeHtml(email.description)}</p>
          <div class="table-wrap">
            <table>
              <thead>
                <tr>
                  <th scope="col">Endpoint</th>
                  <th scope="col">Host &amp; Port</th>
                  <th scope="col">Negotiated Group</th>
                  <th scope="col">PQ Transport</th>
                </tr>
              </thead>
              <tbody>${epRows}</tbody>
            </table>
          </div>
        </div>
      </section>
      <section class="win" aria-labelledby="email-dns-heading">
        <h2 id="email-dns-heading" class="win-tab tab-sage">04 · Check Results — Mail Domain Policies (DoH)</h2>
        <div class="win-card">
          <div class="table-wrap">
            <table>
              <thead>
                <tr>
                  <th scope="col">Provider</th>
                  <th scope="col">Primary MX</th>
                  <th scope="col">MTA-STS</th>
                  <th scope="col">DANE / TLSA</th>
                  <th scope="col">DMARC</th>
                </tr>
              </thead>
              <tbody>${domainRows}</tbody>
            </table>
          </div>
        </div>
      </section>
      <section class="win" aria-labelledby="email-std-heading">
        <h2 id="email-std-heading" class="win-tab tab-citrus">05 · Check Results — OpenPGP &amp; S/MIME Standards</h2>
        <div class="win-card">
          <div class="table-wrap">
            <table>
              <thead>
                <tr>
                  <th scope="col">Standard</th>
                  <th scope="col">Status</th>
                  <th scope="col">Details</th>
                </tr>
              </thead>
              <tbody>${stdRows}</tbody>
            </table>
          </div>
        </div>
      </section>
    `;
  }

  function renderMessagingDomain() {
    const mount = $('domain-mount-messaging');
    const msg = data.domains.messaging;
    if (!mount || !msg) return;
    const entries = msg.entries || [];
    const pqCount = entries.filter((e) => e.compliant).length;
    const rows = entries.map((e) => `<tr>
  <th scope="row">${escapeHtml(e.name)} <span class="method-badge">${escapeHtml(e.verificationMethod)}</span></th>
  <td>${escapeHtml(e.category)}</td>
  <td><code>${escapeHtml(e.protocol)}</code></td>
  <td>${statusPill(e.compliant, 'PQ Supported', 'Classical')}</td>
  <td>${escapeHtml(e.summary)} <a href="${escapeHtml(e.docUrl)}" target="_blank" rel="noopener noreferrer">Docs ↗</a></td>
</tr>`).join('');

    mount.innerHTML = `
      <section class="win" aria-labelledby="messaging-summary-heading">
        <h2 id="messaging-summary-heading" class="win-tab tab-blue">02 · Check Types &amp; Summary</h2>
        <div class="win-card">
          <div class="chain-strip">
            <div class="chain-card"><div><div class="chain-label">Tracked Systems with PQC</div><div class="chain-sub">Messaging &amp; VPN Tunnels</div></div><span class="status-pill is-compliant">${pqCount} / ${entries.length}</span></div>
            <div class="chain-card"><div><div class="chain-label">Verification Method</div><div class="chain-sub">Official specs &amp; release notes</div></div><span class="method-badge">spec-and-release</span></div>
            <div class="chain-card"><div><div class="chain-label">Visitor Network Calls</div><div class="chain-sub">Static build snapshot</div></div><span class="status-pill is-compliant">0 calls</span></div>
          </div>
        </div>
      </section>
      <section class="win" aria-labelledby="messaging-heading">
        <h2 id="messaging-heading" class="win-tab tab-apricot">03 · Check Results — ${escapeHtml(msg.title)} Systems</h2>
        <div class="win-card">
          <p class="win-lead">${escapeHtml(msg.description)}</p>
          <div class="table-wrap">
            <table>
              <thead>
                <tr>
                  <th scope="col">System</th>
                  <th scope="col">Category</th>
                  <th scope="col">Protocol</th>
                  <th scope="col">PQC Status</th>
                  <th scope="col">Details</th>
                </tr>
              </thead>
              <tbody>${rows}</tbody>
            </table>
          </div>
        </div>
      </section>
    `;
  }

  bindEvents();
  renderGitDomain();
  renderTlsDomain();
  renderDnsDomain();
  renderEmailDomain();
  renderMessagingDomain();
})();
