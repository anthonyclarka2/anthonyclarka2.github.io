/**
 * Synchronous pre-paint theme and accessibility mode initializer.
 *
 * Why this lives in an external file loaded in <head>: strict CSP forbids
 * 'unsafe-inline' scripts, and applying data-theme / data-a11y-mode before
 * first paint prevents a light/dark or visual/low-vision flash.
 */
(function (rootScope) {
  'use strict';

  /**
   * Resolve initial theme ('auto' | 'light' | 'dark') and accessibility mode
   * ('visual' | 'accessible') from URL query parameters, saved storage, and
   * OS contrast preferences.
   */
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
    if (viewParam === 'accessible') {
      a11yMode = 'accessible';
    } else if (viewParam === 'visual') {
      a11yMode = 'visual';
    } else if (savedA11y === 'accessible' || savedA11y === 'visual') {
      a11yMode = savedA11y;
    } else if (prefersContrast) {
      a11yMode = 'accessible';
    }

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
      // Storage may be blocked in strict privacy contexts; fall back cleanly.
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

    // Leave data-theme unset for 'auto' so CSS color-scheme: light dark tracks OS changes live.
    if (prefs.theme === 'light' || prefs.theme === 'dark') {
      root.setAttribute('data-theme', prefs.theme);
    } else {
      root.removeAttribute('data-theme');
    }
    root.setAttribute('data-a11y-mode', prefs.a11yMode);
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { resolveInitialPreferences: resolveInitialPreferences };
  } else {
    rootScope.JCTheme = { resolveInitialPreferences: resolveInitialPreferences };
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
