// Optional local launcher. The player's API key stays in this process.
// Start from this directory with "node studio.mjs" and open the printed URL.
import { createServer } from 'node:http';
import { readFile, realpath } from 'node:fs/promises';
import { extname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { requestProviderSheet, sheetPrompt } from './generator.js';

const root = fileURLToPath(new URL('.', import.meta.url));
const formats = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
  '.webp': 'image/webp',
  '.jpeg': 'image/jpeg',
  '.jpg': 'image/jpeg',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.ico': 'image/x-icon',
  '.json': 'application/json',
  '.txt': 'text/plain; charset=utf-8',
};
const application =
  /^\/(?:index\.html|manifest\.webmanifest|[a-zA-Z0-9_-]+\.(?:css|js)|assets\/[\w-]+-license\.txt|assets\/(?:[\w-]+\/)*[a-zA-Z0-9_.-]+\.(?:png|jpe?g|webp|svg|woff2|ico|json))$/;
const send = (res, code, data = '', type = 'text/plain; charset=utf-8') => {
  if (res.destroyed) return;
  res.writeHead(code, { 'Content-Type': type });
  res.end(data);
};

async function serveFile(req, res) {
  if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405);
  const path = req.url.split('?')[0];
  const file = path === '/' ? '/index.html' : path;
  if (!application.test(file) || file.includes('/.')) return send(res, 404);
  const candidate = resolve(root, '.' + file);
  // Also reject symlinks, including those in intermediate directories.
  if (!candidate.startsWith(root) || candidate !== (await realpath(candidate))) return send(res, 404);
  return send(res, 200, await readFile(candidate), formats[extname(file)]);
}

async function description(req) {
  const chunks = [];
  let bytes = 0;
  for await (const chunk of req) {
    bytes += chunk.length;
    if (bytes > 4096) throw new Error('Body too large');
    chunks.push(chunk);
  }
  const { theme, style = 'storybook' } = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  sheetPrompt(theme, style);
  return { theme, style };
}

export function createStudio(env = process.env) {
  const provider = env.OPENROUTER_API_KEY?.trim() ? 'openrouter' : 'gemini';
  const key = (provider === 'openrouter' ? env.OPENROUTER_API_KEY : env.GEMINI_API_KEY)?.trim();
  let busy = false,
    nextStart = 0;
  return createServer(async (req, res) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
    res.setHeader('Cache-Control', 'no-store');

    const { host, origin } = req.headers;
    const port = req.socket.localPort;
    if (!['127.0.0.1:' + port, 'localhost:' + port].includes(host)) return send(res, 403);
    if (req.url !== '/api/studio') {
      try {
        await serveFile(req, res);
      } catch {
        send(res, 404);
      }
      return;
    }
    if (req.method === 'GET')
      return send(res, 200, JSON.stringify({ available: !!key }), 'application/json');
    if (req.method !== 'POST') return send(res, 405);
    if (
      origin !== 'http://' + host ||
      req.headers['x-bubble-atlas'] !== '1' ||
      req.headers['content-type']?.split(';')[0] !== 'application/json'
    )
      return send(res, 403);
    if (!key) return send(res, 428);
    if (Number(req.headers['content-length']) > 4096) return send(res, 413);

    let descriptionData;
    try {
      descriptionData = await description(req);
    } catch {
      return send(res, 400);
    }
    if (busy || Date.now() < nextStart) return send(res, 409);
    busy = true;
    nextStart = Date.now() + 3000;
    const controller = new AbortController();
    res.once('close', () => controller.abort());
    try {
      const picture = await requestProviderSheet({
        ...descriptionData,
        provider,
        key,
        signal: controller.signal,
      });
      send(res, 200, Buffer.from(await picture.arrayBuffer()), picture.type);
    } catch (err) {
      send(res, Number.isInteger(err.status) ? err.status : 502);
    } finally {
      busy = false;
    }
  });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT || 8787);
  if (!Number.isInteger(port) || port < 1 || port > 65535)
    throw new Error('PORT must be between 1 and 65535');
  const server = createStudio();
  server.listen(port, '127.0.0.1', () => {
    console.log('Bubble Atlas is ready at http://127.0.0.1:' + port + '/');
    if (!process.env.OPENROUTER_API_KEY && !process.env.GEMINI_API_KEY) {
      console.log('Set OPENROUTER_API_KEY or GEMINI_API_KEY and restart to use local generation.');
    }
  });
}
