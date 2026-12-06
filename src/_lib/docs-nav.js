'use strict';

/**
 * Build ordered sidebar, breadcrumb, and prev/next navigation metadata for
 * a documentation page within its docProject group.
 */
function buildDocNavigation(docsCollection, currentItem) {
  const currentProject = currentItem && currentItem.data && currentItem.data.docProject;
  if (!currentProject) {
    return {
      projectTitle: '',
      sidebar: [],
      breadcrumbs: [],
      prev: null,
      next: null,
    };
  }

  const siblings = (docsCollection || [])
    .filter((entry) => entry && entry.data && entry.data.docProject === currentProject && entry.data.draft !== true)
    .slice()
    .sort((a, b) => {
      const orderDiff = (a.data.order ?? 999) - (b.data.order ?? 999);
      if (orderDiff !== 0) {
        return orderDiff;
      }
      return String(a.data.title || '').localeCompare(String(b.data.title || ''));
    });

  const currentBasePath = currentItem.data.basePath;
  const projectTitle = currentItem.data.docProjectTitle || currentProject;
  const landing = siblings.find((entry) => entry.data.docLanding === true) || siblings[0];

  const sidebar = siblings.map((entry) => ({
    title: entry.data.title,
    url: entry.data.basePath,
    accessibleUrl: `${entry.data.basePath}accessible.html`,
    active: entry.data.basePath === currentBasePath,
    order: entry.data.order ?? 999,
  }));

  const currentIndex = siblings.findIndex((entry) => entry.data.basePath === currentBasePath);
  const prevEntry = currentIndex > 0 ? siblings[currentIndex - 1] : null;
  const nextEntry = currentIndex >= 0 && currentIndex < siblings.length - 1 ? siblings[currentIndex + 1] : null;

  const breadcrumbs = [
    { label: 'Home', href: '/', accessibleHref: '/accessible.html' },
    {
      label: projectTitle,
      href: landing ? landing.data.basePath : `/docs/${currentProject}/`,
      accessibleHref: `${landing ? landing.data.basePath : `/docs/${currentProject}/`}accessible.html`,
    },
  ];
  if (currentItem.data.docLanding !== true) {
    breadcrumbs.push({
      label: currentItem.data.title,
      href: currentBasePath,
      accessibleHref: `${currentBasePath}accessible.html`,
      current: true,
    });
  }

  return {
    projectTitle,
    sidebar,
    breadcrumbs,
    prev: prevEntry
      ? {
          title: prevEntry.data.title,
          url: prevEntry.data.basePath,
          accessibleUrl: `${prevEntry.data.basePath}accessible.html`,
        }
      : null,
    next: nextEntry
      ? {
          title: nextEntry.data.title,
          url: nextEntry.data.basePath,
          accessibleUrl: `${nextEntry.data.basePath}accessible.html`,
        }
      : null,
  };
}

module.exports = {
  buildDocNavigation,
};
