/**
 * Interactive controls for jarvisclark.com landing page.
 *
 * Handles theme cycling (Auto -> Light -> Dark), Low-Vision / Screen-Reader
 * mode toggling with ?view=accessible URL synchronization, and the live
 * Hydrant-style status bar inside the Open Source window.
 */
(function (rootScope) {
  'use strict';

  var THEME_CYCLE = ['auto', 'light', 'dark'];

  /**
   * Advance the theme cycle deterministically so one button covers System,
   * Light, and Dark without cluttering the compact utility bar.
   */
  function nextThemeMode(current) {
    var idx = THEME_CYCLE.indexOf(current);
    if (idx === -1) return 'auto';
    return THEME_CYCLE[(idx + 1) % THEME_CYCLE.length];
  }

  /**
   * Format a repository's host path and language into a concise single-line
   * readout for the Open Source status bar.
   */
  function formatRepoStatus(repoName, language, url) {
    var cleanPath = String(url || '').replace(/^https?:\/\//, '');
    if (!cleanPath && repoName) {
      cleanPath = 'github.com/anthonyclarka2/' + repoName;
    }
    return language ? cleanPath + ' — ' + language : cleanPath;
  }

  function themeLabel(mode) {
    if (mode === 'light') return 'Theme: Light';
    if (mode === 'dark') return 'Theme: Dark';
    return 'Theme: Auto';
  }

  if (typeof document !== 'undefined') {
    document.addEventListener('DOMContentLoaded', function () {
      var root = document.documentElement;
      var themeBtn = document.getElementById('theme-toggle');
      var a11yBtn = document.getElementById('a11y-toggle');
      var ossStatus = document.getElementById('oss-status');

      var currentTheme = root.getAttribute('data-theme');
      if (currentTheme !== 'light' && currentTheme !== 'dark') {
        currentTheme = 'auto';
      }

      function applyTheme(mode) {
        currentTheme = mode;
        if (mode === 'light' || mode === 'dark') {
          root.setAttribute('data-theme', mode);
        } else {
          root.removeAttribute('data-theme');
        }
        try {
          if (mode === 'auto') {
            localStorage.removeItem('jc-theme');
          } else {
            localStorage.setItem('jc-theme', mode);
          }
        } catch {
          // Ignore storage errors when cookies/storage are disabled.
        }
        if (themeBtn) {
          themeBtn.textContent = themeLabel(mode);
          themeBtn.setAttribute(
            'aria-label',
            'Color theme (' + mode + '). Activate to switch between Auto, Light, and Dark.'
          );
        }
      }

      function applyA11y(mode, syncUrl) {
        var isAccessible = mode === 'accessible';
        root.setAttribute('data-a11y-mode', isAccessible ? 'accessible' : 'visual');
        try {
          localStorage.setItem('jc-a11y', isAccessible ? 'accessible' : 'visual');
        } catch {
          // Ignore storage errors when cookies/storage are disabled.
        }
        if (a11yBtn) {
          a11yBtn.setAttribute('aria-pressed', String(isAccessible));
        }
        if (syncUrl && typeof window !== 'undefined' && window.history && window.history.replaceState) {
          var url = new URL(window.location.href);
          if (isAccessible) {
            url.searchParams.set('view', 'accessible');
          } else {
            url.searchParams.delete('view');
          }
          window.history.replaceState(null, '', url.toString());
        }
      }

      applyTheme(currentTheme);
      applyA11y(root.getAttribute('data-a11y-mode') === 'accessible' ? 'accessible' : 'visual', false);

      if (themeBtn) {
        themeBtn.addEventListener('click', function () {
          applyTheme(nextThemeMode(currentTheme));
        });
      }

      if (a11yBtn) {
        a11yBtn.addEventListener('click', function () {
          var currentlyOn = root.getAttribute('data-a11y-mode') === 'accessible';
          applyA11y(currentlyOn ? 'visual' : 'accessible', true);
        });
      }

      if (ossStatus) {
        var defaultStatus = ossStatus.textContent;
        var repoLinks = document.querySelectorAll('[data-repo-status]');
        repoLinks.forEach(function (link) {
          var show = function () {
            ossStatus.textContent = formatRepoStatus(
              link.getAttribute('data-repo-name'),
              link.getAttribute('data-repo-lang'),
              link.getAttribute('href')
            );
          };
          var reset = function () {
            // Preserve the active status if keyboard focus moved to another repo link.
            if (document.activeElement && document.activeElement.hasAttribute('data-repo-status')) {
              return;
            }
            ossStatus.textContent = defaultStatus;
          };
          link.addEventListener('mouseenter', show);
          link.addEventListener('focus', show);
          link.addEventListener('mouseleave', reset);
          link.addEventListener('blur', reset);
        });
      }
    });
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = {
      nextThemeMode: nextThemeMode,
      formatRepoStatus: formatRepoStatus,
    };
  } else {
    rootScope.JCSite = {
      nextThemeMode: nextThemeMode,
      formatRepoStatus: formatRepoStatus,
    };
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
