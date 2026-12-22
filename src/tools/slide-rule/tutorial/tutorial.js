'use strict';

(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(
      require('../geometry.js'),
      require('../rule669.js'),
      require('../render.js')
    );
  } else {
    const tutorial = factory(
      root.SlideRuleGeometry,
      root.SlideRule669,
      root.SlideRuleRender
    );
    document.querySelectorAll('[data-diagram]').forEach(tutorial.connect);
  }
})(
  globalThis,
  function ({ geometry }, { FACES, SLIDE_SCALES }, { graduations }) {
    const axis = 320;
    const rowHeight = 38;
    const rule = geometry({ axisPx: axis });
    const d = (value) => rule.posOf('D', value);
    const left = d(4);
    const right = left - axis;
    const cd = ['C', 'D'];
    const back = 'back';
    const diagrams = {
      multiply: {
        rows: cd,
        steps: [
          { slide: d(2), cursor: d(2) },
          { slide: d(2), cursor: d(6), focus: ['C'] },
          { slide: d(2), cursor: d(6), focus: ['D'] },
        ],
      },
      spacing: {
        rows: ['D'],
        steps: [2, 4, 8].map((end) => ({
          span: [d(end / 2), d(end)],
          cursor: d(end),
        })),
      },
      overflow: {
        rows: cd,
        steps: [
          { slide: left, cursor: left + d(3) },
          { slide: right, cursor: left },
          { slide: right, cursor: d(1.2), focus: ['D'] },
        ],
      },
      divide: {
        rows: cd,
        steps: [
          { cursor: d(8) },
          { slide: left, cursor: d(8) },
          { slide: left, cursor: left, focus: ['D'] },
        ],
      },
      square: {
        rows: ['A', 'D'],
        face: back,
        steps: [
          { cursor: left, focus: ['A'] },
          { cursor: left, focus: ['D'] },
        ],
      },
      sine: {
        rows: ['S', 'D'],
        face: back,
        start: { slide: -d(1.3) },
        steps: [
          { slide: 0 },
          { slide: 0, cursor: d(5), focus: ['S'] },
          { slide: 0, cursor: d(5), focus: ['D'] },
        ],
      },
      tour: {
        steps: [
          { focus: ['DF', 'CF', 'CIF', 'CI', 'C', 'D'] },
          { face: back, focus: ['A', 'B', 'K', 'DI', 'S', 'T', 'SRT'] },
          { face: back, focus: ['L', 'LL01', 'LL1'] },
        ],
      },
    };

    // The full simulator keeps the instrument's graduations. These labels leave
    // room for the particular values a reader needs to find in a small diagram.
    const decade = [1, 1.2, 2, 3, 4, 5, 6, 7, 8, 10];
    const lessonMarks = {
      C: decade,
      D: decade,
      A: [1, 2, 4, 8, 10, 16, 25, 40, 60, 100],
      S: [6, 10, 15, 20, 30, 45, 60, 90],
    };
    const format = (value) => Number(value.toPrecision(4));
    const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
    const x = (position) => Number(position.toFixed(2));

    function createDiagram(name) {
      const definition = diagrams[name];
      const tour = name === 'tour';
      const count = definition.steps.length;
      let step = 0;
      let manual = false;
      let setup;
      let rows;
      let viewBox;

      function select(next) {
        step = clamp(next, 0, count);
        manual = false;
        const initial = {
          face: definition.face || 'front',
          slide: 0,
          cursor: 0,
          ...definition.start,
        };
        setup = { ...initial, ...definition.steps[step - 1] };
        rows = FACES[setup.face].filter(
          (row) => tour || definition.rows.includes(row.name)
        );
        const overhang = Math.max(0, setup.cursor - axis);
        viewBox = [
          -54,
          0,
          400 + overhang,
          rows.length * (tour ? 23 : rowHeight) + (setup.span ? 34 : 22),
        ];
      }

      function readings() {
        return Object.fromEntries(
          rows.map(({ name }) => {
            const offset = SLIDE_SCALES[setup.face].includes(name)
              ? setup.slide
              : 0;
            const local = setup.cursor - offset;
            const onScale = local >= -1e-7 && local <= axis + 1e-7;
            const reading = onScale
              ? rule.read(name, clamp(local, 0, axis))
              : NaN;
            return [name, Number.isFinite(reading) ? format(reading) : null];
          })
        );
      }

      function adjust(part, value) {
        setup[part] =
          part === 'slide'
            ? clamp(value, -axis, axis)
            : clamp(value, 0, Math.max(axis, viewBox[2] - 400 + axis));
        setup.span = undefined;
        setup.focus = undefined;
        manual = true;
      }

      function drawing() {
        const height = viewBox[3];
        const pitch = tour ? 23 : rowHeight;
        const marks = rows
          .map((row, index) => {
            const sliding = SLIDE_SCALES[setup.face].includes(row.name);
            const active = setup.focus?.includes(row.name);
            const top = 8 + index * pitch;
            const baseline = pitch - 6;
            const offset = sliding ? x(setup.slide) : 0;
            const label = `<text class="tutorial-scale-name" x="-13" y="${tour ? 15 : 21}" text-anchor="end">${row.label}</text>`;
            const ticks = graduations(rule, row).filter(
              (tick) => tick.grade <= (tour ? 0 : 1)
            );
            const path = ticks
              .map((tick) => `M${x(tick.x)},${baseline}v-${tick.grade ? 4 : 8}`)
              .join(' ');
            const values = tour
              ? ''
              : lessonMarks[row.name]
                  .map((value) => {
                    const label =
                      value === 10 && cd.includes(row.name) ? 1 : value;
                    const position = x(rule.posOf(row.name, value));
                    return `<path d="M${position},${baseline}v-9"/><text x="${position}" y="16" text-anchor="middle">${label}</text>`;
                  })
                  .join('');
            return `<g class="tutorial-row${active ? ' is-highlighted' : ''}" transform="translate(0 ${top})">
          <g transform="translate(${offset} 0)"${sliding && !tour ? ' data-drag="slide"' : ''}>
            <rect x="-9" y="0" width="338" height="${pitch - 2}" rx="3" class="${sliding ? 'tutorial-slide' : 'tutorial-stock'}"/>
            <path d="M0,${baseline}h${axis} ${path}"/>${values}
          </g>
          ${label}
        </g>`;
          })
          .join('');
        const spans = setup.span
          ? definition.steps
              .slice(0, step)
              .map(({ span }, index) => {
                const active = index === step - 1 ? ' is-highlighted' : '';
                return `<path class="tutorial-span${active}" d="M${x(span[0] + 1)},${height - 12}H${x(span[1] - 1)}"/>`;
              })
              .join('')
          : '';
        const cursor = tour
          ? ''
          : `<g class="tutorial-hairline" data-drag="cursor" transform="translate(${x(setup.cursor)} 0)">
        <rect x="-9" y="3" width="18" height="${pitch * rows.length + 8}" rx="3"/>
        <path d="M0,3V${pitch * rows.length + 11}"/>
      </g>`;
        return { viewBox: viewBox.join(' '), content: marks + spans + cursor };
      }

      select(0);
      return {
        count,
        readings,
        drawing,
        adjust,
        get step() {
          return step;
        },
        get hasSlide() {
          return (
            !tour &&
            rows.some((row) => SLIDE_SCALES[setup.face].includes(row.name))
          );
        },
        get maxCursor() {
          return viewBox[2] - 400 + axis;
        },
        get setup() {
          return { ...setup };
        },
        get manual() {
          return manual;
        },
        move: (delta) => select(step + delta),
        reset: () => select(0),
      };
    }

    function connect(figure) {
      const diagram = createDiagram(figure.dataset.diagram);
      const svg = figure.querySelector('svg');
      const controls = figure.querySelector('.tutorial-controls');
      const previous = controls.querySelector('[data-action="previous"]');
      const next = controls.querySelector('[data-action="next"]');
      const action = controls.querySelector('.tutorial-action');
      const reading = controls.querySelector('output');
      const steps = [
        ...figure.previousElementSibling.querySelectorAll('ol > li'),
      ];
      const ranges = [...controls.querySelectorAll('input[type="range"]')];
      let drag;

      function update() {
        const { viewBox, content } = diagram.drawing();
        svg.setAttribute('viewBox', viewBox);
        svg.innerHTML = content;
        figure.dataset.face = diagram.setup.face;
        previous.setAttribute('aria-disabled', String(diagram.step === 0));
        next.setAttribute(
          'aria-disabled',
          String(diagram.step === diagram.count)
        );

        const current = diagram.manual ? undefined : steps[diagram.step - 1];
        for (const item of steps) {
          if (item === current) item.setAttribute('aria-current', 'step');
          else item.removeAttribute('aria-current');
        }
        action.textContent = current?.textContent || '';
        action.hidden = !current;
        if (figure.dataset.diagram === 'tour') {
          reading.textContent =
            diagram.setup.face === 'front' ? 'Front face' : 'Back face';
        } else {
          const values = Object.entries(diagram.readings());
          reading.textContent =
            'Hairline crosses ' +
            values
              .map(([name, value]) => {
                if (value === null) return `${name} off scale`;
                return `${name} ${value}${name === 'S' ? '°' : ''}`;
              })
              .join(' · ');
        }

        for (const range of ranges) {
          if (range.name === 'cursor') range.max = diagram.maxCursor;
          range.value = diagram.setup[range.name];
          const value =
            range.name === 'slide'
              ? `${Math.round((diagram.setup.slide / axis) * 100)}% of the graduated length from home`
              : reading.textContent;
          range.setAttribute('aria-valuetext', value);
        }
      }

      controls.addEventListener('click', (event) => {
        const button = event.target.closest('button[data-action]');
        if (!button || button.getAttribute('aria-disabled') === 'true') return;
        if (button.dataset.action === 'reset') diagram.reset();
        else diagram.move(button === next ? 1 : -1);
        update();
      });
      for (const range of ranges) {
        range.addEventListener('input', () => {
          diagram.adjust(range.name, range.valueAsNumber);
          update();
        });
      }

      const at = (event) =>
        new DOMPoint(event.clientX, event.clientY).matrixTransform(
          svg.getScreenCTM().inverse()
        ).x;
      svg.addEventListener('pointerdown', (event) => {
        const part = event.target.closest('[data-drag]')?.dataset.drag;
        if (!part || drag || event.button !== 0) return;
        svg.setPointerCapture(event.pointerId);
        drag = {
          part,
          id: event.pointerId,
          origin: at(event),
          start: diagram.setup[part],
        };
      });
      svg.addEventListener('pointermove', (event) => {
        if (event.pointerId !== drag?.id) return;
        diagram.adjust(drag.part, drag.start + at(event) - drag.origin);
        update();
      });
      svg.addEventListener('lostpointercapture', () => {
        drag = undefined;
      });

      update();
      controls.hidden = false;
    }

    return { createDiagram, connect, names: Object.keys(diagrams) };
  }
);
