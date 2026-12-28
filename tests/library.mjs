import test from 'node:test';
import assert from 'node:assert/strict';
import { packLevel, unpackLevel, saveCustom } from '../library.js';

// A 192 x 128 solid green JPEG. Node lacks Image.decode, so only the final
// browser decode step is stubbed in these file-format tests.
const bytes = Buffer.from(
  '/9j/2wBDAAYEBQYFBAYGBQYHBwYIChAKCgkJChQODwwQFxQYGBcUFhYaHSUfGhsjHBYWICwgIyYnKSopGR8tMC0oMCUoKSj/2wBDAQcHBwoIChMKChMoGhYaKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCj/wAARCACAAMADASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAf/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/8QAFgEBAQEAAAAAAAAAAAAAAAAAAAQG/8QAFBEBAAAAAAAAAAAAAAAAAAAAAP/aAAwDAQACEQMRAD8AvADKpAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAH/9k=',
  'base64'
);
const sheet = {
  name: '臺灣 🐠 / Coração',
  difficulty: 'medium',
  blob: new Blob([bytes], { type: 'image/jpeg' }),
};

test('Sharing preserves JPEG bytes and Unicode names, and excludes private options', async (t) => {
  globalThis.Image = class {
    naturalWidth = 192;
    naturalHeight = 128;
    async decode() {}
  };
  t.after(() => delete globalThis.Image);

  const file = await packLevel({ ...sheet, key: 'private key', prompt: 'private prompt' });
  assert.match(file.name, /^[^/]+\.bubble\.jpg$/);
  assert.equal(file.type, 'image/jpeg');
  assert.doesNotMatch(await file.text(), /private/);
  const received = await unpackLevel(new File([file], 'renamed.jpg'));
  assert.deepEqual(Object.keys(received).sort(), ['blob', 'difficulty', 'name']);
  assert.equal(received.name, sheet.name);
  assert.equal(received.difficulty, sheet.difficulty);
  assert.deepEqual(Buffer.from(await received.blob.arrayBuffer()), bytes);
  assert.deepEqual(await (await packLevel(received)).arrayBuffer(), await file.arrayBuffer());
});

test('Ordinary sheets can fall back to image import. Malformed shared levels are rejected.', async () => {
  await assert.rejects(unpackLevel(sheet.blob), { code: 'NO_METADATA' });
  const file = await packLevel(sheet);
  const corrupt = Buffer.from(await file.arrayBuffer());
  corrupt.write('absurd', corrupt.indexOf('medium'));
  await assert.rejects(unpackLevel(new Blob([corrupt])), /invalid/);
  await assert.rejects(unpackLevel(file.slice(0, -1)), /damaged/);
  const wrongShape = Buffer.from(await file.arrayBuffer());
  wrongShape.writeUInt16BE(4000, wrongShape.indexOf(Buffer.from([0xff, 0xc0])) + 7);
  await assert.rejects(unpackLevel(new Blob([wrongShape])), /3:2/);
});

test('Name, difficulty, size and media type checks precede storage', async () => {
  for (const name of ['', '    ', 'x'.repeat(49), 'line\nbreak', 'a\u202eb']) {
    await assert.rejects(saveCustom({ ...sheet, name }), /level name/);
  }
  await assert.rejects(saveCustom({ ...sheet, difficulty: 'other' }), /Easy/);
  const tooBig = new Blob([new Uint8Array(8 * 1024 * 1024 + 1)], { type: 'image/jpeg' });
  await assert.rejects(saveCustom({ ...sheet, blob: tooBig }), /8 MB/);
  const fake = new Blob(['<html></html>'], { type: 'image/jpeg' });
  await assert.rejects(saveCustom({ ...sheet, blob: fake }), /damaged/);
});
