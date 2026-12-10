'use strict';

const fs = require('node:fs');
const { stripFrontmatter } = require('./paths.js');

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
 * Normalize project items whether sourced from Eleventy collections or plain objects.
 */
function normalizeProjects(projects) {
  return (projects || [])
    .map((entry) => (entry && entry.data ? entry.data : entry))
    .filter((entry) => entry && entry.draft !== true)
    .slice()
    .sort((a, b) => (a.order ?? 999) - (b.order ?? 999));
}

/**
 * Render the landing page into clean, deterministic Markdown so agents can
 * read the exact same profile, tools, projects, and contacts without HTML chrome.
 */
function renderLandingMarkdown(landing, site, projects) {
  const projectList = normalizeProjects(projects && projects.length ? projects : landing.projects);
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
  for (const project of projectList) {
    const href = project.repoUrl || project.href;
    const name = project.title || project.name;
    lines.push(`- [${name}](${href}) (${project.language}) — ${project.description}`);
  }

  lines.push('', '## Contact', '');
  for (const contact of landing.contacts || []) {
    const detail = contact.sub ? `${contact.label} ${contact.sub}` : contact.label;
    lines.push(`- [${detail}](${contact.href})`);
  }

  return `${lines.join('\n')}\n`;
}

/**
 * Render the /projects/index.html.md index page.
 */
function renderProjectsIndexMarkdown(projects, site) {
  const list = normalizeProjects(projects);
  const lines = [
    '# Open Source Projects',
    '',
    `Public open source projects by ${site.author}.`,
    '',
  ];
  for (const project of list) {
    const pageUrl = resolveSiteUrl(site.url, `${project.basePath}index.html.md`);
    lines.push(`- [${project.title}](${pageUrl}) (${project.language}) — ${project.description} ([repo](${project.repoUrl}))`);
  }
  return `${lines.join('\n')}\n`;
}

/**
 * Render a multi-output Markdown file (project, doc, or article) from its raw
 * source file while keeping frontmatter out of the published Markdown mirror.
 */
function renderMultiOutputMarkdown(item, site, options) {
  const data = item.data || {};
  const raw = fs.readFileSync(item.page.inputPath, 'utf8');
  let body = stripFrontmatter(raw).trim();
  if (options && typeof options.transformBody === 'function') {
    body = options.transformBody(body);
  }

  const lines = [`# ${data.title}`, ''];
  if (data.description) {
    lines.push(`> ${data.description}`, '');
  }
  if (data.contentType === 'project' && data.repoUrl) {
    lines.push(`Repository: [${data.repoUrl}](${data.repoUrl})`, '');
  }
  if (data.contentType === 'article' && data.publishedAt) {
    lines.push(`Published: ${String(data.publishedAt).slice(0, 10)}`, '');
  }
  if (data.contentType === 'doc' && data.docProjectTitle) {
    lines.push(`Section: ${data.docProjectTitle}`, '');
  }
  lines.push(body);
  if (site && site.url && data.basePath) {
    lines.push('', `Canonical HTML: ${resolveSiteUrl(site.url, data.basePath)}`);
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
    `- ${tool.interactiveLabel || 'Interactive calculator'}: [${interactiveUrl}](${interactiveUrl})`,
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
 * Render the root /llms.txt index following llmstxt.org conventions. Accepts
 * either a flat array of entries (placed under "## Pages") or structured
 * sections [{ heading, entries }].
 */
function renderLlmsTxt(site, sectionsOrEntries) {
  const lines = [
    `# ${site.domain}`,
    '',
    `> Personal site of ${site.author} (${site.location}). Static HTML with zero trackers, strict CSP, zero-JS accessible companions, and clean Markdown mirrors.`,
    '',
  ];

  const isSectioned =
    Array.isArray(sectionsOrEntries) &&
    sectionsOrEntries.length > 0 &&
    Array.isArray(sectionsOrEntries[0].entries);

  const sections = isSectioned
    ? sectionsOrEntries
    : [{ heading: 'Pages', entries: sectionsOrEntries || [] }];

  for (const section of sections) {
    if (!section.entries || section.entries.length === 0) {
      continue;
    }
    lines.push(`## ${section.heading}`, '');
    for (const entry of section.entries) {
      const url = resolveSiteUrl(site.url, entry.path);
      lines.push(`- [${entry.title}](${url}): ${entry.description}`);
    }
    lines.push('');
  }

  return `${lines.join('\n').trimEnd()}\n`;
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
  normalizeProjects,
  renderLandingMarkdown,
  renderProjectsIndexMarkdown,
  renderMultiOutputMarkdown,
  renderToolMarkdown,
  renderLlmsTxt,
  renderLlmsFullTxt,
};
