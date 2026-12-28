import { atlas, combine, finished, hint, locked, rules, stars, start } from './game.js';
import { artTile, fragment, loadArt } from './art.js';
import { unlockAudio, sound, setAudio } from './audio.js';
import { $, modal, content, action, close, el, icon, panel, read, save, message } from './ui.js';
import { setupStudio } from './create.js';

const field = $('#field'),
  album = $('#album'),
  tip = $('#tip');
const opts = read('settings', {
  music: false,
  sfx: true,
  calm: matchMedia('(prefers-reduced-motion: reduce)').matches,
});
function settings() {
  setAudio(opts);
  document.body.classList.toggle('calm', opts.calm);
  save('settings', opts);
}
settings();
// A pointer-up can remove the bubble and reveal a dialog before the browser
// synthesizes its click. Consume that click, including in reduced motion mode.
let bubbleGesture = false;
document.addEventListener(
  'pointerdown',
  (e) => {
    bubbleGesture = !!e.target.closest('.orb');
    unlockAudio();
  },
  { passive: true, capture: true }
);
document.addEventListener(
  'click',
  (e) => {
    if (bubbleGesture && e.detail > 0) {
      e.preventDefault();
      e.stopImmediatePropagation();
    }
    bubbleGesture = false;
  },
  true
);
document.addEventListener('keydown', unlockAudio);
for (let i = 0; i < 24; i++) {
  const dot = el('i');
  const size = 5 + Math.random() ** 3 * 23;
  Object.assign(dot.style, {
    width: size + 'px',
    height: size + 'px',
    left: Math.random() * 100 + '%',
    animationDuration: 16 + Math.random() * 12 + 's',
    animationDelay: -Math.random() * 28 + 's',
  });
  $('.sea').append(dot);
}
let level,
  art,
  state,
  prev,
  selected,
  drag,
  timer,
  run = 0,
  busy = true;
const buttons = new Map();
const info = () =>
  finished(state)
    ? stars(state)
      ? 'See your collection'
      : 'Try again'
    : 'Tap or drag matching pieces together';
function text(msg, ms = 2600) {
  clearTimeout(timer);
  tip.classList.toggle('note', !!msg);
  tip.textContent = msg || info();
  if (msg && ms) timer = setTimeout(() => text(), ms);
}
function persist() {
  const best = stars(state);
  if (best > read('stars-' + level.id, 0)) save('stars-' + level.id, best);
  save('last', level.id);
  save('play-' + level.id, { state, prev });
}
async function play(next, restart = false) {
  const token = ++run;
  busy = true;
  cancelDrag();
  let image;
  try {
    image = await loadArt(next.src);
  } catch {
    if (token !== run) return;
    busy = false;
    message(
      'Missing pictures',
      'Could not load these pictures. Check your connection and try again.',
      studio.levels
    );
    return;
  }
  if (token !== run) return;
  close();
  level = next;
  art = image;
  const stored = restart ? null : read('play-' + level.id);
  const resume = stored?.state?.difficulty === level.difficulty && !finished(stored.state);
  state = resume ? stored.state : start(level.difficulty, level.number === 1 && !restart && !stored);
  prev = resume ? stored.prev : null;
  $('#number').textContent = level.number ? 'Level ' + level.number : 'My level';
  $('h1').textContent = level.name;
  $('h1').title = level.name;
  fitTitle();
  buttons.clear();
  field.replaceChildren();
  album.replaceChildren();
  for (let i = 0; i < 6; i++) {
    const slot = el('button');
    slot.onclick = () => {
      if (!busy && !drag) gallery(i);
    };
    album.append(slot);
  }
  busy = false;
  draw();
  if (level.difficulty !== 'easy' && !resume)
    text('Join up to ' + Math.max(...rules[state.difficulty].counts) + ' pieces per picture', 4400);
  persist();
}
function draw() {
  clear();
  $('#result').hidden = !finished(state);
  $('#result').textContent = stars(state) ? 'See results' : 'Out of moves';
  $('#found').textContent = state.found.length + ' / 6';
  $('#moves').textContent = state.moves;
  $('#moves').classList.toggle('low', state.moves <= 2);
  $('#undo').disabled = !prev || !!stars(state);
  $('#hint').disabled = finished(state) || !state.hints;
  $('#hint b').textContent = state.hints;
  for (const [id, btn] of buttons)
    if (!state.pieces.some((p) => p.id === id)) {
      btn.remove();
      buttons.delete(id);
    }
  for (const [i, p] of state.pieces.entries()) {
    let btn = buttons.get(p.id);
    const closed = locked(state, p);
    if (!btn) {
      btn = el('button', 'orb');
      buttons.set(p.id, btn);
      btn.dataset.id = p.id;
      btn.style.setProperty('--angle', [-8, 6, -5, 7, -6, 8, 4, -8, 6, -6, 7, -4][i % 12] + 'deg');
      btn.append(el('div', 'ball'));
      btn.firstChild.style.animationDelay = -i * 0.79 + 's';
      btn.firstChild.style.animationDuration = 3.8 + (i % 4) * 0.6 + 's';
      btn.onpointerdown = (e) => pickUp(e, p.id);
      btn.onclick = (e) => {
        if (e.detail === 0) choose(p.id);
      };
      field.append(btn);
    }
    const ball = btn.firstChild;
    if (btn.mask !== p.mask || btn.classList.contains('locked') !== closed) {
      btn.mask = p.mask;
      btn.classList.toggle('locked', closed);
      const count = rules[state.difficulty].counts[p.pic];
      ball.replaceChildren(fragment(art, p, count));
      if (closed) {
        const lock = el('div', 'latch');
        lock.append(icon('lock'), el('span', '', p.lock));
        ball.append(lock);
      }
    }
    btn.setAttribute(
      'aria-label',
      'Bubble ' +
        (i + 1) +
        (closed
          ? ', locked until ' + p.lock + ' pictures'
          : ', picture ' +
            String.fromCharCode(65 + p.pic) +
            ', ' +
            p.mask.toString(2).replaceAll('0', '').length +
            ' of ' +
            rules[state.difficulty].counts[p.pic] +
            ' pieces')
    );
    btn.setAttribute('aria-pressed', 'false');
  }
  Array.from(album.children).forEach((slot, pic) => {
    slot.disabled = !state.found.includes(pic);
    slot.setAttribute('aria-label', (slot.disabled ? 'Missing' : 'View') + ' picture ' + (pic + 1));
    if (slot.disabled) slot.replaceChildren();
    else if (!slot.firstChild) slot.append(artTile(art, pic));
  });
  layout();
  text();
}
function fitTitle() {
  const h = $('h1');
  h.style.fontSize = '';
  if (h.scrollWidth > h.clientWidth) {
    const base = parseFloat(getComputedStyle(h).fontSize);
    h.style.fontSize =
      Math.max(Math.min(base, 18), Math.floor((base * (h.clientWidth - 9)) / h.scrollWidth)) + 'px';
  }
}
document.fonts.ready.then(fitTitle);
new ResizeObserver(fitTitle).observe($('main>header'));
function layout() {
  const n = field.children.length;
  if (!n) return;
  const w = field.clientWidth,
    h = field.clientHeight;
  let cols = 1,
    size = 0;
  for (let c = 1; c <= n; c++) {
    const rows = Math.ceil(n / c);
    const fit = Math.min(w / c, h / rows);
    if (fit > size * (cols === 3 && n === 12 && w < h * 1.13 ? 1.06 : 1)) {
      size = fit;
      cols = c;
    }
  }
  size = Math.min(size, w * 0.44, Math.max(155, innerHeight * 0.245));
  const rows = Math.ceil(n / cols);
  const dx = Math.min(size * 1.14, w / cols),
    dy = Math.min(size * 1.14, h / rows);
  const order = [0.95, 0.86, 0.99, 0.87, 1, 0.9, 1, 0.86, 0.96, 0.91, 0.99, 0.86];
  for (const [i, btn] of Array.from(field.children).entries()) {
    const row = Math.floor(i / cols),
      col = i % cols;
    const line = Math.min(cols, n - row * cols);
    const d = size * order[i % 12];
    const x = w / 2 + dx * (col - (line - 1) / 2) + (row % 2 ? 1 : -1) * (dx - d) * 0.32;
    const y = h / 2 + dy * (row - (rows - 1) / 2) + (col % 2 ? 1 : -1) * (dy - d) * 0.36;
    Object.assign(btn.style, { width: d + 'px', left: x - d / 2 + 'px', top: y - d / 2 + 'px' });
  }
}
new ResizeObserver(layout).observe(field);
function clear() {
  selected = null;
  for (const button of buttons.values()) {
    button.classList.remove('picked', 'suggested', 'over');
    button.setAttribute('aria-pressed', 'false');
  }
}
const get = (id) => state.pieces.find((p) => p.id === id);
function check(p) {
  if (busy || modal.open || !p || finished(state)) return false;
  if (locked(state, p)) {
    sound('tap');
    shake(buttons.get(p.id));
    const left = p.lock - state.found.length;
    text('Finish ' + left + ' more picture' + (left === 1 ? '' : 's') + ' to unlock');
    return false;
  }
  return true;
}
function choose(id) {
  if (!check(get(id))) return;
  if (selected && selected !== id) return match(selected, id);
  const deselect = selected === id;
  clear();
  if (!deselect) {
    selected = id;
    const btn = buttons.get(id);
    btn.classList.add('picked');
    btn.setAttribute('aria-pressed', 'true');
    sound('select');
    text('Find another piece of this picture', 0);
  } else text();
}
function pickUp(e, id) {
  if (!e.isPrimary || e.button !== 0 || drag || !check(get(id))) return;
  const btn = buttons.get(id);
  btn.setPointerCapture(e.pointerId);
  drag = { id, btn, pointer: e.pointerId, x: e.clientX, y: e.clientY };
}
function targetAt(x, y) {
  const node = document.elementFromPoint(x, y)?.closest('.orb');
  return node && node !== drag.btn ? node : null;
}
field.addEventListener('pointermove', (e) => {
  if (!drag || e.pointerId !== drag.pointer) return;
  const { btn, x, y } = drag;
  const dx = e.clientX - x,
    dy = e.clientY - y;
  if (!drag.moved && Math.hypot(dx, dy) < 8) return;
  if (!drag.moved) {
    clear();
    sound('select');
    btn.classList.add('dragging');
    drag.moved = true;
  }
  btn.style.transform = 'translate(' + dx + 'px,' + dy + 'px)';
  const target = targetAt(e.clientX, e.clientY);
  if (target !== drag.target) {
    drag.target?.classList.remove('over');
    target?.classList.add('over');
    drag.target = target;
  }
});
function cancelDrag() {
  if (!drag) return;
  drag.btn.classList.remove('dragging');
  drag.btn.style.transform = '';
  drag.target?.classList.remove('over');
  drag = null;
}
field.addEventListener('pointerup', (e) => {
  if (!drag || e.pointerId !== drag.pointer) return;
  const { moved, id } = drag;
  const dest = moved ? targetAt(e.clientX, e.clientY)?.dataset.id : null;
  cancelDrag();
  if (!moved) choose(id);
  else if (dest && check(get(dest))) match(id, dest);
  else if (!dest) text();
});
for (const event of ['pointercancel', 'lostpointercapture'])
  field.addEventListener(event, (e) => {
    if (e.pointerId === drag?.pointer) cancelDrag();
  });
document.addEventListener('keydown', (e) => {
  if (!modal.open && e.key === 'Escape') {
    cancelDrag();
    clear();
    text();
  }
});
const duration = (ms) => (opts.calm ? 0 : ms);
const animate = (node, frames, ms, options = {}) =>
  node
    .animate(frames, { duration: duration(ms), easing: 'ease-out', ...options })
    .finished.catch(() => {});
function shake(node) {
  return animate(
    node,
    [0, -7, 6, -4, 3, 0].map((n) => ({ transform: 'translateX(' + n + 'px)' })),
    300
  );
}
function burst(x, y, size) {
  if (opts.calm) return;
  for (let i = 0; i < 15; i++) {
    const particle = el('i', 'spark'),
      angle = i * 2.4,
      r = size * (0.5 + Math.random() * 0.48);
    Object.assign(particle.style, {
      left: x - 14 + 'px',
      top: y - 14 + 'px',
      background: ['#fff', '#ffeb68', '#94faff'][i % 3],
    });
    document.body.append(particle);
    animate(
      particle,
      [
        { transform: 'scale(.1)' },
        {
          transform:
            'translate(' +
            Math.sin(angle) * r * 0.65 +
            'px,' +
            Math.cos(angle) * r * 0.65 +
            'px) scale(1)',
          offset: 0.45,
        },
        { transform: 'translate(' + Math.sin(angle) * r + 'px,' + Math.cos(angle) * r + 'px) scale(0)' },
      ],
      530 + Math.random() * 240
    ).then(() => particle.remove());
  }
}
async function reveal(btn, pic) {
  const rect = btn.getBoundingClientRect(),
    dest = album.children[pic].getBoundingClientRect();
  const tile = artTile(art, pic, 400);
  const side = Math.min(Math.max(rect.width * 1.04, 100), innerWidth * 0.45, innerHeight * 0.34);
  const x = Math.max(side * 0.55, Math.min(innerWidth - side * 0.55, rect.x + rect.width / 2)),
    y = rect.y + rect.height / 2;
  tile.className = 'reveal';
  Object.assign(tile.style, { left: x - side / 2 + 'px', top: y - side / 2 + 'px', width: side + 'px' });
  document.body.append(tile);
  burst(x, y, side);
  const dx = dest.x + dest.width / 2 - x,
    dy = dest.y + dest.height / 2 - y;
  await animate(
    tile,
    [
      { transform: 'scale(.4) rotate(10deg)' },
      { transform: 'scale(1.05) rotate(-2deg)', offset: 0.3 },
      { transform: 'scale(1)', offset: 0.58 },
      { transform: 'translate(' + dx + 'px,' + dy + 'px) scale(' + dest.width / side + ')' },
    ],
    680,
    { easing: 'ease-in-out' }
  );
  tile.remove();
}
async function match(from, to) {
  const keyboard = field.matches(':focus-within') && document.activeElement.matches(':focus-visible');
  const result = combine(state, from, to);
  if (!result || busy) return;
  const { next, kind, pic } = result;
  busy = true;
  clear();
  const a = buttons.get(from),
    b = buttons.get(to);
  prev = state;
  const unlocked = state.pieces.some((p) => locked(state, p) && !locked(next, p));
  state = next;
  persist();
  sound(kind, state.found.length);
  $('#moves').textContent = state.moves;
  if (kind === 'miss') {
    shake(a);
    await shake(b);
  } else {
    const one = a.getBoundingClientRect(),
      two = b.getBoundingClientRect();
    const dx = two.left - one.left + (two.width - one.width) / 2,
      dy = two.top - one.top + (two.height - one.height) / 2;
    a.style.zIndex = 4;
    await animate(
      a,
      [{ transform: 'none' }, { transform: 'translate(' + dx + 'px,' + dy + 'px) scale(.5)' }],
      175,
      { easing: 'ease-in' }
    );
    a.style.visibility = 'hidden';
    if (kind === 'picture') {
      b.style.visibility = 'hidden';
      await reveal(b, pic);
    }
  }
  draw();
  busy = false;
  if (finished(state)) {
    sound(stars(state) ? 'win' : 'lose');
    results();
  } else if (kind === 'miss') text('Different pictures! Try again');
  else if (unlocked) {
    sound('unlock');
    text('New bubbles unlocked!');
  } else if (kind === 'merge') {
    animate(
      b,
      [{ transform: 'scale(.55)' }, { transform: 'scale(1.15)' }, { transform: 'scale(1)' }],
      280
    );
    text('They fit! Keep building this picture');
  }
  if (keyboard && !finished(state) && !field.contains(document.activeElement))
    field.firstChild?.focus({ preventScroll: true });
}
function undo() {
  if (!prev || busy || stars(state)) return;
  close();
  sound('undo');
  state = { ...prev, hints: Math.min(prev.hints, state.hints) };
  prev = null;
  draw();
  persist();
  text('Last move undone');
}
$('#undo').onclick = undo;
$('#hint').onclick = () => {
  if (busy || !state.hints || finished(state)) return;
  clear();
  sound('hint');
  state = { ...state, hints: state.hints - 1 };
  persist();
  $('#hint b').textContent = state.hints;
  $('#hint').disabled = !state.hints;
  const [a, b] = hint(state);
  selected = a;
  buttons.get(a).classList.add('picked');
  buttons.get(a).setAttribute('aria-pressed', 'true');
  buttons.get(b).classList.add('suggested');
  text('Tap the pulsing bubble', 0);
};
function gallery(pic) {
  panel(level.name);
  const large = artTile(art, pic, 512);
  large.className = 'photo';
  const bar = el('div', 'row');
  const idx = state.found.indexOf(pic),
    n = state.found.length;
  if (n > 1) bar.append(action('‹', () => gallery(state.found[(idx + n - 1) % n]), 'secondary'));
  bar.append(action(stars(state) ? 'Results' : 'Back to game', stars(state) ? results : close));
  if (n > 1) bar.append(action('›', () => gallery(state.found[(idx + 1) % n]), 'secondary'));
  content.append(large, bar);
}
function results() {
  const win = stars(state),
    next = atlas[level.number];
  panel(win ? 'Picture perfect!' : 'Out of moves');
  if (win) {
    const rating = el('div', 'rating');
    for (let i = 1; i <= 3; i++) {
      const star = icon('star');
      if (i > win) star.className = 'dim';
      rating.append(star);
    }
    const pics = el('div', 'collection');
    for (let i = 0; i < 6; i++) {
      const b = action('', () => gallery(i), '');
      b.setAttribute('aria-label', 'View picture ' + (i + 1));
      b.append(artTile(art, i, 256));
      pics.append(b);
    }
    content.append(
      rating,
      el('h3', '', level.name),
      pics,
      el(
        'p',
        '',
        state.moves +
          ' move' +
          (state.moves === 1 ? '' : 's') +
          ' left · ' +
          (win === 3 ? 'Flawless dive!' : 'Finish without a miss for three stars.')
      ),
      action(next ? 'Next level' : 'Level atlas', next ? () => play(next) : studio.levels)
    );
  } else {
    content.append(
      icon('finn'),
      el(
        'p',
        '',
        state.found.length +
          ' of 6 pictures complete. Try the pair with the most distinctive colors first.'
      ),
      action('Try again', () => play(level, true))
    );
    if (prev) content.append(action('Undo last move', undo, 'secondary'));
  }
  content.append(
    action(win ? 'Play again' : 'Level atlas', win ? () => play(level, true) : studio.levels, 'plain')
  );
}
function help() {
  panel(
    'How to play',
    '<img src="assets/finn.webp" alt=""><p>Tap two pieces of the same picture, or drag one bubble onto the other. Every attempt costs a move.</p><p>Finish all six pictures. Some take three or four pieces. The number on a lock tells you how many pictures you need to finish to open it.</p><p>Tap a finished picture to see it up close. Use a hint if you get stuck, or undo your last move.</p>'
  );
  content.append(action('Got it', close));
}
let install;
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  install = e;
});
window.addEventListener('appinstalled', () => (install = null));
function options() {
  panel('Settings');
  for (const [key, label] of [
    ['sfx', 'Sound effects'],
    ['music', 'Music'],
    ['calm', 'Reduce motion'],
  ]) {
    const button = action(
      label,
      () => {
        opts[key] = !opts[key];
        button.setAttribute('aria-pressed', String(opts[key]));
        settings();
        sound('tap');
      },
      'toggle'
    );
    button.setAttribute('aria-pressed', String(opts[key]));
    content.append(button);
  }
  content.append(
    action('How to play', help, 'secondary'),
    action('Restart level', () => play(level, true), 'secondary')
  );
  if (
    !matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches &&
    !navigator.standalone
  )
    content.append(
      action(
        'Install Bubble Atlas',
        async () => {
          if (install) {
            await install.prompt();
            install = null;
            return;
          }
          message(
            'Install Bubble Atlas',
            'In Safari, open Share and choose Add to Home Screen. In Chrome, open the browser menu and choose Install app or Add to Home screen.',
            options
          );
        },
        'plain'
      )
    );
  content.append(el('small', '', 'Bubble Atlas  ·  1.0'));
}
const studio = setupStudio({ play, current: () => level });
for (const [id, fn] of Object.entries({
  atlas: studio.levels,
  settings: options,
  create: studio.create,
  finn: help,
})) {
  $('#' + id).onclick = () => {
    if (!busy && !drag) fn();
  };
}
$('#result').onclick = () => {
  if (finished(state) && !busy) results();
};
const last = read('last');
const first =
  atlas.find((l) => l.id === last) ||
  (last?.startsWith('custom-') && (await studio.lookup(last))) ||
  atlas[0];
await play(first);
function route() {
  if (location.hash === '#bakery') {
    history.replaceState(null, '', location.pathname + location.search);
    studio.sample();
  }
}
window.addEventListener('hashchange', route);
route();
if ('serviceWorker' in navigator && window.isSecureContext)
  navigator.serviceWorker
    .register('./sw.js', { updateViaCache: 'none' })
    .catch(() => text('Offline play unavailable'));
