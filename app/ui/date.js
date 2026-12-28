// A date field for any screen: type it, use the arrow keys, or open it and spin three wheels. Styles are under .date in app.css.
const ROW = 40, still = matchMedia('(prefers-reduced-motion: reduce)');
const EN = /^en/.test(navigator.language) ? navigator.language : 'en-GB'; // the app speaks English; the region decides the order
const show = (date, how) => new Intl.DateTimeFormat(EN, { calendar: 'gregory', ...how }).format(date);
const MONTHS = Array.from({ length: 12 }, (_, k) => show(new Date(2000, k, 15), { month: 'long' }));
const ORDER = new Intl.DateTimeFormat(EN, { calendar: 'gregory', day: 'numeric', month: 'long', year: 'numeric' }).formatToParts(new Date(2000, 0, 1)).map(p => p.type).filter(t => /^(day|month|year)$/.test(t));
const two = n => String(n).padStart(2, '0');

/**
 * `min` and `max` are yyyy-mm-dd. With `late`, years after `max` can be picked too, and `late` says why they are refused.
 * `start` is the year the wheel opens on. Put `root` in a form: it sends `name` as yyyy-mm-dd and takes part in the form's own checks.
 */
export function dateField({ make, id, name, min, max, late = '', start, tick = () => {} }) {
  const from = Number(min.slice(0, 4)), to = late ? new Date().getFullYear() : Number(max.slice(0, 4));
  const lists = { day: Array.from({ length: 31 }, (_, k) => k + 1), month: MONTHS, year: Array.from({ length: to - from + 1 }, (_, k) => from + k) };
  const at = { day: null, month: null, year: null }, rest = { day: 0, month: 0, year: Math.max(0, Math.min(to, start ?? to) - from) };
  const input = make('input', { id, name, required: true, tabIndex: -1, autocomplete: 'off' });
  const warn = make('p', { className: 'error', id: `${id}-warn` }), week = make('span'), parts = {}, wheels = {};
  warn.setAttribute('role', 'alert');
  let typed = '';

  const days = () => at.month === null ? 31 : new Date(at.year === null ? 2000 : from + at.year, at.month + 1, 0).getDate();
  const count = kind => kind === 'day' ? days() : lists[kind].length;
  const check = () => {
    const full = ORDER.every(kind => at[kind] !== null);
    input.value = full ? `${from + at.year}-${two(at.month + 1)}-${two(at.day + 1)}` : '';
    input.setCustomValidity(!full ? 'Fill in the day, month and year.' : input.value > max ? late || 'That date is too late.' : input.value < min ? 'That date is too early.' : '');
    week.textContent = full ? show(new Date(from + at.year, at.month, at.day + 1), { weekday: 'long' }) : '';
  };
  const paint = kind => {
    const part = parts[kind], k = at[kind];
    part.textContent = k === null ? kind[0].toUpperCase() + kind.slice(1) : lists[kind][k];
    part.classList.toggle('blank', k === null);
    if (k === null) { part.removeAttribute('aria-valuenow'); part.setAttribute('aria-valuetext', 'Empty'); }
    else { part.setAttribute('aria-valuenow', kind === 'year' ? from + k : k + 1); part.setAttribute('aria-valuetext', lists[kind][k]); }
    wheels[kind].el.classList.toggle('set', k !== null);
  };
  const set = (kind, k, turn = true) => {
    if (k !== null) k = Math.max(0, Math.min(count(kind) - 1, k));
    if (k === at[kind]) { paint(kind); if (turn) wheels[kind].go(k ?? rest[kind]); return; } // paint: a half-typed year may be showing
    at[kind] = k;
    tick();
    if (kind !== 'day') { // 31 March to April, or 29 February in a year without one
      wheels.day.fit(days());
      if (at.day !== null && at.day >= days()) { at.day = days() - 1; paint('day'); wheels.day.go(at.day); }
    }
    warn.textContent = '';
    paint(kind);
    check();
    if (turn) wheels[kind].go(k ?? rest[kind]);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  };
  const next = (kind, by = 1) => parts[ORDER[ORDER.indexOf(kind) + by]]?.focus();

  // ---------- typing ----------
  const press = (e, kind) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const k = at[kind], step = { ArrowUp: 1, ArrowDown: -1, PageUp: 10, PageDown: -10 }[e.key];
    if (step) { typed = ''; set(kind, k === null ? rest[kind] : k + step); }
    else if (e.key === 'ArrowLeft') next(kind, -1);
    else if (e.key === 'ArrowRight') next(kind);
    else if (e.key === 'Backspace' || e.key === 'Delete') { typed = ''; if (parts[kind].classList.contains('blank')) next(kind, -1); else set(kind, null); }
    else if (e.key === ' ') open(!root.classList.contains('open'));
    else if (e.key === 'Enter') { if (root.classList.contains('open')) open(false); else input.form?.requestSubmit(); }
    else if (e.key === 'Escape' && root.classList.contains('open')) open(false);
    else if (kind === 'month' && /^[a-z]$/i.test(e.key)) {
      const find = words => MONTHS.findIndex(m => m.toLowerCase().startsWith(words));
      typed = (/^\d/.test(typed) ? '' : typed) + e.key.toLowerCase();
      if (find(typed) < 0) typed = e.key.toLowerCase();
      if (find(typed) >= 0) set(kind, find(typed));
    }
    else if (/^\d$/.test(e.key)) number(kind, e.key);
    else return;
    e.preventDefault();
    e.stopPropagation();
  };
  const number = (kind, digit) => {
    typed = (/^\d/.test(typed) ? typed : '') + digit;
    const n = Number(typed);
    if (kind === 'year') {
      if (typed.length < 4) { parts.year.textContent = typed; parts.year.classList.remove('blank'); return; }
      typed = '';
      if (n >= from && n <= to) set(kind, n - from); else { paint(kind); warn.textContent = `Use a year from ${from} to ${to}.`; }
      return;
    }
    const most = kind === 'day' ? 31 : 12;
    if (n > most) { typed = ''; return; }
    if (n) set(kind, n - 1);
    if (typed.length === 2 || n * 10 > most) { typed = ''; next(kind); }
  };

  // ---------- wheels ----------
  // They scroll by themselves; this bends the rows round a drum and reads the one in the middle. Keyboards and screen readers use the three parts instead.
  const wheel = kind => {
    const rows = lists[kind].map(v => make('div', {}, make('span', { textContent: v }))), el = make('div', { className: `wheel ${kind}` }, ...rows);
    let mine = false, timer, drag = null, last = -1;
    const bend = () => {
      const mid = el.scrollTop / ROW;
      for (let k = Math.max(0, Math.floor(mid) - 3); k <= Math.min(rows.length - 1, Math.ceil(mid) + 3); k++) {
        const off = k - mid, face = rows[k].firstChild;
        face.style.transform = `rotateX(${(off * -23).toFixed(1)}deg) scale(${(1 - Math.abs(off) * .06).toFixed(3)})`;
        face.style.opacity = Math.max(.15, 1 - Math.abs(off) * .28).toFixed(2);
      }
      const now = Math.round(mid);
      if (now !== last) { rows[last]?.classList.remove('on'); rows[last = now]?.classList.add('on'); }
    };
    const settle = () => { clearTimeout(timer); timer = setTimeout(() => { if (drag) return; mine = false; el.style.scrollSnapType = ''; }, 160); };
    el.addEventListener('scroll', () => { bend(); if (mine) set(kind, Math.round(el.scrollTop / ROW), false); settle(); }, { passive: true });
    el.addEventListener('wheel', () => { mine = true; settle(); }, { passive: true });
    el.addEventListener('touchstart', () => { mine = true; }, { passive: true });
    el.addEventListener('pointerdown', e => {
      if (e.pointerType === 'touch' || e.button) return;
      drag = { y: e.clientY, top: el.scrollTop, moved: false, speed: 0, was: e.clientY, when: e.timeStamp };
      el.setPointerCapture(e.pointerId);
    });
    el.addEventListener('pointermove', e => {
      if (!drag) return;
      if (!drag.moved && Math.abs(e.clientY - drag.y) < 4) return;
      drag.moved = mine = true;
      el.style.scrollSnapType = 'none';
      if (e.timeStamp > drag.when) drag.speed = (drag.was - e.clientY) / (e.timeStamp - drag.when);
      drag.was = e.clientY; drag.when = e.timeStamp;
      el.scrollTop = drag.top + drag.y - e.clientY;
    });
    const up = e => {
      if (!drag) return;
      const { moved, speed, when } = drag;
      drag = null;
      mine = false;
      if (moved) return set(kind, Math.round((el.scrollTop + (e.timeStamp - when < 60 ? speed * 140 : 0)) / ROW)); // a flick runs on a little
      const k = Math.floor((e.clientY - el.getBoundingClientRect().top - el.clientHeight / 2 + ROW / 2 + el.scrollTop) / ROW);
      if (rows[k] && !rows[k].hidden) set(kind, k);
    };
    el.addEventListener('pointerup', up); // a press that never moves does not always lose its capture in WebKit
    el.addEventListener('lostpointercapture', up);
    return { el, bend, fit: n => rows.forEach((row, k) => { row.hidden = k >= n; }),
      go: (k, jump = still.matches) => { mine = false; if (root.classList.contains('open')) el.scrollTo({ top: k * ROW, behavior: jump ? 'instant' : 'smooth' }); } };
  };

  const root = make('div', { className: 'date' });
  for (const kind of ORDER) {
    wheels[kind] = wheel(kind);
    const part = parts[kind] = make('span', { className: `part ${kind}`, tabIndex: 0, onkeydown: e => press(e, kind), onfocus: () => { typed = ''; for (const k of ORDER) wheels[k].el.classList.toggle('here', k === kind); }, onblur: () => { if (typed) { typed = ''; paint(kind); } } });
    part.setAttribute('role', 'spinbutton');
    part.setAttribute('aria-label', kind[0].toUpperCase() + kind.slice(1));
    part.setAttribute('aria-valuemin', kind === 'year' ? from : 1);
    part.setAttribute('aria-valuemax', kind === 'year' ? to : lists[kind].length);
    part.setAttribute('aria-describedby', `${id}-hint ${id}-warn`);
  }
  const line = make('div', { className: 'line' }, input, ...ORDER.map(kind => parts[kind]));
  line.insertAdjacentHTML('beforeend', '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="5.5" width="16" height="14.5" rx="2.5"/><path d="M4 10h16M8.5 3.5v4M15.5 3.5v4"/></svg>');
  const drums = make('div', { className: 'drums' }, ...ORDER.map(kind => wheels[kind].el));
  const box = make('div', { className: 'spin' }, drums, make('div', { className: 'foot' }, week, make('button', { type: 'button', tabIndex: -1, textContent: 'Done', onclick: () => open(false) })));
  box.setAttribute('aria-hidden', 'true');
  root.append(line, box, warn);

  const outside = e => { if (!root.contains(e.target)) open(false); };
  const open = on => {
    if (on === root.classList.contains('open')) return;
    const place = line.getBoundingClientRect(), need = 276;
    if (on) root.classList.toggle('up', innerHeight - place.bottom < need && place.top > innerHeight - place.bottom);
    root.classList.toggle('open', on);
    document[on ? 'addEventListener' : 'removeEventListener']('pointerdown', outside, true);
    if (on) for (const kind of ORDER) { wheels[kind].go(at[kind] ?? rest[kind], true); wheels[kind].bend(); }
  };
  line.addEventListener('mousedown', e => { if (!e.target.closest('.part')) { e.preventDefault(); blank(); } });
  line.addEventListener('click', () => open(true));
  box.addEventListener('mousedown', e => e.preventDefault()); // the part that is being filled in keeps the keyboard
  root.addEventListener('focusout', e => { if (e.relatedTarget && !root.contains(e.relatedTarget)) open(false); });
  const blank = () => (ORDER.map(k => parts[k]).find(p => p.classList.contains('blank')) || parts[ORDER[0]]).focus({ preventScroll: true });
  input.addEventListener('focus', blank); // its label was pressed
  input.addEventListener('invalid', e => { e.preventDefault(); warn.textContent = input.validationMessage; if (input.form?.querySelector('input:invalid') === input) blank(); });
  ORDER.forEach(paint);
  check();
  return root;
}
