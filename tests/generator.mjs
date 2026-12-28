import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { requestProviderSheet, sheetPrompt } from '../generator.js';
import { createStudio } from '../studio.mjs';

// All image requests use fixtures. Only the test server on loopback receives traffic.
const png =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVQI12NgYAAAAAMAASsJTYQAAAAASUVORK5CYII=';
const fixture = {
  openrouter: {
    choices: [{ message: { images: [{ image_url: { url: 'data:image/png;base64,' + png } }] } }],
  },
  gemini: {
    candidates: [
      { content: { parts: [{ text: 'unused' }, { inlineData: { mimeType: 'image/png', data: png } }] } },
    ],
  },
};
const theme = 'Space cats',
  key = 'fixture-only';

test('Theme and style limits also apply to the local endpoint', () => {
  for (const bad of ['', '   ', null, 'a'.repeat(301)]) assert.throws(() => sheetPrompt(bad));
  for (const bad of ['constructor', 'portrait', [], ['storybook']])
    assert.throws(() => sheetPrompt(theme, bad));
  assert.match(sheetPrompt(theme, 'photo'), /photograph/);
  assert.match(sheetPrompt(theme, 'watercolor'), /watercolor/);
});

for (const provider of ['openrouter', 'gemini'])
  test(provider + ' sends a single 3:2 image request and returns its picture', async (t) => {
    const fake = t.mock.method(globalThis, 'fetch', async () => Response.json(fixture[provider]));
    const pic = await requestProviderSheet({ provider, key, theme });
    assert.equal(pic.type, 'image/png');
    assert.equal(Buffer.from(await pic.arrayBuffer()).toString('base64'), png);
    assert.equal(fake.mock.callCount(), 1);
    const [url, { headers, body, redirect }] = fake.mock.calls[0].arguments;
    assert.equal(redirect, 'error');
    assert.ok(!url.includes(key) && !body.includes(key));
    const json = JSON.parse(body);
    if (provider === 'openrouter') {
      assert.equal(headers.Authorization, 'Bearer ' + key);
      assert.equal(json.model, 'google/gemini-nano-banana-3');
      assert.equal(json.messages[0].content[0].text, sheetPrompt(theme));
      assert.equal(json.image_config.aspect_ratio, '3:2');
    } else {
      assert.equal(headers['x-goog-api-key'], key);
      assert.match(url, /gemini-nano-banana-3:generateContent$/);
      assert.equal(json.contents[0].parts[0].text, sheetPrompt(theme));
      assert.equal(json.generationConfig.imageConfig.aspectRatio, '3:2');
    }
  });

test('Request errors omit sensitive data, refuse remote URLs, and respect cancellation', async (t) => {
  const request = (signal) => requestProviderSheet({ provider: 'openrouter', key, theme, signal });
  const fake = t.mock.method(globalThis, 'fetch', async () => new Response(key, { status: 401 }));
  await assert.rejects(request(), (err) => err.status === 401 && !err.message.includes(key));
  fake.mock.mockImplementation(async () =>
    Response.json({
      choices: [{ message: { images: [{ image_url: { url: 'https://example.org/img.png' } }] } }],
    })
  );
  await assert.rejects(request(), { status: 422 });
  const controller = new AbortController();
  fake.mock.mockImplementation(
    (url, { signal }) =>
      new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason)))
  );
  const generating = request(controller.signal);
  controller.abort();
  await assert.rejects(generating, { name: 'AbortError' });
  await assert.rejects(request(controller.signal), { name: 'AbortError' });
  assert.equal(fake.mock.callCount(), 3);
});

test('Local studio rejects cross-origin and invalid requests, throttles generation, and serves only assets', async (t) => {
  const localFetch = globalThis.fetch;
  const fake = t.mock.method(globalThis, 'fetch', async () => Response.json(fixture.gemini));
  const server = createStudio({ GEMINI_API_KEY: key });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  const origin = 'http://127.0.0.1:' + server.address().port;
  const url = origin + '/api/studio';
  assert.deepEqual(await (await localFetch(url)).json(), { available: true });
  for (const path of [
    '/.env',
    '/.git/config',
    '/studio.mjs',
    '/tests/generator.mjs',
    '/package.json',
    '/assets/.env.json',
  ]) {
    assert.equal((await localFetch(origin + path)).status, 404);
  }
  assert.equal((await localFetch(origin + '/generator.js')).status, 200);
  const post = (headers, body = JSON.stringify({ theme })) =>
    localFetch(url, { method: 'POST', headers, body });
  const headers = { 'Content-Type': 'application/json', 'X-Bubble-Atlas': '1', origin };
  assert.equal((await post({ ...headers, origin: 'https://example.org' })).status, 403);
  assert.equal((await post({ ...headers, 'X-Bubble-Atlas': '0' })).status, 403);
  assert.equal((await post(headers, '{}')).status, 400);
  assert.equal((await post(headers, 'a'.repeat(5000))).status, 413);
  assert.equal(fake.mock.callCount(), 0);
  const pic = await post(headers);
  assert.equal(pic.status, 200);
  assert.equal(pic.headers.get('Content-Type'), 'image/png');
  assert.equal(pic.headers.get('Cache-Control'), 'no-store');
  assert.equal(Buffer.from(await pic.arrayBuffer()).toString('base64'), png);
  assert.equal((await post(headers)).status, 409);
  assert.equal(fake.mock.callCount(), 1);
});

test('Without a key the studio serves the game and disables local generation', async (t) => {
  const server = createStudio({});
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  const origin = 'http://127.0.0.1:' + server.address().port;
  const url = origin + '/api/studio';
  assert.deepEqual(await (await fetch(url)).json(), { available: false });
  const res = await fetch(url, {
    method: 'POST',
    headers: { origin, 'Content-Type': 'application/json', 'X-Bubble-Atlas': '1' },
    body: JSON.stringify({ theme }),
  });
  assert.equal(res.status, 428);
  assert.equal((await fetch(origin + '/generator.js')).status, 200);
});
