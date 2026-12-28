// Custom boards live entirely in this origin's IndexedDB. Keep provider options,
// credentials and play progress separate from both records and shared artwork.
const DB = 'bubble-atlas-library';
const STORE = 'levels';
const LIMIT = 8 * 1024 * 1024;
const TAG = 'Bubble Atlas/1 ';
const MAX_COMMENT = 512;

function storageError(err) {
  return new Error(
    err?.name === 'QuotaExceededError'
      ? 'Storage is full. Free some space on this device and try saving again.'
      : 'Couldn’t access saved levels. Check your browser’s site storage settings.'
  );
}

function access(mode, operation) {
  return new Promise((resolve, reject) => {
    let request;
    try {
      request = indexedDB.open(DB, 1);
    } catch (err) {
      reject(storageError(err));
      return;
    }
    request.onupgradeneeded = () => request.result.createObjectStore(STORE, { keyPath: 'id' });
    request.onerror = () => reject(storageError(request.error));
    request.onsuccess = () => {
      const db = request.result;
      try {
        const tx = db.transaction(STORE, mode);
        const result = operation(tx.objectStore(STORE));
        // Successful requests can still be rolled back at commit, e.g. a full disk.
        tx.oncomplete = () => resolve(result.result);
        tx.onabort = () => reject(storageError(tx.error));
      } catch (err) {
        reject(storageError(err));
      } finally {
        // close() lets in-flight transactions finish without holding a stale connection.
        db.close();
      }
    };
  });
}

function metadata({ name, difficulty }) {
  if (typeof name !== 'string') throw new Error('Give your level a name.');
  name = name.trim();
  if (!name || [...name].length > 48 || /[\p{Cc}\p{Cs}\u202a-\u202e\u2066-\u2069]/u.test(name)) {
    throw new Error('Choose a level name with 1 to 48 characters.');
  }
  if (!['easy', 'medium', 'hard'].includes(difficulty)) {
    throw new Error('Choose Easy, Medium or Hard.');
  }
  return { name, difficulty };
}

function checkDimensions(w, h) {
  if (w < 192 || w > 3072 || w * 2 !== h * 3) {
    throw new Error('Use a 3:2 picture sheet between 192 and 3072 pixels wide.');
  }
}

function missingMetadata() {
  const error = new Error('This image has no Bubble Atlas level information.');
  error.code = 'NO_METADATA';
  return error;
}

// Scan the JPEG marker stream before decoding. Skip APP segments by their
// declared length so an embedded thumbnail cannot masquerade as a board.
function jpegInfo(bytes) {
  const view = new DataView(bytes);
  let insert = 2,
    pos = 2,
    comment = null;
  if (bytes.byteLength >= 4 && view.getUint16(0) === 0xffd8) {
    while (pos + 4 <= bytes.byteLength && view.getUint8(pos) === 0xff) {
      const marker = view.getUint8(pos + 1);
      if (marker === 0xff) {
        pos++;
        continue;
      }
      if (marker === 0xda || marker === 0xd9) break;
      const len = view.getUint16(pos + 2);
      const end = pos + 2 + len;
      if (len < 2 || end > bytes.byteLength) break;
      if (marker >= 0xe0 && marker <= 0xef) insert = end;
      if (marker === 0xfe && len <= MAX_COMMENT + 2) {
        const value = new TextDecoder().decode(new Uint8Array(bytes, pos + 4, len - 2));
        if (value.startsWith(TAG)) {
          comment = { pos, end, text: value.slice(TAG.length) };
        }
      }
      // Baseline, extended sequential and progressive JPEG frames.
      if (marker >= 0xc0 && marker <= 0xc2 && len >= 8) {
        return { insert, comment, width: view.getUint16(pos + 7), height: view.getUint16(pos + 5) };
      }
      pos = end;
    }
  }
  return { comment };
}

function checkJpeg(bytes, info) {
  if (!info.width || new DataView(bytes).getUint16(bytes.byteLength - 2) !== 0xffd9) {
    throw new Error('This JPEG is damaged or unsupported.');
  }
  checkDimensions(info.width, info.height);
}

async function decode(blob) {
  const image = new Image();
  const url = URL.createObjectURL(blob);
  try {
    image.src = url;
    await image.decode();
  } catch {
    throw new Error('The picture sheet could not be opened.');
  } finally {
    URL.revokeObjectURL(url);
  }
  checkDimensions(image.naturalWidth, image.naturalHeight);
  return image;
}

function checkBlob(blob) {
  if (!(blob instanceof Blob) || !blob.size || !['image/jpeg', 'image/webp'].includes(blob.type)) {
    throw new Error('Choose a JPEG or WebP picture sheet.');
  }
  if (blob.size > LIMIT) throw new Error('The picture sheet must be 8 MB or smaller.');
}

export async function listCustom() {
  const rows = await access('readonly', (store) => store.getAll());
  return rows
    .sort((a, b) => b.created - a.created)
    .map(({ bytes, type, ...row }) => ({ ...row, blob: new Blob([bytes], { type }) }));
}

export async function saveCustom({ name, difficulty, blob }) {
  const info = metadata({ name, difficulty });
  checkBlob(blob);
  // WebKit can reject Blob writes in private contexts. Persist the compressed
  // bytes directly, with all asynchronous conversion outside the transaction.
  const bytes = await blob.arrayBuffer();
  if (blob.type === 'image/jpeg') {
    checkJpeg(bytes, jpegInfo(bytes));
  } else if (
    bytes.byteLength < 12 ||
    !/^RIFF....WEBP/s.test(String.fromCharCode(...new Uint8Array(bytes, 0, 12)))
  ) {
    throw new Error('This WebP image is damaged or unsupported.');
  }
  await decode(blob);
  const id = 'custom-' + crypto.getRandomValues(new Uint32Array(4)).join('-');
  const row = { id, ...info, created: Date.now() };
  await access('readwrite', (store) => store.add({ ...row, bytes, type: blob.type }));
  return { ...row, blob: blob.slice(0, blob.size, blob.type) };
}

export async function deleteCustom(id) {
  if (typeof id !== 'string' || !id.startsWith('custom-')) throw new Error('Unknown custom level.');
  await access('readwrite', (store) => store.delete(id));
}

async function webpToJpeg(blob) {
  const image = await decode(blob);
  const canvas = document.createElement('canvas');
  canvas.width = image.naturalWidth;
  canvas.height = image.naturalHeight;
  try {
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(image, 0, 0);
    const jpeg = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.95));
    checkBlob(jpeg);
    return jpeg;
  } finally {
    canvas.width = canvas.height = 0;
  }
}

// A standard JPEG comment makes this a native shareable image. If an app
// strips comments, the same image can still be used as an ordinary sheet.
export async function packLevel({ name, difficulty, blob }) {
  const info = metadata({ name, difficulty });
  checkBlob(blob);
  if (blob.type === 'image/webp') blob = await webpToJpeg(blob);
  const bytes = await blob.arrayBuffer();
  const jpeg = jpegInfo(bytes);
  checkJpeg(bytes, jpeg);
  const { insert, comment } = jpeg;
  const text = new TextEncoder().encode(TAG + JSON.stringify(info));
  const segment = new Uint8Array(4 + text.length);
  segment.set([0xff, 0xfe]);
  new DataView(segment.buffer).setUint16(2, text.length + 2);
  segment.set(text, 4);
  const filename = info.name.replace(/[\\/:*?"<>|]/g, '-').replace(/^\.+/, '') || 'Bubble Atlas';
  return new File(
    [bytes.slice(0, comment?.pos ?? insert), segment, bytes.slice(comment?.end ?? insert)],
    filename + '.bubble.jpg',
    { type: 'image/jpeg' }
  );
}

export async function unpackLevel(file) {
  if (!(file instanceof Blob) || file.size < 4 || file.size > LIMIT + MAX_COMMENT + 4) {
    throw missingMetadata();
  }
  const bytes = await file.arrayBuffer();
  const jpeg = jpegInfo(bytes);
  const { comment } = jpeg;
  if (!comment) throw missingMetadata();
  checkJpeg(bytes, jpeg);
  let info;
  try {
    info = metadata(JSON.parse(comment.text));
  } catch {
    throw new Error('The shared level information is invalid.');
  }
  const blob = new Blob([bytes.slice(0, comment.pos), bytes.slice(comment.end)], {
    type: 'image/jpeg',
  });
  checkBlob(blob);
  await decode(blob);
  return { ...info, blob };
}
