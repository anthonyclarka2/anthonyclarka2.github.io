'use strict';

/**
 * Resolve a site-relative link (such as "./telescope-calculator/") against the
 * canonical site origin while leaving absolute https:// or mailto: links intact.
 */
function resolveSiteUrl(siteUrl, href) {
  const cleanBase = String(siteUrl || '').replace(/\/+$/, '');
  if (/^(https?:|mailto:)/i.test(href)) {
    return href;
  }
  const normalized = String(href || '').replace(/^\.\//, '/');
  const withLeadingSlash = normalized.startsWith('/') ? normalized : `/${normalized}`;
  return `${cleanBase}${withLeadingSlash}`;
}

/**
 * Render the landing page into clean, deterministic Markdown so agents can
 * read the exact same profile, tools, projects, and contacts without HTML chrome.
 */
function renderLandingMarkdown(landing, site) {
  const lines = [
    `# ${landing.about.name}`,
    '',
    landing.about.bio,
    '',
    '## Interactive Tools',
    '',
  ];

  for (const tool of landing.tools || []) {
    const url = resolveSiteUrl(site.url, tool.href);
    lines.push(`- [${tool.title}](${url}) — ${tool.description}`);
  }

  lines.push('', '## Public Open Source Projects', '');
  for (const project of landing.projects || []) {
    lines.push(`- [${project.name}](${project.href}) (${project.language}) — ${project.description}`);
  }

  lines.push('', '## Contact', '');
  for (const contact of landing.contacts || []) {
    const detail = contact.sub ? `${contact.label} ${contact.sub}` : contact.label;
    lines.push(`- [${detail}](${contact.href})`);
  }

  return `${lines.join('\n')}\n`;
}

/**
 * Render an interactive tool's overview, inputs, formulas, and references into
 * clean Markdown for /<tool>/index.html.md and /llms-full.txt.
 */
function renderToolMarkdown(tool, site) {
  const interactiveUrl = resolveSiteUrl(site.url, `/${tool.slug}/`);
  const accessibleUrl = resolveSiteUrl(site.url, `/${tool.slug}/accessible.html`);

  const lines = [
    `# ${tool.title}`,
    '',
    tool.description,
    '',
    '## Interactive Tool',
    '',
    `- Interactive calculator: [${interactiveUrl}](${interactiveUrl})`,
    `- Accessible plain-HTML overview: [${accessibleUrl}](${accessibleUrl})`,
    '',
  ];

  if (tool.summary) {
    lines.push(tool.summary, '');
  }

  if (tool.controls && tool.controls.length > 0) {
    lines.push('## Inputs and Controls', '');
    for (const group of tool.controls) {
      lines.push(`### ${group.section}`, '');
      for (const item of group.items) {
        lines.push(`- ${item}`);
      }
      lines.push('');
    }
  }

  if (tool.formulas && tool.formulas.length > 0) {
    lines.push('## Formulas and Physics', '');
    for (const formula of tool.formulas) {
      lines.push(`- \`${formula.eq}\` — ${formula.note}`);
    }
    lines.push('');
  }

  if (tool.notes && tool.notes.length > 0) {
    lines.push('## Notes', '');
    for (const note of tool.notes) {
      lines.push(`- ${note}`);
    }
    lines.push('');
  }

  if (tool.references && tool.references.length > 0) {
    lines.push('## References', '');
    for (const ref of tool.references) {
      lines.push(`- [${ref.title}](${ref.href})`);
    }
  }

  return `${lines.join('\n')}\n`;
}

/**
 * Render the root /llms.txt index following llmstxt.org conventions, pointing
 * directly to each page's /index.html.md companion.
 */
function renderLlmsTxt(site, entries) {
  const lines = [
    `# ${site.domain}`,
    '',
    `> Personal site of ${site.author} (${site.location}). Static HTML with zero trackers, strict CSP, zero-JS accessible companions, and clean Markdown mirrors.`,
    '',
    '## Pages',
    '',
  ];

  for (const entry of entries) {
    const url = resolveSiteUrl(site.url, entry.path);
    lines.push(`- [${entry.title}](${url}): ${entry.description}`);
  }

  return `${lines.join('\n')}\n`;
}

/**
 * Concatenate all Markdown page companions into /llms-full.txt for single-fetch
 * agent ingestion.
 */
function renderLlmsFullTxt(site, sections) {
  const header = `# ${site.domain} — Full Markdown Index\n\n> Canonical site: ${site.url}\n`;
  const body = sections.map((section) => String(section || '').trim()).filter(Boolean).join('\n\n---\n\n');
  return `${header}\n---\n\n${body}\n`;
}

module.exports = {
  resolveSiteUrl,
  renderLandingMarkdown,
  renderToolMarkdown,
  renderLlmsTxt,
  renderLlmsFullTxt,
};
