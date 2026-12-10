/**
 * Synchronous pre-paint theme and Low-Vision Mode initializer for the slide rule.
 *
 * Mirrors src/assets/theme.js and src/assets/site.js so the slide rule shares
 * the main site's Auto/Light/Dark cycle and ?view=accessible Low-Vision Mode
 * without any inline <script>.
 */
(function (rootScope) {
  'use strict';

  var THEME_CYCLE = ['auto', 'light', 'dark'];

  function nextThemeMode(current) {
    var idx = THEME_CYCLE.indexOf(current);
    return idx === -1 ? 'auto' : THEME_CYCLE[(idx + 1) % THEME_CYCLE.length];
  }

  function themeLabel(mode) {
    if (mode === 'light') return 'Theme: Light';
    if (mode === 'dark') return 'Theme: Dark';
    return 'Theme: Auto';
  }

  function resolveInitialPreferences(opts) {
    var search = (opts && opts.search) || '';
    var savedTheme = opts && opts.savedTheme;
    var savedA11y = opts && opts.savedA11y;
    var prefersContrast = Boolean(opts && opts.prefersContrast);
    var theme = savedTheme === 'light' || savedTheme === 'dark' ? savedTheme : 'auto';

    var viewParam = '';
    if (search) {
      var params = new URLSearchParams(search);
      viewParam = params.get('view') || '';
    }

    var a11yMode = 'visual';
    if (viewParam === 'accessible') a11yMode = 'accessible';
    else if (viewParam === 'visual') a11yMode = 'visual';
    else if (savedA11y === 'accessible' || savedA11y === 'visual') a11yMode = savedA11y;
    else if (prefersContrast) a11yMode = 'accessible';

    return { theme: theme, a11yMode: a11yMode };
  }

  if (typeof document !== 'undefined') {
    var root = document.documentElement;
    var savedTheme = null;
    var savedA11y = null;
    try {
      savedTheme = localStorage.getItem('jc-theme');
      savedA11y = localStorage.getItem('jc-a11y');
    } catch {
      // Storage may be blocked in strict privacy contexts.
    }

    var prefersContrast = Boolean(
      typeof window !== 'undefined' &&
        window.matchMedia &&
        window.matchMedia('(prefers-contrast: more)').matches
    );

    var prefs = resolveInitialPreferences({
      search: typeof window !== 'undefined' ? window.location.search : '',
      savedTheme: savedTheme,
      savedA11y: savedA11y,
      prefersContrast: prefersContrast,
    });

    if (prefs.theme === 'light' || prefs.theme === 'dark') {
      root.setAttribute('data-theme', prefs.theme);
    } else {
      root.removeAttribute('data-theme');
    }
    root.setAttribute('data-a11y-mode', prefs.a11yMode);

    document.addEventListener('DOMContentLoaded', function () {
      var themeBtn = document.getElementById('theme-toggle');
      var a11yBtn = document.getElementById('a11y-toggle');
      var currentTheme = root.getAttribute('data-theme');
      if (currentTheme !== 'light' && currentTheme !== 'dark') currentTheme = 'auto';

      function applyTheme(mode) {
        currentTheme = mode;
        if (mode === 'light' || mode === 'dark') root.setAttribute('data-theme', mode);
        else root.removeAttribute('data-theme');
        try {
          if (mode === 'auto') localStorage.removeItem('jc-theme');
          else localStorage.setItem('jc-theme', mode);
        } catch {
          // Ignore storage errors.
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
          // Ignore storage errors.
        }
        if (a11yBtn) a11yBtn.setAttribute('aria-pressed', String(isAccessible));
        if (syncUrl && typeof window !== 'undefined' && window.history && window.history.replaceState) {
          var url = new URL(window.location.href);
          if (isAccessible) url.searchParams.set('view', 'accessible');
          else url.searchParams.delete('view');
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
          var on = root.getAttribute('data-a11y-mode') === 'accessible';
          applyA11y(on ? 'visual' : 'accessible', true);
        });
      }
    });
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { resolveInitialPreferences: resolveInitialPreferences, nextThemeMode: nextThemeMode };
  } else {
    rootScope.JCTheme = { resolveInitialPreferences: resolveInitialPreferences, nextThemeMode: nextThemeMode };
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
