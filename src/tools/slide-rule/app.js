/**
 * Wiring: read the input, plan the calculation, render the rule, play it.
 *
 * The only module that knows about events. Everything it does is translate
 * between the DOM and the modules below: parser, geometry, plan, tween,
 * camera, rule669, and render.
 */
(function () {
  'use strict';

  const { plan } = window.SlideRulePlan;
  const { createBeatTimeline } = window.SlideRuleTween;
  const { camera, easeInOutCubic, fitBox } = window.SlideRuleCamera;
  const render = window.SlideRuleRender;
  const rule669 = window.SlideRule669;
  const { CHALLENGES, evaluateChallenge } = window.SlideRuleChallenge;

  /* The rule as the geometry module wants it: one decade, and an axis the length
     of the graduated stock in rule units. Taking the axis from rule669 rather
     than choosing a round number means the drawing, the camera and the planner
     all measure the same rule -- the instrument's own proportions, not a
     convenient 1000. */
  const RULE = { axisPx: rule669.AXIS_W, decades: 1 };

  const $ = (id) => document.getElementById(id);
  const svg = $('rule');
  const expr = $('expr');

  let parts = null;
  let miniParts = null;
  let legendParts = null;
  let loupeParts = null;
  let current = null;      // the plan being shown
  let cam = null;
  let face = 'front';
  /* The face the reader picked with the Front/Back buttons, if any. Separate
     from `face`, which is whichever face is currently drawn: a choice has to
     survive the redraws that follow it, or the buttons do nothing. */
  let faceChoice = null;
  let raf = 0;
  let startedAt = 0;
  let playing = false;
  let beats = [];
  let beatTimeline = null;
  let currentMotionMs = 0;

  let guidedMode = true;
  let xrayMode = false;
  let loupeMode = false;
  let challengeMode = false;
  let challengeIdx = 0;
  let challengeSolved = false;
  const solvedChallenges = new Set();

  let curSlide = 0;
  let curCursor = 0;
  let curFocusX = 0;
  let curFocusY = 0;
  let curFocusOn = false;
  let manualDrag = null;
  let userScrolled = false;
  let autoScrolling = false;

  /**
   * Zoom, as the camera takes it: the camera computes `window.width =
   * viewport.width / zoom`, so to frame a rule `span` units wide across the
   * whole viewport the zoom is `viewport.width / span`. A LARGER zoom shows
   * less of the rule and so zooms in.
   *
   * That ratio is the thing to get right. Its reciprocal -- span over viewport
   * width -- produces a window a seventh of the rule's length, which is the
   * mistake this comment exists to prevent.
   *
   * `overview` frames the whole rule. `close` multiplies by CLOSE_FACTOR,
   * showing roughly a third of it, which is where the fine graduations between
   * the labelled ones become readable -- the reason the view zooms at all.
   */
  const CLOSE_FACTOR = 2.5;

  /* How large each view draws the rule, in screen pixels per rule unit.
     Both are fixed numbers rather than fractions of the container, which is the
     whole point: an element sized to the container is stretched to fit it, and
     the two views were stretched by 1.1x and 5.4x respectively.

     Fixed sizes also let the main view be LARGER than its container. It then
     overflows to the right and the reader scrolls, rather than the rule being
     squeezed to whatever width happens to be left over.

     The overview is the exception, and deliberately so: its whole job is to show
     the entire instrument at once, so it takes the smaller of this figure and
     whatever the container can hold. Shown at a fixed size on a phone it would
     overflow exactly like the main view, and an overview you have to scroll is
     not an overview. Its height follows from the rule's own proportions either
     way, so narrowing it cannot distort it. */
  const DETAIL_PX_PER_UNIT = 1.25;
  const OVERVIEW_PX_PER_UNIT = 0.55;

  function zoomFor(which, viewport) {
    // Framed against what is DRAWN, not the graduated axis: the caps and the
    // overhang are part of the picture and the view has to include them.
    const extent = render.drawnExtent(RULE.axisPx);
    const framing = Math.max(viewport.width, 1) / extent.width;
    return which === 'close' ? framing * CLOSE_FACTOR : framing;
  }

  /* Reduced motion is a request, not a preference to be argued with: the
     animation is the explanation, so it jumps straight to the settled state
     rather than removing the explanation with it. */
  const reduced = window.matchMedia
    && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const PAUSE_MS = reduced ? 0 : 500;

  /* ------------------------------------------------------------------ chips */
  const CHIPS = [
    { t: '2.5 * 3.7', v: '2.5 * 3.7' },
    { t: '144 / 12', v: '144 / 12' },
    { t: '7 ^ 3', v: '7 ^ 3' },
    { t: 'sqrt(144)', v: 'sqrt(144)' },
    { t: 'cbrt(250)', v: 'cbrt(250)' },
    { t: 'sin(30)', v: 'sin(30)' },
    { t: 'cos(60)', v: 'cos(60)' },
    { t: 'tan(45)', v: 'tan(45)' },
    { t: 'sin(2)', v: 'sin(2)' },
    { t: 'tan(60)', v: 'tan(60)' },
    { t: 'asin(0.5)', v: 'asin(0.5)' },
    { t: 'ln(20)', v: 'ln(20)' },
    { t: 'exp(2)', v: 'exp(2)' },
    { t: '1 / 0.0004', v: '1 / 0.0004' },
    { t: '2 ^ -2', v: '2 ^ -2' },
    { t: '2 + 3', v: '2 + 3' },
  ];

  for (const chip of CHIPS) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'chip';
    b.textContent = chip.t;
    b.addEventListener('click', () => {
      expr.value = chip.v;
      update();
    });
    $('chips').appendChild(b);
  }

  /* ---------------------------------------------------------------- drawing */

  /** Which scales the plan actually reads, for the highlight. */
  function scalesUsed(p) {
    if (p && p.scales && p.scales.length) return p.scales;
    switch (p.operation) {
      case 'multiply': return ['C', 'D'];
      case 'divide': return ['C', 'D'];
      case 'power': return ['K', 'D'];
      case 'root': return ['A', 'D'];
      case 'sin': case 'cos': return ['S', 'D'];
      case 'tan': return ['T', 'D'];
      case 'ln': case 'log10': case 'log': return ['L', 'D'];
      default: return [];
    }
  }

  function answerScale(p) {
    return (p && p.readScale) || null;
  }

  function activeFrame(p) {
    const needed = scalesUsed(p);
    const rows = rule669.layout(face).filter((r) => needed.includes(r.name));
    if (!rows.length) {
      return { focusY: rule669.height() / 2, factor: 1.5 };
    }
    const top = Math.min(...rows.map((r) => r.y - r.height));
    const bottom = Math.max(...rows.map((r) => r.y));
    const focusY = (top + bottom) / 2;
    const spanH = (bottom - top) + rows[0].height * 1.4;
    const factor = Math.max(1, Math.min(CLOSE_FACTOR,
      rule669.height() / Math.min(spanH, rule669.height())));
    return { focusY, factor };
  }

  /**
   * The viewport the camera works in.
   *
   * Read from the element's own box rather than assumed, because the camera
   * divides by it and a zero-width box would make every viewBox NaN. The rule
   * is laid out by CSS, so on the very first draw the box may not exist yet;
   * falling back to the rule's own proportions keeps the first frame sane and
   * the resize handler corrects it once layout has happened.
   */
  function viewportSize() {
    const w = svg.clientWidth;
    const h = svg.clientHeight;
    if (w > 0 && h > 0) return { width: w, height: h };
    const extent = render.drawnExtent(RULE.axisPx);
    return { width: extent.width, height: rule669.height() };
  }

  /**
   * Size both views from the rule rather than from the container.
   *
   * The overview always shows the whole rule, so it is sized to the drawn extent
   * at its own scale. The main view is sized the same way at a larger scale, and
   * is allowed to be wider than its container: it overflows to the right and the
   * reader scrolls, which is what keeps its proportions right instead of having
   * the rule squeezed to fit.
   *
   * Called on load, on a face change, and on a resize, because the rule's height
   * differs between the faces and the drawn extent is in rule units while the
   * element is in pixels.
   */
  function sizeViews() {
    const extent = render.drawnExtent(RULE.axisPx);
    const rule = { width: extent.width, height: rule669.height() };

    const detail = fitBox(DETAIL_PX_PER_UNIT, rule);
    svg.setAttribute('width', detail.width);
    svg.setAttribute('height', detail.height);

    // The overview takes whatever width the panel can actually give it, capped at
    // its own preferred scale. Its height comes from the rule, so this cannot
    // stretch it out of proportion -- it only makes the whole instrument fit.
    const miniSvg = $('minimap');
    const room = (miniSvg.parentElement && miniSvg.parentElement.clientWidth)
      || window.innerWidth || extent.width;
    const pxPerUnit = Math.min(OVERVIEW_PX_PER_UNIT, room / extent.width);
    const mini = fitBox(pxPerUnit, rule);
    miniSvg.setAttribute('width', mini.width);
    miniSvg.setAttribute('height', mini.height);
    // The overview is pinned to the whole drawing, so it always shows every
    // graduation, both caps and the slide, whatever face is up.
    miniSvg.setAttribute('viewBox', `${extent.left} 0 ${extent.width} ${rule.height}`);

    return { rule, extent };
  }

  function buildCamera(which, focus) {
    // The camera has to know the size the main view is ACTUALLY drawn at, not
    // the size of the container it sits in: the two differ now that the view is
    // allowed to overflow and be scrolled.
    sizeViews();
    const viewport = viewportSize();
    // The camera clamps and centres against the span it is given, and the zoom
    // is derived from that same span. They must describe the same thing, or the
    // window clamps against one width while being sized by another.
    const extent = render.drawnExtent(RULE.axisPx);
    // The camera assumes rule coordinates run from 0, but the drawing starts at
    // a negative x so the left overhang and cap are visible. Shifting the
    // origin here keeps the camera's arithmetic intact while the viewBox still
    // matches what the renderer drew.
    cam = camera({
      rule: { width: extent.width, height: rule669.height() },
      viewport,
      zoom: zoomFor(which || 'overview', viewport),
    });
    // The rule's own x is offset by the drawing's left edge.
    cam = shifted(cam, -extent.left);
    if (focus !== undefined) cam = cam.withFocus(focus);
    return cam;
  }

  function drawRule(p) {
    // An operation is only visible on the face that prints the scales it needs,
    // so the rule turns over rather than the animation pretending a scale exists
    // where it does not. An explicit choice from the Front/Back buttons wins,
    // though: those exist to let the other side of the instrument be looked at,
    // and they used to be overridden on every redraw.
    const needed = scalesUsed(p) || [];
    const next = rule669.resolveFace(needed, { chosen: faceChoice, current: face });
    if (next !== face) face = next;
    markFaceChips();

    parts = render.draw(svg, RULE, { face });
    miniParts = render.draw($('minimap'), RULE, { face, minimap: true });
    if ($('rule-legends')) {
      legendParts = render.drawLegends($('rule-legends'), RULE, { face });
    }
    if ($('loupe-svg')) {
      loupeParts = render.draw($('loupe-svg'), RULE, { face, loupe: true });
    }

    buildCamera('overview', RULE.axisPx / 2 + originShift);
    applyViewBox();

    curSlide = 0;
    curCursor = 0;
    curFocusX = RULE.axisPx / 2;
    curFocusY = rule669.height() / 2;
    curFocusOn = false;

    render.move(parts, 0, 0);
    render.move(miniParts, 0, 0, viewWindow());
    if (loupeParts) render.move(loupeParts, 0, 0);

    const hl = {
      active: needed,
      intro: [],
      answer: null,
      focus: { x: 0, y: 0, on: false },
      litMarks: [],
    };
    render.highlight(parts, hl);
    if (legendParts) render.highlightLegends(legendParts, hl);
    if (loupeParts) render.highlight(loupeParts, hl);
    render.xray(parts, { enabled: xrayMode, slideX: 0, cursorX: 0, activeScales: needed });
    if (loupeParts) render.xray(loupeParts, { enabled: xrayMode, slideX: 0, cursorX: 0, activeScales: needed });
    updateLiveReadout(0, 0);

    // Said plainly rather than turning the rule back: the reader chose a face,
    // and if the calculation needs a scale that is not printed there, the
    // honest answer is that this operation cannot be performed on this side.
    noteFaceCanShow(p, needed);
  }

  /** Tell the reader when the face they chose cannot show the operation. */
  function noteFaceCanShow(p, needed) {
    const box = $('face-note');
    if (!box) return;
    if (rule669.faceCanShow(needed, face)) {
      box.hidden = true;
      box.textContent = '';
      return;
    }
    const missing = needed.filter((n) => !rule669.facesFor(n).includes(face));
    box.hidden = false;
    box.textContent = `${face === 'back' ? 'Back' : 'Front'} face: `
      + `${p.operation || 'this operation'} needs ${missing.join(' and ')}, `
      + `which this side does not carry.`;
  }

  function markFaceChips() {
    for (const chip of document.querySelectorAll('[data-face]')) {
      const on = chip.dataset.face === face;
      chip.classList.toggle('on', on);
      chip.setAttribute('aria-pressed', String(on));
    }
  }

  function setFace(next) {
    face = next;
    faceChoice = next;
    markFaceChips();
    if (current) {
      drawRule(current);
      computeBeats(current);
      if (beatTimeline) goTo(currentMs());
    }
    syncUrl();
  }

  /* ------------------------------------------------------------- text panels */

  function fmtNum(n) {
    if (!Number.isFinite(n)) return '—';
    if (Number.isInteger(n)) return String(n);
    const abs = Math.abs(n);
    if (abs >= 1e6 || abs < 1e-4) return n.toExponential(6).replace(/e([+-])(\d)$/, 'e$10$2');
    return String(Number(n.toPrecision(10)));
  }

  function showError(err) {
    const box = $('err');
    if (!err) { box.hidden = true; box.textContent = ''; return; }
    box.hidden = false;
    const idx = typeof err.index === 'number' ? err.index : -1;
    if (idx >= 0 && idx <= expr.value.length + 1) {
      box.textContent = `${err.message}\n${expr.value}\n${' '.repeat(idx)}^`;
    } else {
      box.textContent = err.message;
    }
  }

  function showPlan(p) {
    const card = $('result-card');
    const val = $('result-val');
    const sub = $('result-sub');
    const label = $('result-label');
    const tag = $('result-tag');

    card.classList.toggle('bad', !p.supported);
    card.classList.toggle('limit', p.supported && p.limits.length > 0);

    if (p.supported) {
      label.textContent = 'Result';
      if (challengeMode && !challengeSolved) {
        val.textContent = '?';
        tag.textContent = 'solve on the rule';
        sub.textContent = 'drag the slide and cursor, then click Check reading';
      } else {
        val.textContent = fmtNum(p.result);
        if (p.reading !== null && p.error !== null && p.error > 1e-9) {
          tag.textContent = `rule reads ${fmtNum(p.reading)}`;
          sub.textContent = `${p.error.toExponential(2)}% off`;
        } else {
          tag.textContent = '';
          const movesSlide = beats.some((b) => Math.abs(b.slide) > 0.5);
          const scaleList = (scalesUsed(p) || []).join(' and ') || 'rule';
          sub.textContent = p.operation
            ? (movesSlide ? `read by sliding ${scaleList}` : `read across ${scaleList}`)
            : '';
        }
      }
    } else {
      label.textContent = 'Not on a slide rule';
      val.textContent = '—';
      tag.textContent = '';
      sub.textContent = p.result !== null && p.result !== undefined
        ? `the arithmetic gives ${fmtNum(p.result)}`
        : '';
    }

    const notes = $('notes');
    notes.innerHTML = '';
    for (const note of p.notes || []) {
      const d = document.createElement('div');
      d.className = 'note' + (p.supported ? ' warn' : '');
      d.textContent = note;
      notes.appendChild(d);
    }

    const limits = $('limits');
    limits.innerHTML = '';
    for (const limit of p.limits || []) {
      const d = document.createElement('div');
      d.className = 'note warn';
      d.textContent = `Limit: ${limit}`;
      limits.appendChild(d);
    }
  }

  function appendBadgedText(parent, text, scales, ansScale) {
    const names = (scales || []).filter((n) => n && n.length >= 1).sort((a, b) => b.length - a.length);
    if (!names.length) {
      parent.textContent = text;
      return;
    }
    const escaped = names.map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    const re = new RegExp(`\\b(${escaped.join('|')})\\b`, 'g');
    let last = 0;
    let m;
    while ((m = re.exec(text)) !== null) {
      if (m.index > last) parent.appendChild(document.createTextNode(text.slice(last, m.index)));
      const badge = document.createElement('span');
      badge.className = 'scale-badge' + (m[1] === ansScale ? ' is-answer' : '');
      badge.textContent = m[1];
      parent.appendChild(badge);
      last = re.lastIndex;
    }
    if (last < text.length) parent.appendChild(document.createTextNode(text.slice(last)));
  }

  function showLog(p) {
    const list = $('log');
    list.innerHTML = '';
    const entries = p.log && p.log.length ? p.log : (p.notes || []);
    const scales = scalesUsed(p);
    const ans = answerScale(p);
    entries.forEach((text, i) => {
      const li = document.createElement('li');
      appendBadgedText(li, text, scales, ans);
      li.dataset.index = String(i);
      list.appendChild(li);
    });
  }

  function renderScrubTicks() {
    const host = $('scrub-ticks');
    if (!host) return;
    host.innerHTML = '';
    if (!beatTimeline || beatTimeline.totalSteps === 0) return;
    for (const tick of beatTimeline.ticks) {
      const el = document.createElement('span');
      el.className = 'scrub-tick'
        + (!tick.minor ? ' is-major' : '')
        + (tick.kind === 'read' || tick.kind === 'focus' ? ' is-read' : '');
      el.style.left = `${(tick.fraction * 100).toFixed(2)}%`;
      el.dataset.step = String(tick.index);
      el.title = tick.label || '';
      el.addEventListener('click', () => {
        if (!beatTimeline) return;
        goTo(tick.motionMs);
        $('scrub').value = String(Math.round(tick.fraction * 1000));
      });
      host.appendChild(el);
    }
  }

  function computeBeats(p) {
    if (!p || !p.supported || !parts) {
      beats = [];
      beatTimeline = null;
      renderScrubTicks();
      return;
    }
    const rawBeats = render.buildBeats(p, parts.geometry, parts.rows);
    beats = render.filterBeats(rawBeats, { guided: guidedMode });
    beatTimeline = createBeatTimeline(beats, {
      pauseMs: PAUSE_MS,
      scale: reduced ? 0 : 1,
    });
    renderScrubTicks();
  }

  function totalDurationMs() {
    return beatTimeline ? beatTimeline.motionTotalMs : 0;
  }

  function totalStepsCount() {
    return beatTimeline ? beatTimeline.totalSteps : 0;
  }

  function markStep(activeMajor, shownTick) {
    const items = Array.prototype.slice.call($('log').children);
    items.forEach((li, i) => {
      li.classList.toggle('done', activeMajor >= 0 && i < activeMajor);
      li.classList.toggle('current', i === activeMajor);
    });
    const total = totalStepsCount();
    const shown = shownTick === undefined ? 0 : shownTick;
    $('stepno').textContent = total ? `${Math.min(shown, total)}/${total}` : '—';
    const ticks = $('scrub-ticks');
    if (ticks) {
      Array.prototype.forEach.call(ticks.children, (el, idx) => {
        el.classList.toggle('done', idx < shown);
        el.classList.toggle('current', idx === shown);
      });
    }
  }

  /* --------------------------------------------------------------- playback */

  function stop() {
    playing = false;
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
    $('play').textContent = 'Play';
  }

  function viewWindow() {
    const w = cam.window();
    return { x: w.x - originShift, y: w.y, w: w.w, h: w.h };
  }

  function scrollToFocus(cursorAxisX) {
    if (userScrolled) return;
    const wrap = svg.parentElement;
    if (!wrap || !svg.clientWidth || wrap.clientWidth >= svg.clientWidth) return;
    const vw = viewWindow();
    if (!(vw.w > 0)) return;
    const focusFrac = (cursorAxisX - vw.x) / vw.w;
    const cursorPx = focusFrac * svg.clientWidth;
    const maxScroll = Math.max(0, svg.clientWidth - wrap.clientWidth);
    autoScrolling = true;
    wrap.scrollLeft = Math.max(0, Math.min(maxScroll, cursorPx - wrap.clientWidth / 2));
    requestAnimationFrame(() => { autoScrolling = false; });
  }

  function updateLiveReadout(slideX, cursorX) {
    const el = $('live-readout');
    if (!el || !parts || !parts.geometry) return;
    if (challengeMode && !challengeSolved) {
      el.textContent = 'Challenge active — drag slide & cursor';
      return;
    }
    const g = parts.geometry;
    if (cursorX < -1 || cursorX > g.axisPx + 1) {
      el.textContent = '';
      return;
    }
    const active = scalesUsed(current || {}) || [];
    const faceRows = (parts.rows || []).filter((r) => active.includes(r.name));
    const list = faceRows.length ? faceRows : (parts.rows || []).filter((r) => r.name === 'C' || r.name === 'D');
    const items = [];
    for (const r of list.slice(0, 3)) {
      const v = g.read(r.scale, cursorX, slideX);
      if (Number.isFinite(v)) items.push(`${r.name} ${Number(v.toPrecision(3))}`);
    }
    el.textContent = items.join(' · ');
  }

  function updateLoupe(focusX, focusY, slideX, cursorX, hlOpts, marks) {
    const lens = $('loupe-lens');
    const loupeSvg = $('loupe-svg');
    const stage = $('rule-stage');
    if (!lens || !loupeSvg || !stage || !loupeParts) return;
    if (!loupeMode) {
      lens.hidden = true;
      return;
    }
    lens.hidden = false;
    const boxW = 140;
    const boxH = 140;
    const ruleH = rule669.height();
    const vx = Math.max(parts.extent.left, Math.min(parts.extent.left + parts.extent.width - boxW, focusX - boxW / 2));
    const vy = Math.max(0, Math.min(ruleH - boxH, focusY - boxH / 2));
    loupeSvg.setAttribute('viewBox', `${vx.toFixed(1)} ${vy.toFixed(1)} ${boxW} ${boxH}`);
    render.move(loupeParts, slideX, cursorX);
    if (hlOpts) render.highlight(loupeParts, hlOpts);
    if (marks) render.guides(loupeParts, { marks, slideX });
    render.xray(loupeParts, {
      enabled: xrayMode,
      slideX,
      cursorX,
      activeScales: scalesUsed(current || {}),
    });

    const wrap = svg.parentElement;
    if (!wrap || !cam) return;
    const vw = viewWindow();
    const relX = vw.w > 0 ? (focusX - vw.x) / vw.w : 0.5;
    const relY = vw.h > 0 ? (focusY - vw.y) / vw.h : 0.5;
    const pxX = relX * svg.clientWidth - wrap.scrollLeft;
    const pxY = relY * svg.clientHeight;
    const half = 84;
    const clampedX = Math.max(half + 6, Math.min((wrap.clientWidth || 300) - half - 6, pxX));
    const clampedY = Math.max(half + 6, Math.min((svg.clientHeight || 200) - half - 6, pxY));
    lens.style.left = `${clampedX.toFixed(1)}px`;
    lens.style.top = `${clampedY.toFixed(1)}px`;
  }

  function syncLegendsVisibility() {
    const legSvg = $('rule-legends');
    const wrap = svg.parentElement;
    if (!legSvg || !parts || !cam) return;
    const vw = viewWindow();
    const scrolled = wrap ? wrap.scrollLeft > 6 : false;
    const zoomed = vw.x > parts.extent.left + 4;
    legSvg.classList.toggle('is-visible', scrolled || zoomed);
  }

  function moveDurationMs() {
    if (!beatTimeline || !beatTimeline.beats.length) return 0;
    let lastMove = -1;
    for (let i = 0; i < beatTimeline.beats.length; i++) {
      if (beatTimeline.beats[i].kind === 'move') lastMove = i;
    }
    if (lastMove >= 0) return beatTimeline.stepTimes[lastMove + 1];
    return beatTimeline.motionTotalMs;
  }

  function applyBeatState(st, motionMs) {
    curSlide = st.slide;
    curCursor = st.cursor;
    curFocusX = st.focusX;
    curFocusY = st.focusY;
    curFocusOn = !!st.focusOn;

    render.move(parts, st.slide, st.cursor);
    const vp = viewportSize();
    const far = zoomFor('overview', vp);
    const frameInfo = activeFrame(current);
    const near = far * frameInfo.factor;
    const ms = motionMs === undefined ? currentMotionMs : motionMs;
    const moveMs = moveDurationMs();
    const moveT = ms <= 0 ? 0 : (moveMs > 0 ? Math.min(ms / moveMs, 1) : 1);
    const zoom = loupeMode
      ? far
      : far + (near - far) * easeInOutCubic(Math.min(moveT / 0.7, 1));
    const targetX = st.focusOn ? st.focusX : st.cursor;
    if (cam) {
      cam = cam.withFocus(targetX + originShift, { zoom, y: frameInfo.focusY });
      applyViewBox();
      if (!loupeMode) scrollToFocus(targetX);
      syncLegendsVisibility();
    }
    if (miniParts) render.move(miniParts, st.slide, st.cursor, cam ? viewWindow() : null);

    const hlOpts = {
      active: scalesUsed(current),
      intro: st.introScales || [],
      answer: st.answerScale || null,
      focus: { x: st.focusX, y: st.focusY, on: !!st.focusOn },
      litMarks: (st.marks || [])
        .filter((m) => m.printed)
        .map((m) => ({ row: m.rowName, x: m.x, latest: m.isLatest, final: m.isFinal })),
    };
    render.highlight(parts, hlOpts);
    if (legendParts) render.highlightLegends(legendParts, hlOpts);
    render.guides(parts, {
      marks: st.marks || [],
      slideX: st.slide,
    });
    render.xray(parts, {
      enabled: xrayMode,
      slideX: st.slide,
      cursorX: st.cursor,
      activeScales: scalesUsed(current),
    });
    updateLoupe(st.focusX, st.focusY, st.slide, st.cursor, hlOpts, st.marks || []);
    updateLiveReadout(st.slide, st.cursor);
  }

  function frame(now) {
    if (!playing || !beatTimeline) return;
    const wallElapsed = now - startedAt;
    const motionMs = beatTimeline.motionAt(wallElapsed);
    currentMotionMs = motionMs;
    const totalMs = beatTimeline.motionTotalMs;
    const st = beatTimeline.stateAt(motionMs);
    applyBeatState(st, motionMs);

    const stepIdx = beatTimeline.stepIndexAt(motionMs);
    markStep(st.activeMajor, stepIdx);
    const overallT = totalMs > 0 ? Math.min(motionMs / totalMs, 1) : 1;
    $('scrub').value = String(Math.round(overallT * 1000));

    if (wallElapsed >= beatTimeline.totalWallMs) {
      stop();
      return;
    }
    raf = requestAnimationFrame(frame);
  }

  /** Push the camera's window onto the main viewBox. */
  function applyViewBox() {
    if (!cam) return;
    const w = viewWindow();
    svg.setAttribute('viewBox',
      `${w.x.toFixed(1)} ${w.y.toFixed(1)} ${w.w.toFixed(1)} ${w.h.toFixed(1)}`);
    const legSvg = $('rule-legends');
    if (legSvg && legendParts) {
      const hPx = svg.clientHeight || Number(svg.getAttribute('height')) || 0;
      const wPx = hPx * (legendParts.gutterW / w.h);
      legSvg.setAttribute('width', wPx.toFixed(1));
      legSvg.setAttribute('height', hPx.toFixed(1));
      legSvg.setAttribute('viewBox',
        `${legendParts.gutterLeft} ${w.y.toFixed(1)} ${legendParts.gutterW} ${w.h.toFixed(1)}`);
    }
  }

  // How far the drawing's origin sits to the left of the camera's 0.
  let originShift = 0;

  function shifted(camera, shift) {
    originShift = shift;
    return camera;
  }

  function play() {
    if (!beatTimeline || !beatTimeline.totalSteps) return;
    stop();
    userScrolled = false;
    playing = true;
    $('play').textContent = 'Pause';
    // A zero duration timeline (reduced motion) still needs to settle, so jump to
    // the end state rather than starting a loop that ends immediately.
    if (beatTimeline.totalWallMs <= 0) {
      currentMotionMs = beatTimeline.motionTotalMs;
      const st = beatTimeline.stateAt(currentMotionMs);
      applyBeatState(st, currentMotionMs);
      markStep(st.activeMajor, totalStepsCount());
      $('scrub').value = '1000';
      stop();
      return;
    }
    startedAt = performance.now() - beatTimeline.wallForMotion(currentMs());
    raf = requestAnimationFrame(frame);
  }

  function goTo(ms) {
    if (!beatTimeline) return;
    stop();
    currentMotionMs = Math.max(0, Math.min(ms, beatTimeline.motionTotalMs));
    const st = beatTimeline.stateAt(currentMotionMs);
    applyBeatState(st, currentMotionMs);
    const stepIdx = beatTimeline.stepIndexAt(currentMotionMs);
    markStep(st.activeMajor, stepIdx);
  }

  function jumpToStep(idx) {
    if (!beatTimeline || !beatTimeline.totalSteps) return;
    const totalMs = beatTimeline.motionTotalMs;
    const clamped = Math.max(0, Math.min(beatTimeline.totalSteps, idx));
    const targetMs = beatTimeline.stepTimes[clamped];
    userScrolled = false;
    goTo(targetMs);
    $('scrub').value = String(totalMs > 0 ? Math.round((targetMs / totalMs) * 1000) : 1000);
  }

  function stepBy(n) {
    if (!beatTimeline || !beatTimeline.totalSteps) return;
    const cur = beatTimeline.stepIndexAt(currentMs());
    jumpToStep(cur + n);
  }

  /* ------------------------------------------------------------------ update */

  function update() {
    stop();
    userScrolled = false;
    const text = expr.value;
    $('parse-note').textContent = '';
    // A face picked to have a look round does not govern the next calculation:
    // the new operation decides which side it needs. Cleared here rather than in
    // the face buttons so that re-running the same expression keeps the reader's
    // choice, while a different expression is free to turn the rule over.
    faceChoice = null;

    let p;
    try {
      p = plan(text, RULE);
    } catch (err) {
      showError(err);
      return;
    }

    current = p;
    showError(p.error || null);
    drawRule(p);

    if (p.supported && p.stages && p.stages.length) {
      computeBeats(p);
      currentMotionMs = 0;
      render.move(parts, 0, 0);
      render.guides(parts, { marks: [], slideX: 0 });
      markStep(-1, 0);
      $('scrub').value = '0';
      if (reduced && beatTimeline) {
        currentMotionMs = beatTimeline.motionTotalMs;
        const st = beatTimeline.stateAt(currentMotionMs);
        applyBeatState(st, currentMotionMs);
        markStep(st.activeMajor, totalStepsCount());
        $('scrub').value = '1000';
      }
    } else {
      beats = [];
      beatTimeline = null;
      currentMotionMs = 0;
      renderScrubTicks();
      render.guides(parts, { marks: [], slideX: 0 });
      markStep(-1, 0);
      $('scrub').value = '0';
    }
    showPlan(p);
    showLog(p);
    syncUrl();
  }

  function syncUrl() {
    if (!window.history || !window.history.replaceState) return;
    const url = new URL(window.location.href);
    url.searchParams.set('expr', expr.value);
    if (faceChoice) url.searchParams.set('face', faceChoice);
    else url.searchParams.delete('face');
    if (!guidedMode) url.searchParams.set('guided', '0');
    else url.searchParams.delete('guided');
    if (xrayMode) url.searchParams.set('xray', '1');
    else url.searchParams.delete('xray');
    if (loupeMode) url.searchParams.set('loupe', '1');
    else url.searchParams.delete('loupe');
    window.history.replaceState(null, '', url.toString());
  }

  function setChipToggle(id, active) {
    const btn = $(id);
    if (!btn) return;
    btn.classList.toggle('on', active);
    btn.setAttribute('aria-pressed', String(active));
  }

  function setChallengeFeedback(text, status) {
    const fb = $('challenge-feedback');
    if (!fb) return;
    fb.textContent = text || '';
    fb.className = 'challenge-feedback' + (status ? ` is-${status}` : '');
  }

  function loadChallenge(idx) {
    if (!CHALLENGES.length) return;
    challengeIdx = ((idx % CHALLENGES.length) + CHALLENGES.length) % CHALLENGES.length;
    const ch = CHALLENGES[challengeIdx];
    challengeSolved = solvedChallenges.has(ch.id);
    $('challenge-title').textContent = ch.title;
    $('challenge-badge').textContent = `${challengeIdx + 1} / ${CHALLENGES.length}${challengeSolved ? ' ✓' : ''}`;
    $('challenge-prompt').textContent = ch.prompt;
    setChallengeFeedback('', '');
    expr.value = ch.expr;
    update();
    if (ch.face === 'back' && face !== 'back') setFace('front');
    updateLiveReadout(curSlide, curCursor);
  }

  function clientToRule(e) {
    const rect = svg.getBoundingClientRect();
    const vw = viewWindow();
    if (!(rect.width > 0 && rect.height > 0)) return { x: 0, y: 0 };
    return {
      x: vw.x + ((e.clientX - rect.left) / rect.width) * vw.w,
      y: vw.y + ((e.clientY - rect.top) / rect.height) * vw.h,
    };
  }

  function applyManualState(nextSlide, nextCursor) {
    curSlide = Math.max(-RULE.axisPx, Math.min(RULE.axisPx, nextSlide));
    curCursor = Math.max(0, Math.min(RULE.axisPx, nextCursor));
    curFocusX = curCursor;
    curFocusOn = false;
    render.move(parts, curSlide, curCursor);
    if (miniParts) render.move(miniParts, curSlide, curCursor, cam ? viewWindow() : null);
    render.guides(parts, { marks: [], slideX: curSlide });
    render.xray(parts, {
      enabled: xrayMode,
      slideX: curSlide,
      cursorX: curCursor,
      activeScales: scalesUsed(current),
    });
    updateLoupe(curCursor, curFocusY || rule669.height() / 2, curSlide, curCursor, null, []);
    updateLiveReadout(curSlide, curCursor);
  }

  /* ------------------------------------------------------------------ events */

  if ($('copy-link')) {
    $('copy-link').addEventListener('click', () => {
      syncUrl();
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(window.location.href).then(() => {
          $('copy-link').textContent = 'Copied!';
          setTimeout(() => { $('copy-link').textContent = 'Copy link'; }, 1400);
        }).catch(() => {});
      }
    });
  }

  if ($('toggle-guided')) {
    $('toggle-guided').addEventListener('click', () => {
      guidedMode = !guidedMode;
      setChipToggle('toggle-guided', guidedMode);
      if (current) {
        stop();
        computeBeats(current);
        goTo(0);
        $('scrub').value = '0';
      }
      syncUrl();
    });
  }

  if ($('toggle-xray')) {
    $('toggle-xray').addEventListener('click', () => {
      xrayMode = !xrayMode;
      setChipToggle('toggle-xray', xrayMode);
      if (parts) {
        render.xray(parts, {
          enabled: xrayMode,
          slideX: curSlide,
          cursorX: curCursor,
          activeScales: scalesUsed(current),
        });
      }
      if (loupeParts) {
        render.xray(loupeParts, {
          enabled: xrayMode,
          slideX: curSlide,
          cursorX: curCursor,
          activeScales: scalesUsed(current),
        });
      }
      syncUrl();
    });
  }

  if ($('toggle-loupe')) {
    $('toggle-loupe').addEventListener('click', () => {
      loupeMode = !loupeMode;
      setChipToggle('toggle-loupe', loupeMode);
      if (beatTimeline && currentMs() > 0) {
        applyBeatState(beatTimeline.stateAt(currentMs()), currentMs());
      } else {
        updateLoupe(curFocusX, curFocusY, curSlide, curCursor, null, []);
      }
      syncUrl();
    });
  }

  if ($('toggle-challenge')) {
    $('toggle-challenge').addEventListener('click', () => {
      challengeMode = !challengeMode;
      setChipToggle('toggle-challenge', challengeMode);
      $('challenge-panel').hidden = !challengeMode;
      if (challengeMode) {
        loadChallenge(challengeIdx);
      } else if (current) {
        challengeSolved = false;
        showPlan(current);
        updateLiveReadout(curSlide, curCursor);
      }
    });
  }

  if ($('challenge-check')) {
    $('challenge-check').addEventListener('click', () => {
      const ch = CHALLENGES[challengeIdx];
      const res = evaluateChallenge(ch, parts.geometry, {
        face,
        slide: curSlide,
        cursor: curCursor,
      });
      setChallengeFeedback(res.message, res.status === 'pass' ? 'pass' : (res.status === 'close' ? 'close' : 'miss'));
      if (res.passed) {
        challengeSolved = true;
        solvedChallenges.add(ch.id);
        $('challenge-badge').textContent = `${challengeIdx + 1} / ${CHALLENGES.length} ✓`;
        showPlan(current);
        updateLiveReadout(curSlide, curCursor);
      }
    });
  }

  if ($('challenge-hint')) {
    $('challenge-hint').addEventListener('click', () => {
      setChallengeFeedback(CHALLENGES[challengeIdx].hint, 'close');
    });
  }

  if ($('challenge-solve')) {
    $('challenge-solve').addEventListener('click', () => {
      challengeSolved = true;
      showPlan(current);
      $('scrub').value = '0';
      goTo(0);
      play();
    });
  }

  if ($('challenge-prev')) {
    $('challenge-prev').addEventListener('click', () => loadChallenge(challengeIdx - 1));
  }
  if ($('challenge-next')) {
    $('challenge-next').addEventListener('click', () => loadChallenge(challengeIdx + 1));
  }

  svg.addEventListener('pointerdown', (e) => {
    if (!parts) return;
    const pt = clientToRule(e);
    const hitCursor = (e.target && e.target.closest && e.target.closest('#cursor'))
      || Math.abs(pt.x - curCursor) <= 22;
    const hitSlide = (e.target && e.target.closest && e.target.closest('#slide'))
      || (pt.y >= parts.band.top && pt.y <= parts.band.bottom);
    if (!hitCursor && !hitSlide) return;

    stop();
    manualDrag = {
      kind: hitCursor ? 'cursor' : 'slide',
      startX: pt.x,
      origSlide: curSlide,
      origCursor: curCursor,
      pointerId: e.pointerId,
    };
    svg.classList.add('is-dragging');
    if (svg.setPointerCapture) svg.setPointerCapture(e.pointerId);
    e.preventDefault();
  });

  svg.addEventListener('pointermove', (e) => {
    if (!manualDrag) return;
    const pt = clientToRule(e);
    const dx = pt.x - manualDrag.startX;
    if (manualDrag.kind === 'cursor') {
      applyManualState(curSlide, manualDrag.origCursor + dx);
    } else {
      applyManualState(manualDrag.origSlide + dx, curCursor);
    }
  });

  const endManualDrag = (e) => {
    if (!manualDrag) return;
    if (svg.releasePointerCapture) {
      try { svg.releasePointerCapture(manualDrag.pointerId); } catch {}
    }
    svg.classList.remove('is-dragging');
    manualDrag = null;
  };
  svg.addEventListener('pointerup', endManualDrag);
  svg.addEventListener('pointercancel', endManualDrag);

  if (svg.parentElement) {
    const wrap = svg.parentElement;
    wrap.addEventListener('scroll', () => {
      if (!autoScrolling && playing) userScrolled = true;
      syncLegendsVisibility();
    });
    wrap.addEventListener('wheel', () => {
      if (playing) userScrolled = true;
    }, { passive: true });
    wrap.addEventListener('touchmove', () => {
      if (playing) userScrolled = true;
    }, { passive: true });
  }

  for (const btn of document.querySelectorAll('[data-expr]')) {
    btn.addEventListener('click', () => {
      expr.value = btn.dataset.expr;
      update();
      const panel = $('rule-panel');
      if (panel && panel.scrollIntoView) {
        panel.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'nearest' });
      }
      if (current && current.supported && !reduced) play();
    });
  }

  expr.addEventListener('input', update);
  $('play').addEventListener('click', () => {
    if (playing) stop();
    else {
      // Restarting from the end should replay rather than sit still.
      if (beatTimeline && Number($('scrub').value) >= 1000) {
        $('scrub').value = '0';
        goTo(0);
      }
      play();
    }
  });
  $('replay').addEventListener('click', () => {
    userScrolled = false;
    $('scrub').value = '0';
    goTo(0);
    play();
  });
  $('step-fwd').addEventListener('click', () => stepBy(1));
  $('step-back').addEventListener('click', () => stepBy(-1));
  $('scrub').addEventListener('input', () => {
    if (!beatTimeline) return;
    goTo((Number($('scrub').value) / 1000) * totalDurationMs());
  });

  document.addEventListener('keydown', (e) => {
    const t = e.target;
    if (e.key === 'Escape' && document.body.classList.contains('drawer-open')) {
      setDrawer(false);
      handle.focus();
      e.preventDefault();
      return;
    }
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (t && (t === expr || t.tagName === 'INPUT' || t.tagName === 'BUTTON'
      || t.tagName === 'SELECT' || t.tagName === 'TEXTAREA'
      || t.getAttribute('role') === 'button')) {
      return;
    }
    if (e.key === 'ArrowRight') { stepBy(1); e.preventDefault(); }
    else if (e.key === 'ArrowLeft') { stepBy(-1); e.preventDefault(); }
    else if (e.key === ' ') { $('play').click(); e.preventDefault(); }
    else if (e.key === 'Home') { jumpToStep(0); e.preventDefault(); }
    else if (e.key === 'End' && beatTimeline) { jumpToStep(beatTimeline.totalSteps); e.preventDefault(); }
    else if (/^[0-9]$/.test(e.key) && beatTimeline && beatTimeline.totalSteps) {
      const d = Number(e.key);
      const n = beatTimeline.totalSteps;
      const idx = d === 0 ? 0 : (n <= 9 ? Math.min(d, n) : Math.round((d / 9) * n));
      jumpToStep(idx);
      e.preventDefault();
    }
  });

  for (const chip of document.querySelectorAll('[data-face]')) {
    chip.addEventListener('click', () => setFace(chip.dataset.face));
  }

  /* The mobile drawer. Dragging the handle down opens the entry panel, and a
     tap works too, because a gesture-only affordance is unreachable by keyboard
     and unhelpful to anyone who does not discover the drag. */
  const handle = $('drawer-handle');
  function setDrawer(open) {
    document.body.classList.toggle('drawer-open', open);
    handle.setAttribute('aria-expanded', String(open));
  }
  let dragY = null;
  let dragMoved = false;
  handle.addEventListener('click', () => {
    if (dragMoved) { dragMoved = false; return; }
    setDrawer(!document.body.classList.contains('drawer-open'));
  });
  handle.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      setDrawer(!document.body.classList.contains('drawer-open'));
      e.preventDefault();
    }
  });

  handle.addEventListener('pointerdown', (e) => { dragY = e.clientY; dragMoved = false; });
  handle.addEventListener('pointerup', (e) => {
    if (dragY === null) return;
    if (e.clientY - dragY > 18) { setDrawer(true); dragMoved = true; }
    else if (e.clientY - dragY < -18) { setDrawer(false); dragMoved = true; }
    dragY = null;
  });

  // Both views are now a fixed number of pixels per rule unit, so a resize no
  // longer changes the camera's viewport the way it used to. Kept anyway: it
  // costs nothing and rebuilds the framing if anything about the layout can
  // still shift where the view sits.
  window.addEventListener('resize', () => {
    if (!cam) return;
    const ms = currentMs();
    const st = beatTimeline ? beatTimeline.stateAt(ms) : null;
    const targetX = st ? (st.focusOn ? st.focusX : st.cursor) : RULE.axisPx / 2;
    buildCamera('overview', targetX + originShift);
    if (st && ms > 0) {
      applyBeatState(st, ms);
    } else {
      applyViewBox();
      if (miniParts) render.move(miniParts, 0, 0, viewWindow());
    }
  });

  function currentMs() {
    return currentMotionMs;
  }

  (function initFromUrl() {
    if (typeof window === 'undefined' || !window.location.search) return;
    const params = new URLSearchParams(window.location.search);
    const qExpr = params.get('expr');
    const qFace = params.get('face');
    if (qExpr) expr.value = qExpr;
    if (params.get('guided') === '0') {
      guidedMode = false;
      setChipToggle('toggle-guided', false);
    }
    if (params.get('xray') === '1') {
      xrayMode = true;
      setChipToggle('toggle-xray', true);
    }
    if (params.get('loupe') === '1') {
      loupeMode = true;
      setChipToggle('toggle-loupe', true);
    }
    update();
    if (qFace === 'front' || qFace === 'back') setFace(qFace);
  })();

  if (!current) update();
})();