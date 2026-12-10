/**
 * Animation timing for the slide rule.
 *
 * The tween engine is deliberately free of the DOM so it can be tested as plain
 * arithmetic: `positionAt` and `valueAt` are pure functions of a step list and
 * a progress value. The renderer owns a rAF loop and feeds this module a
 * timestamp; nothing here knows a browser exists. That split is what lets the
 * motion be reasoned about without watching it.
 *
 * Positions are in the stock's coordinate system, matching the geometry module,
 * so a step's `to` is the same number the renderer draws at and the same number
 * the planner computed.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.SlideRuleTween = factory();
})(typeof self !== 'undefined' ? self : globalThis, function () {
  'use strict';

  /**
   * Cubic ease in and out. A linear slide looks mechanical and a back-eased one
   * overshoots, which on a slide rule would read as the rule moving past its
   * mark rather than settling on it.
   */
  function easeInOut(t) {
    if (t <= 0) return 0;
    if (t >= 1) return 1;
    if (t < 0.5) return 4 * t * t * t;
    const f = -2 * t + 2;
    return 1 - (f * f * f) / 2;
  }

  /**
   * Where the slide and cursor sit after `progress` of the given steps.
   *
   * A step only affects the target it names, and a target holds its last
   * position until a later step moves it. That mirrors how a person uses the
   * instrument: setting the slide does not disturb the cursor.
   *
   * @param {Array<{target:string,to:number}>} steps
   * @param {number} progress how many steps have been reached, fractional ok
   * @returns {{slide:number, cursor:number}}
   */
  function positionAt(steps, progress) {
    let slide = 0;
    let cursor = 0;

    const settled = (position) => {
      if (position.target === 'slide') slide = position.to;
      else if (position.target === 'cursor') cursor = position.to;
    };

    // Progress counts steps REACHED, so at an exact whole number n the first n
    // steps have settled and nothing is in flight. Replaying only the settled
    // steps, in order, is the whole rule; the only subtlety is not counting a
    // step as settled until it has actually completed.
    const whole = Math.floor(progress);
    const done = Math.min(whole, steps.length);
    for (let i = 0; i < done; i++) settled(steps[i]);

    // A fractional part means the next step is mid-move, so ease from where it
    // stands toward where it lands.
    const fraction = progress - whole;
    if (fraction > 0 && done < steps.length) {
      const step = steps[done];
      const eased = easeInOut(fraction);
      if (step.target === 'slide') slide += (step.to - slide) * eased;
      else if (step.target === 'cursor') cursor += (step.to - cursor) * eased;
    }

    return { slide, cursor };
  }

  /**
   * A tween over a step list.
   *
   * @param {{steps:Array, duration?:number, easing?:function}} options
   *   `duration` is milliseconds per step. Zero means the whole animation is
   *   instant, which is what reduced motion asks for.
   */
  function createTween(options) {
    // A step that does not move its target would still consume a full step's
    // worth of time, so the animation would pause mid-flight with nothing
    // happening. Those are dropped here rather than timed through. The
    // comparison is against the last KEPT step: a run of no-ops all collapse to
    // the first one, and comparing against the original predecessor would keep
    // every step after a no-op.
    const steps = [];
    for (const step of (options.steps || [])) {
      const last = steps[steps.length - 1];
      if (last && last.target === step.target && last.to === step.to) continue;
      steps.push(step);
    }
    const duration = options.duration === undefined ? 900 : options.duration;
    const easing = options.easing || easeInOut;

    /**
     * Elapsed milliseconds to progress, measured in steps reached so the
     * animation ends at `steps.length`. One step lasts `duration`.
     */
    function progressAt(elapsed) {
      if (steps.length === 0) return 0;
      if (duration <= 0) return steps.length;
      return Math.max(0, Math.min(elapsed, steps.length * duration)) / duration;
    }

    /** Slide and cursor positions at `elapsed` milliseconds. */
    function stateAt(elapsed) {
      if (steps.length === 0) return { slide: 0, cursor: 0 };
      if (duration <= 0) {
        // Every step has effectively zero length, so report the end position
        // for any elapsed time rather than dividing by a zero total.
        return positionAt(steps, steps.length);
      }
      return positionAt(steps, progressAt(elapsed));
    }

    /**
     * How far the slide has travelled in the first step, used by tests and by
     * the renderer's scrub bar to show single-axis progress.
     */
    function valueAt(elapsed) {
      return stateAt(elapsed).slide;
    }

    return {
      steps,
      duration,
      easing,
      progressAt,
      stateAt,
      valueAt,
      get totalMs() { return steps.length * duration; },
    };
  }

  /**
   * Playback timeline combining physical moves and reading callouts with a
   * brief pause on every interior step tick.
   */
  function createTimeline(options) {
    const o = options || {};
    const physSteps = o.physSteps || 0;
    const readSteps = o.readSteps || 0;
    const stepMs = o.stepMs === undefined ? 1350 : o.stepMs;
    const readMs = o.readMs === undefined ? 825 : o.readMs;
    const pauseMs = o.pauseMs === undefined ? 500 : o.pauseMs;
    const totalSteps = physSteps + readSteps;

    const stepTimes = [0];
    for (let k = 1; k <= physSteps; k++) stepTimes.push(k * stepMs);
    const physTotalMs = physSteps * stepMs;
    for (let r = 1; r <= readSteps; r++) stepTimes.push(physTotalMs + r * readMs);
    const motionTotalMs = stepTimes[totalSteps] || 0;

    const ticks = stepTimes.map((motionMs, index) => ({
      index,
      motionMs,
      fraction: motionTotalMs > 0
        ? motionMs / motionTotalMs
        : (totalSteps > 0 ? index / totalSteps : 0),
      kind: index > physSteps ? 'read' : 'move',
    }));

    const segments = [];
    let wallCursor = 0;
    for (let k = 0; k < totalSteps; k++) {
      const segMs = k < physSteps ? stepMs : readMs;
      const holdMs = k + 1 < totalSteps ? pauseMs : 0;
      segments.push({
        index: k,
        motionStart: stepTimes[k],
        motionEnd: stepTimes[k + 1],
        wallStart: wallCursor,
        wallMoveEnd: wallCursor + segMs,
        wallEnd: wallCursor + segMs + holdMs,
      });
      wallCursor += segMs + holdMs;
    }
    const totalWallMs = wallCursor;

    function motionAt(wallMs) {
      if (totalSteps === 0 || totalWallMs <= 0) return motionTotalMs;
      const w = Math.max(0, Math.min(wallMs, totalWallMs));
      for (const seg of segments) {
        if (w < seg.wallMoveEnd) {
          return seg.motionStart + (w - seg.wallStart);
        }
        if (w <= seg.wallEnd) {
          return seg.motionEnd;
        }
      }
      return motionTotalMs;
    }

    function isPausedAt(wallMs) {
      if (totalSteps === 0 || totalWallMs <= 0) return false;
      const w = Math.max(0, Math.min(wallMs, totalWallMs));
      for (const seg of segments) {
        if (w >= seg.wallMoveEnd && w < seg.wallEnd) return true;
      }
      return false;
    }

    function wallForMotion(motionMs) {
      if (totalSteps === 0 || totalWallMs <= 0) return 0;
      const m = Math.max(0, Math.min(motionMs, motionTotalMs));
      for (const seg of segments) {
        if (m <= seg.motionEnd + 1e-9) {
          return seg.wallStart + (m - seg.motionStart);
        }
      }
      return totalWallMs;
    }

    function revealedAt(motionMs) {
      if (readSteps <= 0) return 0;
      if (readMs <= 0) return motionMs >= physTotalMs ? readSteps : 0;
      const EPS = 5;
      if (motionMs < physTotalMs + readMs - EPS) return 0;
      return Math.min(readSteps, Math.floor((motionMs - physTotalMs + EPS) / readMs));
    }

    function stepIndexAt(motionMs) {
      const EPS = 5;
      const phys = stepMs > 0
        ? Math.min(physSteps, Math.floor((Math.min(motionMs, physTotalMs) + EPS) / stepMs))
        : (motionMs >= physTotalMs ? physSteps : 0);
      return phys + revealedAt(motionMs);
    }

    return {
      physSteps,
      readSteps,
      totalSteps,
      stepMs,
      readMs,
      pauseMs,
      stepTimes,
      physTotalMs,
      motionTotalMs,
      totalWallMs,
      ticks,
      motionAt,
      isPausedAt,
      wallForMotion,
      revealedAt,
      stepIndexAt,
    };
  }

  /**
   * Playback timeline over a sequence of fine-grained animation beats, pausing
   * briefly on every interior beat tick and interpolating slide, cursor, focus
   * circle, zoom, and scale/number highlights.
   */
  function createBeatTimeline(beats, opts) {
    const list = Array.isArray(beats) ? beats : [];
    const o = opts || {};
    const scale = o.scale === undefined ? 1 : o.scale;
    const rawPause = o.pauseMs === undefined ? 500 : o.pauseMs;
    const pauseMs = scale <= 0 ? 0 : rawPause;

    const stepTimes = [0];
    for (let k = 0; k < list.length; k++) {
      const dur = scale <= 0 ? 0 : (list[k].durationMs === undefined ? 900 : list[k].durationMs) * scale;
      stepTimes.push(stepTimes[k] + dur);
    }
    const motionTotalMs = stepTimes[list.length] || 0;

    const ticks = stepTimes.map((motionMs, index) => {
      const beat = index > 0 ? list[index - 1] : null;
      return {
        index,
        motionMs,
        fraction: motionTotalMs > 0
          ? motionMs / motionTotalMs
          : (list.length > 0 ? index / list.length : 0),
        kind: beat ? beat.kind : 'start',
        minor: beat ? !!beat.minor : false,
        major: beat ? beat.major : -1,
        label: beat ? (beat.label || '') : 'Start',
      };
    });

    const segments = [];
    let wallCursor = 0;
    for (let k = 0; k < list.length; k++) {
      const segMs = stepTimes[k + 1] - stepTimes[k];
      const holdMs = k + 1 < list.length ? pauseMs : 0;
      segments.push({
        index: k,
        motionStart: stepTimes[k],
        motionEnd: stepTimes[k + 1],
        wallStart: wallCursor,
        wallMoveEnd: wallCursor + segMs,
        wallEnd: wallCursor + segMs + holdMs,
      });
      wallCursor += segMs + holdMs;
    }
    const totalWallMs = wallCursor;

    function motionAt(wallMs) {
      if (list.length === 0 || totalWallMs <= 0) return motionTotalMs;
      const w = Math.max(0, Math.min(wallMs, totalWallMs));
      for (const seg of segments) {
        if (w < seg.wallMoveEnd) return seg.motionStart + (w - seg.wallStart);
        if (w <= seg.wallEnd) return seg.motionEnd;
      }
      return motionTotalMs;
    }

    function isPausedAt(wallMs) {
      if (list.length === 0 || totalWallMs <= 0) return false;
      const w = Math.max(0, Math.min(wallMs, totalWallMs));
      for (const seg of segments) {
        if (w >= seg.wallMoveEnd && w < seg.wallEnd) return true;
      }
      return false;
    }

    function wallForMotion(motionMs) {
      if (list.length === 0 || totalWallMs <= 0) return 0;
      const m = Math.max(0, Math.min(motionMs, motionTotalMs));
      for (const seg of segments) {
        if (m <= seg.motionEnd + 1e-9) {
          return seg.wallStart + (m - seg.motionStart);
        }
      }
      return totalWallMs;
    }

    function stepIndexAt(motionMs) {
      if (list.length === 0) return 0;
      if (motionTotalMs <= 0) return list.length;
      const EPS = 5;
      let reached = 0;
      for (let k = 1; k <= list.length; k++) {
        if (motionMs + EPS >= stepTimes[k]) reached = k;
        else break;
      }
      return reached;
    }

    const restState = () => ({
      slide: 0,
      cursor: 0,
      focusX: 0,
      focusY: list.length ? (list[0].focusY || 0) : 0,
      focusOn: false,
      zoomBlend: 0,
      activeMajor: -1,
      introScales: [],
      answerScale: null,
      marks: [],
    });

    const settledFromBeat = (b) => ({
      slide: b.slide,
      cursor: b.cursor,
      focusX: b.focusX,
      focusY: b.focusY,
      focusOn: !!b.focusOn,
      zoomBlend: b.zoomMode === 'overview' ? 0 : 1,
      activeMajor: b.major,
      introScales: b.introScales || [],
      answerScale: b.answerScale || null,
      marks: b.marks || [],
    });

    function stateAt(motionMs) {
      if (list.length === 0) return restState();
      if (motionTotalMs <= 0 || motionMs >= motionTotalMs - 1e-6) {
        return settledFromBeat(list[list.length - 1]);
      }
      if (motionMs <= 1e-6) return restState();

      let k = 0;
      while (k < list.length - 1 && motionMs >= stepTimes[k + 1] - 1e-6) {
        k++;
      }
      const segStart = stepTimes[k];
      const segEnd = stepTimes[k + 1];
      const segDur = segEnd - segStart;
      const t = segDur > 0 ? Math.max(0, Math.min(1, (motionMs - segStart) / segDur)) : 1;

      if (t <= 1e-6) {
        return k === 0 ? restState() : settledFromBeat(list[k - 1]);
      }
      if (t >= 1 - 1e-6) {
        return settledFromBeat(list[k]);
      }

      const prev = k === 0 ? restState() : settledFromBeat(list[k - 1]);
      const curr = list[k];
      const eased = easeInOut(t);
      const currZoom = curr.zoomMode === 'overview' ? 0 : 1;
      const startFocusX = !prev.focusOn && curr.focusOn ? curr.focusX : prev.focusX;
      const startFocusY = !prev.focusOn && curr.focusOn ? curr.focusY : prev.focusY;

      let marks;
      if (curr.kind === 'mark' || curr.kind === 'read') {
        marks = t >= 0.15 ? (curr.marks || []) : (curr.major === prev.activeMajor ? prev.marks : []);
      } else if (curr.kind === 'move') {
        marks = t >= 0.85 ? (curr.marks || []) : (curr.major === prev.activeMajor ? prev.marks : []);
      } else {
        marks = curr.marks || [];
      }

      return {
        slide: prev.slide + (curr.slide - prev.slide) * eased,
        cursor: prev.cursor + (curr.cursor - prev.cursor) * eased,
        focusX: startFocusX + (curr.focusX - startFocusX) * eased,
        focusY: startFocusY + (curr.focusY - startFocusY) * eased,
        focusOn: !!curr.focusOn || (prev.focusOn && t < 0.5),
        zoomBlend: prev.zoomBlend + (currZoom - prev.zoomBlend) * eased,
        activeMajor: curr.major,
        introScales: curr.introScales || [],
        answerScale: curr.answerScale || null,
        marks,
      };
    }

    return {
      beats: list,
      totalSteps: list.length,
      pauseMs,
      scale,
      stepTimes,
      motionTotalMs,
      totalWallMs,
      ticks,
      motionAt,
      isPausedAt,
      wallForMotion,
      stepIndexAt,
      stateAt,
    };
  }

  return { easeInOut, positionAt, createTween, createTimeline, createBeatTimeline };
});