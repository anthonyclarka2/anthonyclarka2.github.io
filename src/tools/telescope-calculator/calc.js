/**
 * Interactive diffraction-limit & interferometer resolution calculator.
 *
 * Extracted into an external module so docs/telescope-calculator/index.html
 * enforces strict zero-'unsafe-inline' CSP, and pure calculation/formatting
 * helpers can be unit-tested directly under Node.
 */
(function (rootScope) {
  'use strict';

  /* ---------------------------------------------------------------- constants */
  var C = 299792458; // m/s
  var AU = 1.495978707e11; // m
  var LM = C * 60; // light-minute, m
  var LH = C * 3600; // light-hour, m

  var DIST = { au: { m: AU, label: 'AU' }, lm: { m: LM, label: 'light-min' }, lh: { m: LH, label: 'light-hr' } };
  var WL = { nm: 1e-9, um: 1e-6, mm: 1e-3, cm: 1e-2, m: 1 };
  var DIA = { mm: 1e-3, cm: 1e-2, m: 1, km: 1e3 };
  var SEP = { m: 1, km: 1e3 };

  /* ------------------------------------------------------------- formatting */
  function sig(x, n) {
    if (!isFinite(x) || x === 0) return '0';
    var neg = x < 0;
    x = Math.abs(x);
    n = n || 4;
    var e = Math.floor(Math.log10(x));
    var s;
    if (e >= -6 && e < 21 && n - 1 - e >= 0) {
      s = x.toFixed(n - 1 - e);
      if (s.indexOf('.') >= 0) s = s.replace(/\.?0+$/, '');
    } else {
      s = x.toExponential(Math.max(0, n - 1))
        .replace(/(\.\d*?)0+e/, '$1e')
        .replace(/\.e/, 'e');
    }
    return (neg ? '-' : '') + s;
  }

  function num4(v) {
    return isFinite(v) && v > 0 ? sig(v, 4) : '—';
  }

  function decadeLabel(e) {
    return e < -18 || e > 15 ? '1e' + e + ' m' : fmtLen(Math.pow(10, e));
  }

  function fmtLen(x) {
    if (!isFinite(x)) return '—';
    var a = Math.abs(x);
    if (a === 0) return '0';
    var p = [
      [1e12, 'Tm'],
      [1e9, 'Gm'],
      [1e6, 'Mm'],
      [1e3, 'km'],
      [1, 'm'],
      [1e-3, 'mm'],
      [1e-6, 'µm'],
      [1e-9, 'nm'],
      [1e-12, 'pm'],
      [1e-15, 'fm'],
    ];
    for (var i = 0; i < p.length; i++) {
      if (a >= p[i][0]) return sig(x / p[i][0]) + ' ' + p[i][1];
    }
    return sig(x / 1e-18) + ' am';
  }

  function fmtLenParts(x) {
    var s = fmtLen(x).split(' ');
    return { n: s[0], u: s.length > 1 ? s[1] : '' };
  }

  function fmtAngle(rad) {
    if (!isFinite(rad)) return '—';
    var as = rad * 206264.806; // arcseconds
    var mas = as * 1e3;
    var uas = mas * 1e3;
    var out;
    if (rad >= 1) {
      out = [sig(rad, 4) + ' rad'];
      if (as >= 1) out.push(sig(as, 4) + '″');
    } else if (as >= 1) {
      out = [sig(as, 4) + '″'];
      if (mas >= 1) out.push(sig(mas, 3) + ' mas');
    } else if (mas >= 1) {
      out = [sig(mas, 4) + ' mas'];
      if (uas >= 1) out.push(sig(uas, 3) + ' µas');
    } else {
      out = [sig(uas, 4) + ' µas'];
    }
    return out.join('  ·  ');
  }

  function fmtTime(s) {
    if (!isFinite(s)) return '—';
    var d = s / 86400;
    if (d >= 1) return sig(d, 3) + ' days';
    if (s >= 3600) return sig(s / 3600, 3) + ' hours';
    if (s >= 60) return sig(s / 60, 3) + ' minutes';
    if (s >= 1) return sig(s, 3) + ' seconds';
    if (s >= 1e-3) return sig(s * 1e3, 3) + ' ms';
    if (s >= 1e-6) return sig(s * 1e6, 3) + ' µs';
    return sig(s * 1e9, 3) + ' ns';
  }

  /**
   * Compute angular and linear resolution for both a single circular aperture
   * and an equidistant N-element interferometer.
   */
  function computeResolution(opts) {
    var d = opts.d;
    var lam = opts.lam;
    var D = opts.D;
    var k = opts.k;
    var on = Boolean(opts.on);
    var n = Math.max(2, Math.round(opts.n));
    var s = opts.s;
    var B = (n - 1) * s;
    var dishArea = Math.PI * Math.pow(D / 2, 2);

    return {
      d: d,
      lam: lam,
      D: D,
      k: k,
      on: on,
      n: n,
      s: s,
      B: B,
      dishArea: dishArea,
      arrayArea: n * dishArea,
      th1: D > 0 ? (k * lam) / D : NaN,
      sz1: D > 0 ? ((k * lam) / D) * d : NaN,
      th2: B > 0 ? (k * lam) / B : NaN,
      sz2: B > 0 ? ((k * lam) / B) * d : NaN,
    };
  }

  function anyInstrument(st) {
    return st.D > 0 || (st.on && st.B > 0);
  }

  if (typeof document !== 'undefined') {
    var $ = function (id) {
      return document.getElementById(id);
    };

    var FIELD_NAMES = {
      dist: 'Distance',
      wl: 'Wavelength',
      dia: 'Aperture diameter',
      ntel: 'Number of telescopes',
      sep: 'Spacing',
    };
    var unreadable = [];

    function num(id, scale) {
      var el = $(id);
      var raw = el.value;
      var v = parseFloat(raw) * (scale || 1);
      var ok =
        raw.trim() !== '' &&
        isFinite(v) &&
        (id === 'dist' || id === 'wl' ? v > 0 : v >= 0) &&
        !el.validity.rangeUnderflow &&
        !el.validity.rangeOverflow;
      if (ok) {
        el.removeAttribute('aria-invalid');
      } else {
        el.setAttribute('aria-invalid', 'true');
        unreadable.push(id);
      }
      return ok ? v : NaN;
    }

    function read() {
      return computeResolution({
        d: num('dist', DIST[$('dist-u').value].m),
        lam: num('wl', WL[$('wl-u').value]),
        D: num('dia', DIA[$('dia-u').value]),
        k: parseFloat($('criterion').value),
        on: $('ifon').checked,
        n: num('ntel'),
        s: num('sep', SEP[$('sep-u').value]),
      });
    }

    var DIST_CHIPS = [
      { t: 'Mercury', v: 0.387 },
      { t: 'Venus', v: 0.723 },
      { t: 'Earth', v: 1 },
      { t: 'Mars', v: 1.524 },
      { t: 'Jupiter', v: 5.203 },
      { t: 'Saturn', v: 9.537 },
      { t: 'Uranus', v: 19.19 },
      { t: 'Neptune', v: 30.07 },
      { t: 'Pluto', v: 39.48 },
      { t: 'Heliopause', v: 120 },
    ];
    var WL_CHIPS = [
      { t: '21 cm H I', v: 21, u: 'cm' },
      { t: '6 cm', v: 6, u: 'cm' },
      { t: '1.3 cm', v: 1.3, u: 'cm' },
      { t: '8 mm', v: 8, u: 'mm' },
      { t: '1.3 mm ALMA', v: 1.3, u: 'mm' },
      { t: '870 µm', v: 870, u: 'um' },
      { t: '550 nm V', v: 550, u: 'nm' },
      { t: '500 nm', v: 500, u: 'nm' },
      { t: '1.6 µm NIR', v: 1.6, u: 'um' },
      { t: '2.2 µm JWST', v: 2.2, u: 'um' },
      { t: '8 µm MIR', v: 8, u: 'um' },
    ];
    var TEL_CHIPS = [
      { t: 'Eye 7 mm', v: 7, u: 'mm' },
      { t: 'Binocular 50 mm', v: 50, u: 'mm' },
      { t: 'Hobby 200 mm', v: 200, u: 'mm' },
      { t: 'Hubble 2.4 m', v: 2.4, u: 'm' },
      { t: 'VLT 8.2 m', v: 8.2, u: 'm' },
      { t: 'JWST 6.5 m', v: 6.5, u: 'm' },
      { t: 'ELT 39 m', v: 39, u: 'm' },
    ];
    var IF_CHIPS = [
      { t: 'VLT-style 130 m', n: 4, s: 43.3, u: 'm' },
      { t: 'CHARA 800 m', n: 6, s: 160, u: 'm' },
      { t: 'VLBA (10 Mm)', n: 10, s: 1111, u: 'km' },
      { t: 'Earth orbit', n: 2, s: 7000, u: 'km' },
    ];
    var REFS = [
      { t: '(none)', v: 0 },
      { t: 'Fingernail 1 cm', v: 0.01 },
      { t: 'Golf ball', v: 0.0427 },
      { t: 'Car 4.5 m', v: 4.5 },
      { t: 'Football pitch', v: 105 },
      { t: 'Statue of Unity 179 m', v: 179 },
      { t: 'Everest 8849 m', v: 8849 },
      { t: 'Earth 12 742 km', v: 1.2742e7 },
      { t: 'Sun 1.3927e9 m', v: 1.3927e9 },
      { t: 'Neptune radius 2.46e7 m', v: 2.4622e7 },
    ];

    function buildChips(host, items, onPick) {
      items.forEach(function (it) {
        var b = document.createElement('button');
        b.type = 'button';
        b.className = 'chip';
        b.textContent = it.t;
        b.addEventListener('click', function () {
          onPick(it, b);
        });
        host.appendChild(b);
      });
    }

    function card(k, v, u) {
      return (
        '<div class="card"><div class="ck">' +
        k +
        '</div><div class="cv">' +
        v +
        (u ? '<span class="u">' + u + '</span>' : '') +
        '</div></div>'
      );
    }

    var announceTimer = null;
    var booted = false;

    function targetDistance(st) {
      var unit = DIST[$('dist-u').value];
      return sig(st.d / unit.m, 4) + ' ' + unit.label;
    }

    function announce(st) {
      /* Stay silent on opening paint so live regions do not speak unrequested. */
      if (!booted) {
        booted = true;
        return;
      }
      if (announceTimer) clearTimeout(announceTimer);
      announceTimer = setTimeout(function () {
        announceTimer = null;
        var said = [];
        if (st.D > 0) {
          said.push('Single telescope resolves ' + fmtLen(st.sz1) + ' at ' + fmtLen(st.d) + ' (' + targetDistance(st) + ').');
        }
        if (st.on && st.B > 0) {
          if (st.D > 0) said.push('Total collecting area for ' + st.n + ' dishes: ' + sig(st.arrayArea, 4) + ' m².');
          said.push(
            'Interferometer resolves ' + fmtLen(st.sz2) +
            (st.D > 0 ? ', ' + sig(st.sz1 / st.sz2, 3) + ' times finer than the single dish.' : '.')
          );
        }
        if (!anyInstrument(st)) said.push('No valid instrument.');
        $('announce').textContent = said.join(' ');
      }, 400);
    }

    function draw(st) {
      var W = 820;
      var H = 430;
      var M = { t: 16, r: 46, b: 46, l: 76 };
      var pw = W - M.l - M.r;
      var ph = H - M.t - M.b;

      var xMin = 0.1;
      var xMax = 1000; // AU
      var lx0 = Math.log10(xMin);
      var lx1 = Math.log10(xMax);

      var N = 160;
      var pts = [];
      var refV = parseFloat($('refsel').value);
      for (var i = 0; i <= N; i++) {
        var lx = lx0 + ((lx1 - lx0) * i) / N;
        var au = Math.pow(10, lx);
        var L = au * AU;
        var p = { lx: lx, au: au };
        if (st.D > 0) p.y1 = (st.k * st.lam / st.D) * L;
        if (st.on && st.B > 0) p.y2 = (st.k * st.lam / st.B) * L;
        pts.push(p);
      }

      var vals = [];
      pts.forEach(function (pt) {
        if (isFinite(pt.y1)) vals.push(pt.y1);
        if (isFinite(pt.y2)) vals.push(pt.y2);
      });
      if (!vals.length) {
        $('chart-plot').innerHTML =
          '<rect class="chart-bg" x="76" y="16" width="698" height="368"/>' +
          '<text class="chart-empty" x="425" y="196" text-anchor="middle">' +
          'No resolvable instrument — enter an aperture diameter, or enable an array with a non-zero spacing.</text>';
        $('chart-desc').textContent =
          'Nothing to plot. No resolvable instrument has been entered — set an ' +
          'aperture diameter, or enable an array with a non-zero spacing.';
        return;
      }

      if (refV > 0) vals.push(refV);
      var yMin = Math.min.apply(null, vals);
      var yMax = Math.max.apply(null, vals);
      var lo = Math.log10(yMin);
      var hi = Math.log10(yMax);
      var pad = Math.max(0.12, (hi - lo) * 0.07);
      var ly0 = lo - pad;
      var ly1 = hi + pad;
      if (ly1 - ly0 < 1.2) ly1 = ly0 + 1.2;
      if (!Number.isFinite(ly0) || !Number.isFinite(ly1) || ly1 - ly0 > 800) {
        showInvalid('Chart values are outside the supported range.');
        return;
      }

      function X(val) {
        return M.l + ((val - lx0) / (lx1 - lx0)) * pw;
      }
      function Y(val) {
        return M.t + ph - ((val - ly0) / (ly1 - ly0)) * ph;
      }

      var s = [];
      s.push('<rect class="chart-bg" x="' + M.l + '" y="' + M.t + '" width="' + pw + '" height="' + ph + '"/>');

      for (var e = Math.ceil(ly0), ticks = 0; e <= Math.floor(ly1) && ticks < 801; e++, ticks++) {
        var y = Y(e);
        s.push('<line class="chart-grid" x1="' + M.l + '" y1="' + y.toFixed(1) + '" x2="' + (M.l + pw) + '" y2="' + y.toFixed(1) + '"/>');
        s.push('<text class="chart-label" x="' + (M.l - 9) + '" y="' + (y + 4).toFixed(1) + '" text-anchor="end">' + decadeLabel(e) + '</text>');
      }

      for (var d = Math.ceil(lx0); d <= Math.floor(lx1); d++) {
        var x = X(d);
        var lab = sig(Math.pow(10, d), 4) + ' AU';
        s.push('<line class="chart-grid" x1="' + x.toFixed(1) + '" y1="' + M.t + '" x2="' + x.toFixed(1) + '" y2="' + (M.t + ph) + '"/>');
        s.push('<text class="chart-label" x="' + x.toFixed(1) + '" y="' + (M.t + ph + 18) + '" text-anchor="middle">' + lab + '</text>');
      }

      var refShown = refV > 0 && Math.log10(refV) >= ly0 && Math.log10(refV) <= ly1;
      var rlab =
        refV > 0
          ? (function (r) {
              for (var idx = 0; idx < REFS.length; idx++) {
                if (REFS[idx].v === r) return REFS[idx].t;
              }
              return fmtLen(r);
            })(refV)
          : '';
      if (refShown) {
        var yr = Y(Math.log10(refV));
        s.push('<line class="chart-ref-line" x1="' + M.l + '" y1="' + yr.toFixed(1) + '" x2="' + (M.l + pw) + '" y2="' + yr.toFixed(1) + '"/>');
        s.push('<text class="chart-ref-label" x="' + (M.l + pw - 6) + '" y="' + (yr - 7).toFixed(1) + '" text-anchor="end">' + rlab + '</text>');
      }

      function path(key, cls) {
        var dStr = '';
        var started = false;
        pts.forEach(function (pt) {
          if (!isFinite(pt[key])) return;
          var px = X(pt.lx).toFixed(2);
          var py = Y(Math.log10(pt[key])).toFixed(2);
          dStr += (started ? 'L' : 'M') + px + ' ' + py;
          started = true;
        });
        if (dStr) s.push('<path class="' + cls + '" d="' + dStr + '"/>');
      }

      path('y1', 'chart-curve-single');
      path('y2', 'chart-curve-array');

      s.push('<text class="chart-axis" x="' + (M.l + pw / 2) + '" y="' + (H - 8) + '" text-anchor="middle">Distance</text>');
      s.push('<text class="chart-axis" transform="translate(16,' + (M.t + ph / 2) + ') rotate(-90)" text-anchor="middle">Smallest resolvable object (metres)</text>');

      $('chart-plot').innerHTML = s.join('');

      var desc = [
        'Log-log plot of the smallest resolvable object against distance, from ' +
          xMin +
          ' to ' +
          xMax +
          ' astronomical units.',
      ];
      if (st.D > 0) {
        desc.push(
          'The single-telescope curve runs from ' +
            fmtLen((st.k * st.lam / st.D) * xMin * AU) +
            ' at the near edge to ' +
            fmtLen((st.k * st.lam / st.D) * xMax * AU) +
            ' at the far edge.'
        );
      }
      if (st.on && st.B > 0) {
        desc.push(
          'The interferometer curve runs from ' +
            fmtLen((st.k * st.lam / st.B) * xMin * AU) +
            ' to ' +
            fmtLen((st.k * st.lam / st.B) * xMax * AU) +
            (st.D > 0 ? ', ' + sig(st.sz1 / st.sz2, 3) + ' times finer.' : '.')
        );
      }
      if (refShown) {
        desc.push(
          'A horizontal reference bar marks ' +
            rlab +
            (st.D > 0 ? ', which the single telescope can just resolve at ' + fmtLen(refV / st.th1) + '.' : '.')
        );
      } else if (refV > 0) {
        desc.push('The selected reference object lies outside the plotted range.');
      }
      $('chart-desc').textContent = desc.join(' ');
    }

    function showInvalid(message) {
      clearTimeout(announceTimer);
      $('announce').textContent = '';
      $('err').hidden = false;
      $('err').textContent = message;
      $('arr-big').hidden = $('leg-array').hidden = true;
      ['single-val', 'single-tag', 'single-sub', 'cards', 'note', 'chart-plot',
        'dist-m', 'wl-m', 'dia-m', 'sep-m', 'ntel-m'].forEach(function (id) {
        $(id).innerHTML = '';
      });
      $('chart-desc').textContent = message;
    }

    function render() {
      unreadable = [];
      var st = read();

      var msg = unreadable.length
        ? 'Cannot read ' +
          unreadable
            .map(function (id) {
              return FIELD_NAMES[id] || id;
            })
            .join(', ') +
          '. Enter a positive number in the field marked in red.'
        : '';
      if (msg) return showInvalid(msg);
      function validCurve(angle, size) {
        return size > 0 && Number.isFinite(size) && angle > 0 &&
          Number.isFinite(angle * 1000 * AU) && Number.isFinite(1 / angle);
      }
      if ((st.D > 0 && (!validCurve(st.th1, st.sz1) || !Number.isFinite(st.dishArea) || st.dishArea === 0 ||
          (st.on && !Number.isFinite(st.arrayArea)))) ||
          (st.on && st.B > 0 && !validCurve(st.th2, st.sz2))) {
        return showInvalid('Results are outside the supported range. Adjust the input values.');
      }
      $('err').textContent = '';
      $('err').hidden = true;

      $('dist-m').textContent = fmtLen(st.d) + ' · ' + fmtTime(st.d / C) + ' lt';
      $('wl-m').textContent = fmtLen(st.lam);
      $('dia-m').textContent = fmtLen(st.D);
      $('sep-m').textContent = fmtLen(st.s);
      $('ntel-m').textContent = st.n + ' dishes · B = ' + fmtLen(st.B);

      var p1 = fmtLenParts(st.sz1);
      $('single-val').innerHTML = p1.n + '<span class="u">' + p1.u + '</span>';
      $('single-tag').textContent = 'D = ' + fmtLen(st.D);
      $('single-sub').textContent =
        'θ = ' +
        fmtAngle(st.th1) +
        '   ·   at ' +
        targetDistance(st) +
        '   ·   k·λ·L/D = ' +
        sig(st.k, 3) +
        ' × ' +
        fmtLen(st.lam) +
        ' × ' +
        fmtLen(st.d) +
        ' / ' +
        fmtLen(st.D);

      /* Toggle visibility via HTML hidden attribute so strict style-src 'self' stays clean. */
      var showArray = Boolean(st.on && st.B > 0);
      $('arr-big').hidden = !showArray;
      $('leg-array').hidden = !showArray;
      if (showArray) {
        var p2 = fmtLenParts(st.sz2);
        $('arr-val').innerHTML = p2.n + '<span class="u">' + p2.u + '</span>';
        $('arr-tag').textContent = 'B = ' + fmtLen(st.B);
        $('arr-sub').textContent =
          'θ = ' +
          fmtAngle(st.th2) +
          '   ·   baseline = (N−1)·s = ' +
          (st.n - 1) +
          ' × ' +
          fmtLen(st.s) +
          (st.D > 0 ? '   ·   ' + sig(st.sz1 / st.sz2, 3) + '× better than the single dish' : '');
      }

      var html = '';
      html += card('Angular resolution', num4(st.th1), 'rad');
      html += card('Airy disk width', num4(st.D > 0 ? (2.44 * st.lam) / st.D : NaN), 'rad');
      html += card('Max baseline B', st.B > 0 ? fmtLen(st.B) : '—', '');
      html += card('Array θ', st.on ? num4(st.th2) : '—', st.on ? 'rad' : '');
      html += card('Max source size', st.on ? num4(st.s > 0 ? st.lam / st.s : NaN) : '—', st.on ? 'rad (λ/s)' : '');
      html += card('Collecting area per dish', st.D > 0 ? sig(st.dishArea, 4) : '—', 'm²');
      if (showArray && st.D > 0) {
        html += card('Total array area', sig(st.arrayArea, 4), 'm²');
        html += card('Gain vs single', sig(st.sz1 / st.sz2, 4), '×');
      }
      $('cards').innerHTML = html;

      var notes = [];
      if (st.D > 0) {
        var maxDist1m = 1 / st.th1;
        notes.push(
          '<b>Equivalent to resolving a 1 m object at up to ' +
            fmtLen(maxDist1m) +
            ' from the telescope</b> (' +
            fmtTime(maxDist1m / C) +
            ' of light travel).'
        );
      }
      if (st.on && st.B > 0) {
        var gainTxt = st.D > 0 ? ' — ' + sig(st.sz1 / st.sz2, 3) + '× the baseline gain' : '';
        var areaTxt = st.D > 0 ? '. The ' + st.n + ' unobstructed dishes have a total collecting area of ' +
          sig(st.arrayArea, 4) + ' m² (' + sig(st.dishArea, 4) + ' m² per dish).' : '.';
        notes.push(
          'The array resolves a 1 m object out to <b>' +
            fmtLen(1 / st.th2) +
            '</b> (' +
            fmtTime(1 / st.th2 / C) +
            ' of light travel)' +
            gainTxt +
            areaTxt
        );
        if (st.s > 0 && st.lam / st.s > 1e-3) {
          notes.push(
            'Its <i>downside</i>: sources larger than θ ≈ ' +
              fmtAngle(st.lam / st.s) +
              ' (≈ ' +
              fmtLen((st.lam / st.s) * st.d) +
              ' across at this distance) risk being split up by grating lobes.'
          );
        }
      }
      if (st.D > 0 && st.sz1 > 1.2742e7) {
        notes.push('At this distance the resolution is coarser than <b>Earth itself</b> — you would see the planet as a single unresolved dot.');
      }
      if (st.D > 0 && (st.k * st.lam) / st.D > 0.05) {
        notes.push(
          '⚠ <b>Outside the formula\'s validity:</b> λ/D = ' +
            sig(st.lam / st.D, 3) +
            ' is far too large. The criterion needs sinθ = k·λ/D ≤ 1, and the small-angle step ' +
            's = L·θ no longer holds — at this aperture/wavelength the instrument cannot resolve ' +
            'two points at all, so treat the figure above as a formal limit only.'
        );
      }
      if (!anyInstrument(st)) {
        notes.push('⚠ <b>No valid instrument:</b> enter a telescope diameter (or an array spacing) larger than zero.');
      }
      $('note').innerHTML = notes.join('<br><br>');

      draw(st);
      announce(st);
    }

    document.addEventListener('DOMContentLoaded', function () {
      buildChips($('dist-chips'), DIST_CHIPS, function (it) {
        $('dist').value = it.v;
        $('dist-u').value = 'au';
        render();
      });
      buildChips($('wl-chips'), WL_CHIPS, function (it) {
        $('wl').value = it.v;
        $('wl-u').value = it.u;
        render();
      });
      buildChips($('tel-chips'), TEL_CHIPS, function (it) {
        $('dia').value = it.v;
        $('dia-u').value = it.u;
        render();
      });
      buildChips($('if-chips'), IF_CHIPS, function (it) {
        $('ntel').value = it.n;
        $('sep').value = it.s;
        $('sep-u').value = it.u;
        $('ifon').checked = true;
        render();
      });

      var refSel = $('refsel');
      REFS.forEach(function (r) {
        var o = document.createElement('option');
        o.value = r.v;
        o.textContent = r.t;
        refSel.appendChild(o);
      });

      ['dist', 'dist-u', 'wl', 'wl-u', 'dia', 'dia-u', 'criterion', 'ifon', 'ntel', 'sep', 'sep-u', 'refsel'].forEach(function (id) {
        var el = $(id);
        el.addEventListener('input', render);
        el.addEventListener('change', render);
      });

      render();
    });
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = {
      computeResolution: computeResolution,
      fmtLen: fmtLen,
      sig: sig,
      decadeLabel: decadeLabel,
    };
  } else {
    rootScope.JCCalc = {
      computeResolution: computeResolution,
      fmtLen: fmtLen,
      sig: sig,
      decadeLabel: decadeLabel,
    };
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
