import { atlas, rules } from './game.js';
import { loadArt, drawTile } from './art.js';
import { detectLocal, normalizeSheet, generateSheet } from './generator.js';
import { saveCustom, listCustom, deleteCustom, packLevel, unpackLevel } from './library.js';
import { sound } from './audio.js';
import { $, content, action, close, el, icon, panel, read, save, message } from './ui.js';

const local = detectLocal();
const sources = new Map();
function withImage(record) {
  if (!sources.has(record.id)) sources.set(record.id, URL.createObjectURL(record.blob));
  return { ...record, src: sources.get(record.id) };
}
function customLevels() {
  return listCustom().then((items) => items.map(withImage));
}

async function mosaic(picks) {
  const canvas = el('canvas');
  const size = 512;
  canvas.width = 3 * size;
  canvas.height = 2 * size;
  const ctx = canvas.getContext('2d', { alpha: false });
  ctx.imageSmoothingQuality = 'high';
  try {
    for (const [i, pick] of picks.entries()) {
      const x = (i % 3) * size,
        y = Math.floor(i / 3) * size;
      if (typeof pick === 'number') {
        const image = await loadArt(atlas[Math.floor(pick / 6)].src);
        drawTile(ctx, image, pick % 6, x, y, size);
      } else {
        if (pick.size > 24 * 1024 * 1024 || !/^image\/(jpeg|png|webp)$/i.test(pick.type))
          throw new Error('Use JPG, PNG or WebP pictures up to 24 MB each.');
        const url = URL.createObjectURL(pick);
        try {
          const image = await loadArt(url);
          const w = image.naturalWidth,
            h = image.naturalHeight,
            d = Math.min(w, h);
          ctx.drawImage(image, (w - d) / 2, (h - d) / 2, d, d, x, y, size, size);
        } finally {
          URL.revokeObjectURL(url);
        }
      }
    }
    const out = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.95));
    if (!out) throw new Error('Could not combine the pictures. Try smaller images.');
    return out;
  } finally {
    canvas.width = canvas.height = 0;
  }
}

export function setupStudio({ play, current }) {
  async function lookup(id) {
    try {
      return (await customLevels()).find((l) => l.id === id);
    } catch {
      return null;
    }
  }
  function levels() {
    const host = panel('Bubble Atlas');
    const top = el('div', 'row');
    top.append(
      action('Create level', () => create()),
      action('Import', () => create('import'), 'secondary')
    );
    host.append(top);
    function grid(list) {
      const grid = el('div', 'levels');
      for (const l of list) {
        const custom = !l.number;
        const box = el('div', 'level');
        const btn = action('', () => play(l), 'tile');
        const cover = el('div', 'cover');
        cover.style.backgroundImage = 'url("' + l.src + '")';
        cover.style.backgroundPosition =
          ['0 0', '0 0', '50% 100%', '100% 0', '100% 0', '50% 0', '0 0', '50% 0'][l.number - 1] || '0 0';
        const best = read('stars-' + l.id, 0);
        btn.setAttribute(
          'aria-label',
          l.name + ', ' + l.difficulty + (best ? ', ' + best + ' stars' : '')
        );
        const badge = el('small', 'badge', custom ? 'Mine' : l.number);
        cover.append(badge);
        if (best) {
          const stars = el('div', 'stars');
          for (let i = 0; i < best; i++) stars.append(icon('star'));
          cover.append(stars);
        }
        btn.append(cover, el('span', '', l.name), el('small', '', l.difficulty));
        box.append(btn);
        if (l.id === current()?.id) box.classList.add('playing');
        if (custom) box.append(action('Share & edit', () => manage(l), 'link'));
        grid.append(box);
      }
      return grid;
    }
    const custom = el('div', 'user');
    host.append(custom, el('h3', '', 'Worlds'), grid(atlas));
    customLevels()
      .then((list) => {
        if (list.length) custom.append(el('h3', '', 'On this device'), grid(list));
      })
      .catch((e) => custom.append(el('p', 'error', e.message)));
  }
  async function manage(l) {
    const view = panel('My level');
    const preview = el('img', 'preview');
    preview.src = l.src;
    const row = el('div', 'row');
    view.append(
      el('h3', '', l.name),
      preview,
      row,
      action('Play', () => play(l), 'secondary'),
      action('Make a copy', () => editor(l), 'plain'),
      action(
        'Delete level',
        () => {
          panel('Delete level?');
          content.append(
            el('p', '', 'Remove “' + l.name + '” and its progress from this device?'),
            action('Keep it', () => manage(l)),
            action(
              'Delete',
              async () => {
                try {
                  await deleteCustom(l.id);
                  save('play-' + l.id, null);
                  save('stars-' + l.id, null);
                  if (current()?.id === l.id) await play(atlas[0]);
                  URL.revokeObjectURL(l.src);
                  sources.delete(l.id);
                  levels();
                } catch (err) {
                  message('Could not delete', err.message, levels);
                }
              },
              'danger'
            )
          );
        },
        'danger'
      ),
      action('Back to atlas', levels, 'plain')
    );
    try {
      const file = await packLevel(l);
      const uri = URL.createObjectURL(file);
      if (!row.isConnected) {
        URL.revokeObjectURL(uri);
        return;
      }
      const download = el('a', 'primary', 'Download');
      download.href = uri;
      download.download = file.name;
      row.append(download);
      const data = { files: [file] };
      if (navigator.canShare?.(data))
        row.append(
          action(
            'Share',
            async () => {
              try {
                await navigator.share(data);
              } catch (e) {
                if (e.name !== 'AbortError')
                  row.after(el('p', 'error', 'Try downloading the level instead.'));
              }
            },
            'secondary'
          )
        );
      row.after(el('small', '', 'Import this JPG in Bubble Atlas to play it on another device.'));
      const watcher = new MutationObserver(() => {
        if (!row.isConnected) {
          watcher.disconnect();
          setTimeout(() => URL.revokeObjectURL(uri), 2000);
        }
      });
      watcher.observe(content, { childList: true });
    } catch (e) {
      row.append(el('p', 'error', e.message));
    }
  }
  function editor({ name, blob, difficulty = 'easy' }, back = levels) {
    const url = URL.createObjectURL(blob);
    panel(
      'Your level',
      '<img class="preview" alt="Your six pictures"><label>Level name<input maxlength="48" id="name" autocomplete="off" placeholder="Name your world"></label><label>Difficulty<select id="difficulty"><option value="easy">Easy · 12 pieces</option><option value="medium">Medium · 14 pieces</option><option value="hard">Hard · 16 pieces</option></select></label><small id="rules"></small><p class="error" role="alert"></p>',
      () => URL.revokeObjectURL(url)
    );
    $('.preview').src = url;
    $('#name').value = name;
    const select = $('#difficulty');
    select.value = difficulty;
    select.onchange = () => {
      const def = rules[select.value];
      $('#rules').textContent =
        def.counts.reduce((a, b) => a + b) -
        6 +
        def.spare +
        ' moves · Up to ' +
        Math.max(...def.counts) +
        ' pieces per picture' +
        (select.value !== 'easy' ? ' · Locks' : '');
    };
    select.onchange();
    const saveButton = action('Save & play', async () => {
      const error = $('.error');
      saveButton.disabled = true;
      try {
        const saved = await saveCustom({ name: $('#name').value, difficulty: select.value, blob });
        if (saveButton.isConnected) await play(withImage(saved));
      } catch (e) {
        error.textContent = e.message;
        saveButton.disabled = false;
      }
    });
    content.append(
      saveButton,
      el('small', '', 'Saved on this device. Open your atlas to share a copy.'),
      action('Back', back, 'plain')
    );
  }
  async function sample() {
    panel('Purrisian Bakery', '<p>Opening sample level…</p>');
    const title = content.firstChild;
    try {
      const response = await fetch('assets/bakery.bubble.jpg');
      if (!response.ok) throw new Error('Sample not available');
      const level = await unpackLevel(await response.blob());
      if (title.isConnected) editor(level, () => create('import'));
    } catch {
      if (title.isConnected)
        message('Sample unavailable', 'Connect to the internet to fetch the sample level.', () =>
          create('import')
        );
    }
  }
  function create(mode = 'generate') {
    const controller = new AbortController();
    const signal = controller.signal;
    panel('Create level', '', () => controller.abort());
    const tabs = el('div', 'tabs');
    for (const [key, label] of [
      ['generate', 'Generate'],
      ['mix', 'Mix'],
      ['import', 'Import'],
    ]) {
      const button = action(
        label,
        () => {
          if (mode !== key) create(key);
        },
        ''
      );
      button.setAttribute('aria-pressed', String(key === mode));
      tabs.append(button);
    }
    const form = el('div', 'form');
    const status = el('p', 'error');
    status.setAttribute('role', 'alert');
    content.append(tabs, form, status);
    function checkError(e) {
      if (!signal.aborted) {
        status.textContent = e.message;
        status.scrollIntoView({ block: 'nearest' });
      }
    }
    async function compute(fn, notice) {
      status.textContent = '';
      const progress = el('div', 'waiting');
      progress.append(
        icon('finn'),
        el('h3', '', notice),
        action('Cancel', () => create(mode), 'plain')
      );
      tabs.hidden = true;
      form.hidden = true;
      content.append(progress);
      try {
        const sheet = await fn();
        if (!signal.aborted) editor(sheet, () => create(mode));
      } catch (e) {
        if (!signal.aborted) {
          progress.remove();
          tabs.hidden = form.hidden = false;
          checkError(e);
        }
      }
    }
    if (mode === 'generate') {
      form.innerHTML =
        '<label>Theme<textarea rows="2" maxlength="300" id="theme" placeholder="Tiny cats running a Paris bakery"></textarea></label><label>Art style<select id="style"><option value="storybook">Storybook</option><option value="photo">Photography</option><option value="watercolor">Watercolor</option></select></label><label>Image provider<select id="provider"><option value="openrouter">OpenRouter</option><option value="gemini">Gemini</option></select></label><label id="keyLabel">API key<input id="key" type="password" autocomplete="off" spellcheck="false" autocapitalize="none" placeholder="One-time key"></label><small id="privacy"></small>';
      const provider = $('#provider'),
        privacy = $('#privacy'),
        key = $('#key');
      provider.onchange = () => {
        const onDevice = provider.value === 'local';
        key.value = '';
        $('#keyLabel').hidden = onDevice;
        privacy.textContent =
          'Nano Banana 3 draws six pictures in one paid request. ' +
          (onDevice
            ? 'Uses the key on this Mac.'
            : 'Your key goes only to ' + provider.selectedOptions[0].textContent + ' and isn’t saved.');
      };
      provider.onchange();
      local.then((available) => {
        if (available && !signal.aborted) {
          const option = new Option('Local studio', 'local');
          provider.prepend(option);
          if (!key.value) {
            provider.value = 'local';
            provider.onchange();
          }
        }
      });
      form.append(
        action('Generate pictures', () => {
          const theme = $('#theme').value.trim(),
            style = $('#style').value;
          if (!theme) {
            $('#theme').focus();
            return checkError(new Error('Add a theme for your six pictures.'));
          }
          if (provider.value !== 'local' && !key.value.trim()) {
            key.focus();
            return checkError(new Error('Enter a key, or choose Mix to make a free level.'));
          }
          const secret = key.value;
          key.value = '';
          compute(
            async () => ({
              name: Array.from(theme.split(/[.?!\n]/)[0].trim() || 'My world')
                .slice(0, 48)
                .join(''),
              blob: await generateSheet({ theme, style, provider: provider.value, key: secret, signal }),
            }),
            'Painting your world…'
          );
        }),
        action('Mix existing pictures for free', () => create('mix'), 'plain')
      );
    } else if (mode === 'mix') {
      const picks = new Set(),
        grid = el('div', 'mix');
      const next = action('Pick 6 pictures', () =>
        compute(async () => ({ name: 'My remix', blob: await mosaic([...picks]) }), 'Mixing pictures…')
      );
      next.disabled = true;
      for (let i = 0; i < 48; i++) {
        const world = atlas[Math.floor(i / 6)];
        const picture = action(
          '',
          () => {
            if (picks.has(i)) picks.delete(i);
            else if (picks.size < 6) picks.add(i);
            else return checkError(new Error('Deselect a picture to swap it.'));
            status.textContent = '';
            sound('select', picks.size);
            picture.setAttribute('aria-pressed', String(picks.has(i)));
            next.disabled = picks.size !== 6;
            next.textContent = next.disabled
              ? 'Pick ' + (6 - picks.size) + ' more'
              : 'Use these pictures';
          },
          ''
        );
        picture.setAttribute('aria-label', world.name + ' picture ' + ((i % 6) + 1));
        picture.setAttribute('aria-pressed', 'false');
        picture.style.backgroundImage = 'url("' + world.src + '")';
        picture.style.backgroundPosition = (i % 3) * 50 + '% ' + Math.floor((i % 6) / 3) * 100 + '%';
        grid.append(picture);
      }
      form.append(grid, next);
    } else {
      form.innerHTML =
        '<h3>Bring your own pictures</h3><p>Choose a shared Bubble Atlas JPG, one sheet with three columns and two rows, or six individual pictures.</p><small>JPG, PNG or WebP · Up to 24 MB each. Your photos stay on this device.</small><input id="files" hidden type="file" multiple accept="image/jpeg,image/png,image/webp">';
      const files = $('#files');
      files.onchange = () => {
        const pics = [...files.files];
        files.value = '';
        if (!pics.length) return;
        if (pics.length !== 6 && pics.length !== 1)
          return checkError(new Error('Choose one picture sheet or six separate photos.'));
        compute(async () => {
          if (pics.length === 6) return { name: 'My photos', blob: await mosaic(pics) };
          const [file] = pics;
          try {
            return await unpackLevel(file);
          } catch (e) {
            if (e.code !== 'NO_METADATA') throw e;
          }
          return {
            name: file.name.replace(/(\.bubble)?\.[^.]+$/i, '').slice(0, 48),
            blob: await normalizeSheet(file, signal),
          };
        }, 'Opening pictures…');
      };
      form.append(
        action('Choose pictures', () => files.click()),
        action('Try the bakery sample', sample, 'secondary')
      );
    }
  }
  return { create, levels, lookup, sample };
}
