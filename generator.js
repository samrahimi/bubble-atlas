// The browser and the optional local studio share this single generation request.
const looks = {
  storybook:
    'Vivid polished storybook illustrations, dimensional painted forms, lush details, soft luminous light, saturated jewel colors.',
  photo:
    'Beautiful crisp editorial photographs, natural textures, striking lighting, bold colors and strong depth of field.',
  watercolor:
    'Luminous watercolor paintings on fine paper with flowing washes, delicate ink details and rich clear colors. Paint to the edge.',
};

export function sheetPrompt(theme, style = 'storybook') {
  if (typeof theme !== 'string' || !theme.trim() || theme.length > 300) {
    throw new Error('Describe your theme in 1 to 300 characters.');
  }
  if (typeof style !== 'string' || !Object.hasOwn(looks, style)) throw new Error('Choose an art style.');
  return [
    'Create a single landscape 3:2 image sheet for a picture puzzle. Exactly SIX square pictures in a precise 3-column by 2-row grid, three squares across and two down.',
    'Theme for all six pictures: ' + JSON.stringify(theme.trim()) + '.',
    looks[style],
    'Each square is a separate full-bleed scene. Choose six clearly DIFFERENT subjects with distinctive silhouettes, poses, settings and dominant colors. Make each instantly recognizable at thumbnail size. Use one large central subject per square, spanning both halves. Give each corner colorful identifying details.',
    'Every square must fill its cell edge to edge and touch adjacent squares directly. No margins, gaps, frames, grid lines, labels, lettering, numbers, logos, watermarks or puzzle shapes. No subject crosses a tile boundary.',
  ].join('\n');
}

const MODEL = 'gemini-nano-banana-3';
const LIMIT = 24 * 1024 * 1024;
const STUDIO = '/api/studio';
const isLocal = () =>
  typeof location !== 'undefined' && ['127.0.0.1', 'localhost'].includes(location.hostname);
const postOptions = {
  method: 'POST',
  credentials: 'omit',
  cache: 'no-store',
  redirect: 'error',
  referrerPolicy: 'no-referrer',
};

// Never display provider response text, which can echo a key or a prompt.
const errors = {
  400: 'The image request was declined. Check your key and try a different theme.',
  401: 'Check that your API key is valid for the selected provider.',
  402: 'The selected account needs more image credits.',
  403: 'This account cannot use Nano Banana 3. Check the key and its permissions.',
  404: 'Nano Banana 3 is unavailable from this provider.',
  409: 'The local studio is busy. Wait for the current image to finish.',
  422: 'No usable picture sheet was returned. Try a different theme.',
  428: 'Choose OpenRouter or Gemini, or restart the local studio with an API key.',
  429: 'Image generation is rate limited. Check your quota or try again later.',
  502: 'Could not reach the image service. Check your connection.',
  503: 'The image provider is temporarily unavailable. Please try again later.',
  504: 'Image generation timed out. Check your provider before trying again.',
};

function fail(status) {
  const code = Object.hasOwn(errors, status) ? Number(status) : 502;
  throw Object.assign(new Error(errors[code]), { status: code });
}

function fromData(mime, data) {
  if (!/^image\/(jpeg|png|webp)$/i.test(mime) || !data || data.length > Math.ceil(LIMIT / 3) * 4)
    fail(422);
  let bytes;
  try {
    if (Uint8Array.fromBase64) bytes = Uint8Array.fromBase64(data);
    else {
      const raw = atob(data);
      bytes = new Uint8Array(raw.length);
      for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
    }
  } catch {
    fail(422);
  }
  if (!bytes.length) fail(422);
  return new Blob([bytes], { type: mime });
}

function providerImage(json, provider) {
  if (json?.error) fail(json.error.code);
  if (provider === 'gemini') {
    const parts = json?.candidates?.[0]?.content?.parts || [];
    const part = parts.find((p) => !p.thought && (p.inlineData || p.inline_data));
    const img = part?.inlineData ?? part?.inline_data;
    return fromData(img?.mimeType ?? img?.mime_type, img?.data);
  }
  const message = json?.choices?.[0]?.message;
  const content = message?.content;
  const images = message?.images?.length ? message.images : Array.isArray(content) ? content : [content];
  for (const item of images) {
    const source = typeof item === 'string' ? item : item?.image_url?.url;
    const header = /^data:(image\/(?:png|jpeg|webp));base64,/i.exec(source);
    if (header) return fromData(header[1], source.slice(header[0].length));
  }
  fail(422);
}

// No automatic retries. Each accepted request can spend provider credits.
async function request(url, options, parse, signal, timeout) {
  const abort = new AbortController();
  const stop = () => abort.abort();
  signal?.throwIfAborted();
  signal?.addEventListener('abort', stop, { once: true });
  const timer = setTimeout(stop, timeout);
  try {
    const response = await fetch(url, { ...postOptions, ...options, signal: abort.signal });
    if (!response.ok) fail(response.status);
    if (Number(response.headers.get('content-length')) > LIMIT * 2) fail(422);
    const result = await parse(response);
    if (abort.signal.aborted) fail(504);
    return result;
  } catch (error) {
    signal?.throwIfAborted();
    if (abort.signal.aborted) fail(504);
    fail(error?.status);
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', stop);
  }
}

// Shared by the optional Node studio and direct browser requests.
export function requestProviderSheet({ theme, style = 'storybook', provider, key, signal }) {
  if (!['openrouter', 'gemini'].includes(provider)) throw new Error('Choose an image provider.');
  if (typeof key !== 'string' || !/^[\x21-\x7E]+$/.test(key.trim())) fail(401);
  const prompt = sheetPrompt(theme, style);
  const open = provider === 'openrouter';
  const url = open
    ? 'https://openrouter.ai/api/v1/chat/completions'
    : 'https://generativelanguage.googleapis.com/v1alpha/models/' + MODEL + ':generateContent';
  const auth = open ? { Authorization: 'Bearer ' + key.trim() } : { 'x-goog-api-key': key.trim() };
  const body = open
    ? {
        model: 'google/' + MODEL,
        modalities: ['image'],
        messages: [{ role: 'user', content: [{ type: 'text', text: prompt }] }],
        image_config: { aspect_ratio: '3:2', image_size: '2K' },
      }
    : {
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        generationConfig: {
          responseModalities: ['IMAGE'],
          imageConfig: { aspectRatio: '3:2', imageSize: '2K' },
        },
      };
  return request(
    url,
    {
      headers: { 'Content-Type': 'application/json', ...auth },
      body: JSON.stringify(body),
    },
    async (r) => providerImage(await r.json(), provider),
    signal,
    170000
  );
}

export async function detectLocal() {
  if (!isLocal()) return false;
  try {
    return await request(
      STUDIO,
      { method: 'GET' },
      async (r) => (await r.json()).available === true,
      null,
      2000
    );
  } catch {
    return false;
  }
}

export async function generateSheet({ theme, style = 'storybook', provider = 'local', key, signal }) {
  if (globalThis.isSecureContext === false)
    throw new Error('Use HTTPS or the local studio for generation.');
  let blob;
  if (provider === 'local') {
    if (!isLocal()) throw new Error('Choose OpenRouter or Gemini to generate pictures on this site.');
    sheetPrompt(theme, style);
    blob = await request(
      STUDIO,
      {
        referrerPolicy: 'same-origin',
        headers: { 'Content-Type': 'application/json', 'X-Bubble-Atlas': '1' },
        body: JSON.stringify({ theme, style }),
      },
      (r) => r.blob(),
      signal,
      180000
    );
  } else {
    blob = await requestProviderSheet({ theme, style, provider, key, signal });
  }
  return normalizeSheet(blob, signal);
}

// Import locally. Draw each cell separately to exclude thin seams and avoid
// mixing adjacent subjects when a source sheet is slightly wider than 3:2.
export async function normalizeSheet(blob, signal) {
  signal?.throwIfAborted();
  if (
    !(blob instanceof Blob) ||
    !blob.size ||
    blob.size > LIMIT ||
    !/^image\/(jpeg|png|webp)$/i.test(blob.type)
  ) {
    throw new Error('Choose a JPG, PNG or WebP image up to 24 MB.');
  }
  const image = new Image();
  const url = URL.createObjectURL(blob);
  const canvas = document.createElement('canvas');
  try {
    image.src = url;
    try {
      await image.decode();
    } catch {
      throw new Error('This image could not be opened. Try another picture sheet.');
    }
    signal?.throwIfAborted();
    const w = image.naturalWidth / 3,
      h = image.naturalHeight / 2;
    if (Math.min(w, h) < 64) throw new Error('Use a picture sheet at least 192 × 128 pixels.');
    const n = 512,
      side = 0.974 * Math.min(w, h);
    canvas.width = n * 3;
    canvas.height = n * 2;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) throw new Error('Not enough memory to process the sheet. Try a smaller file.');
    ctx.fillStyle = '#0b446b';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.imageSmoothingQuality = 'high';
    for (let row = 0; row < 2; row++)
      for (let col = 0; col < 3; col++) {
        ctx.drawImage(
          image,
          w * (col + 0.5) - side / 2,
          h * (row + 0.5) - side / 2,
          side,
          side,
          col * n,
          row * n,
          n,
          n
        );
      }
    const jpeg = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.94));
    signal?.throwIfAborted();
    if (!jpeg) throw new Error('Could not save the picture sheet. Try a smaller file.');
    return jpeg;
  } finally {
    URL.revokeObjectURL(url);
    canvas.width = canvas.height = 0;
  }
}
