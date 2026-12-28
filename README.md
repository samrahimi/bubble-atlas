# Bubble Atlas

[Play Bubble Atlas](https://samrahimi.github.io/bubble-atlas/) · [Try the Purrisian Bakery level](https://samrahimi.github.io/bubble-atlas/#bakery)

Tap two floating fragments of the same picture, or drag one onto the other. Restore six pictures before you run out of moves. A lock shows the number of finished pictures it takes to open it. Every attempt costs a move. Two hints and a single-step undo can help. Finish without a miss for three stars.

The book opens the atlas of eight illustrated worlds and your own creations. Tap a completed picture for a closer look, the axolotl for instructions, or the gear for music, effects and reduced motion. Progress is saved separately for each level.

## Make a level

Choose **Create** and pick a source. Preview the six pictures, set a title and difficulty, then choose **Save & play**.

- **Generate** sends a theme and art style to Nano Banana 3 for one landscape sheet containing six square pictures. On the public site, enter your own OpenRouter or Gemini key. Each request can cost credits, including a request canceled after the provider starts work. The game clears the key field on submission and sends it directly to the selected provider. It does not save keys.
- **Mix** lets you choose any six of the 48 starter pictures for free, including offline.
- **Import** opens a shared Bubble Atlas JPG, a picture sheet with three columns and two rows, or six individual photos. Individual pictures are center cropped to squares on the device.

Find your level in the book under **On this device**. **Share & edit** lets you download the level or make a copy with a different title or difficulty. Browsers with file sharing can send it directly. A shared file is a regular JPG containing the artwork, title and difficulty. Send it as a file to preserve those details. If a messaging service removes the metadata, import the image as a sheet and rename it.

The game stores your levels in IndexedDB and your settings and progress in local storage. These belong to this browser and site. Download copies before clearing site data or moving between a browser, an installed app and the local studio.

## Install

Use **Add to Home Screen** from Safari’s Share menu on iOS or **Install app** from Chrome’s menu on Android. After the first successful online load, the game, built-in worlds and saved levels work offline. Generating new pictures needs a connection.

## Local studio

With Node.js 22 or later, run this in the project directory.

```sh
npm start
```

Open [the local studio](http://127.0.0.1:8787/). No npm dependencies or build step are needed. If the process has an OPENROUTER_API_KEY or GEMINI_API_KEY environment variable, the creator offers **Local studio**. OpenRouter takes priority. The loopback server handles the paid request without giving the browser the server key. No key is needed to play. Keep credentials out of the project and Git.

## Development

Run `npm test` for rules, progression, level sharing and generation tests. Tests use provider fixtures and never spend credits. Run `npm run precache` after changing game files or assets, and commit the updated service worker. GitHub Pages serves the repository root. Close all tabs of an older release to activate the new offline cache.

The game uses HTML, CSS, Pointer Events, Canvas and Web Audio. The game artwork was made with Nano Banana 3. Lilita One and Nunito are bundled under their respective SIL Open Font Licenses in the assets directory.
