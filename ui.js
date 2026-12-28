import { sound } from './audio.js';
export const $ = (s) => document.querySelector(s);
export const el = (tag, cls, text) => {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text !== undefined) node.textContent = text;
  return node;
};
export function icon(name) {
  const img = el('img');
  img.src = 'assets/' + name + '.webp';
  img.alt = '';
  return img;
}
export const modal = $('dialog'),
  content = $('#content');
let cleanup;
export function close() {
  cleanup?.();
  cleanup = null;
  modal.close();
  content.replaceChildren();
}
export function panel(title, markup = '', destroy = null) {
  cleanup?.();
  cleanup = destroy;
  $('#heading').textContent = title;
  content.innerHTML = markup;
  if (!modal.open) {
    sound('open');
    modal.showModal();
  }
  content.scrollTop = 0;
  $('#close').focus({ preventScroll: true });
  return content;
}
$('#close').onclick = close;
modal.addEventListener('cancel', (e) => {
  e.preventDefault();
  close();
});
modal.addEventListener('click', (e) => {
  if (e.target === modal) close();
});
export function action(text, fn, cls = 'primary') {
  const button = el('button', cls, text);
  button.onclick = fn;
  return button;
}
export function message(title, reason, fn = close) {
  panel(title);
  content.append(el('p', '', reason), action('OK', fn));
}
export function read(key, fallback = null) {
  try {
    return JSON.parse(localStorage.getItem('atlas-' + key)) ?? fallback;
  } catch {
    return fallback;
  }
}
export function save(key, value) {
  try {
    if (value === null) localStorage.removeItem('atlas-' + key);
    else localStorage.setItem('atlas-' + key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}
