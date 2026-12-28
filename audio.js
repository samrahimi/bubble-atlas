// Bubble Atlas • The Glass Reef
// Independent effects and score buses. Every sound is synthesized on the device.
let context,
  master,
  score,
  effects,
  timer,
  unlocked = false;
let musicOn = true,
  sfxOn = true,
  hidden = !!globalThis.document?.hidden;
let pulse = 0,
  next = 0;
const hz = (midi) => 440 * 2 ** ((midi - 69) / 12);
const lastCue = new Map();

// The short stereo reflections share a delay line. A low-pass filter softens
// each return. Muting a bus also mutes the tails of its previously played notes.
function strip(level, wet) {
  const out = context.createGain();
  const input = context.createGain();
  const delay = context.createDelay();
  const low = context.createBiquadFilter();
  const feedback = context.createGain();
  out.gain.value = level;
  input.connect(out).connect(master);
  delay.delayTime.value = 0.295;
  low.frequency.value = 2250;
  feedback.gain.value = 0.31;
  input.connect(delay).connect(low);
  low.connect(feedback).connect(delay);
  const room = context.createGain();
  room.gain.value = wet;
  low.connect(room).connect(out);
  return { input, out, feedback };
}

function retire(bus) {
  if (!bus) return;
  bus.out.gain.setTargetAtTime(0.0001, context.currentTime, 0.013);
  setTimeout(() => {
    bus.feedback.disconnect();
    bus.out.disconnect();
    bus.input.disconnect();
  }, 150);
}

// Slight pitch and timing differences keep the underwater sounds rounded
// and woody, even over a phone speaker.
function tone(bus, t, f, gain, length, attack = 0.008, pan = 0, end = f, wave = 'sine') {
  const o = context.createOscillator();
  const level = context.createGain();
  o.type = wave;
  o.frequency.setValueAtTime(f, t);
  if (f !== end) o.frequency.exponentialRampToValueAtTime(end, t + length * 0.8);
  const envelope = level.gain;
  envelope.setValueAtTime(0, t);
  envelope.linearRampToValueAtTime(gain, t + attack);
  envelope.exponentialRampToValueAtTime(0.00001, t + length);
  envelope.linearRampToValueAtTime(0, t + length + 0.005);
  o.connect(level);
  if (pan && context.createStereoPanner) {
    const p = context.createStereoPanner();
    p.pan.value = pan;
    level.connect(p).connect(bus.input);
  } else level.connect(bus.input);
  o.start(t);
  o.stop(t + length + 0.008);
}

function mallet(bus, t, key, level, pan = 0, glass = false) {
  const f = hz(key);
  tone(bus, t, f, level, glass ? 2.25 : 1.45, 0.008, pan);
  tone(bus, t, f * 2.003, level * (glass ? 0.32 : 0.22), 0.54, 0.005, -pan);
  tone(bus, t, f * (glass ? 3.006 : 4.015), level * 0.095, glass ? 0.42 : 0.12, 0.004, pan);
}

// Eight eighth notes per bar. The two choruses have independent melodies,
// rests, and alternating little answers in the higher bell register.
const harmony = [
  [41, 57, 60, 67],
  [40, 55, 60, 64],
  [38, 53, 57, 65],
  [34, 53, 57, 62],
  [43, 53, 58, 62],
  [36, 53, 55, 62],
  [41, 52, 57, 60],
  [36, 52, 55, 62],
  [38, 53, 60, 65],
  [33, 52, 55, 60],
  [34, 53, 57, 62],
  [41, 52, 57, 60],
  [43, 53, 58, 62],
  [38, 53, 57, 60],
  [34, 53, 60, 62],
  [36, 53, 55, 64],
];
// Pairs of beat offset and pitch (MIDI).
const tune = [
  [0, 69, 3, 72, 5, 74],
  [1, 72, 4, 67],
  [0, 65, 5, 69],
  [2, 67, 4, 65],
  [0, 62, 3, 65, 6, 69],
  [0, 67, 2, 65, 4, 64],
  [1, 65, 5, 60],
  [],
  [0, 69, 2, 72, 5, 77],
  [0, 76, 4, 72],
  [1, 74, 4, 72, 6, 69],
  [2, 67],
  [0, 65, 3, 62],
  [0, 60, 4, 62, 5, 65],
  [1, 67, 4, 69],
  [0, 67],
  [2, 72, 5, 69],
  [0, 67, 4, 64, 6, 65],
  [1, 62, 4, 60],
  [],
  [0, 58, 3, 62, 5, 65],
  [1, 67, 4, 72, 6, 74],
  [2, 72],
  [4, 67],
  [1, 65, 4, 69, 6, 72],
  [2, 76, 4, 72],
  [0, 74, 2, 72, 6, 69],
  [1, 65],
  [0, 58, 3, 65, 6, 67],
  [0, 69, 2, 72, 5, 65],
  [1, 62, 5, 60],
  [],
];
function playPulse(t, pos) {
  const at = pos % 8,
    bar = Math.floor(pos / 8);
  const chord = harmony[bar % harmony.length];
  if (!at) {
    // A quiet slow-attack pad with a detuned upper pair.
    for (let i = 0; i < chord.length; i++) {
      const f = hz(chord[i]),
        offset = i * 0.038;
      tone(score, t + offset, f, i ? 0.033 : 0.077, 4.7, 0.55, i % 2 ? 0.4 : -0.33, f * 1.002);
      if (i > 1) tone(score, t + offset + 0.046, f * 0.997, 0.019, 4.2, 0.63, i % 2 ? -0.53 : 0.56);
    }
    mallet(score, t, chord[0] + 12, 0.089, -0.18);
  }
  if (at === 4 && bar % 4 !== 3) mallet(score, t, chord[1], 0.058, -0.23);
  if (at === 7 && bar % 4 === 1) mallet(score, t, chord[2] + 12, 0.034, 0.39, true);
  const line = tune[bar];
  for (let i = 0; i < line.length; i += 2) {
    if (at !== line[i]) continue;
    const note = line[i + 1];
    mallet(score, t + (at % 2 ? 0.034 : 0), note, 0.093, 0.16, bar % 8 === 5);
    if (i === 0 && bar % 4 === 2) mallet(score, t + 0.071, note + 12, 0.027, -0.31, true);
  }
}

function schedule() {
  if (!score || context.state !== 'running') return;
  const now = context.currentTime;
  if (next < now) next = now + 0.015; // Never replay a stalled tab's backlog.
  while (next < now + 0.4) {
    playPulse(next, pulse);
    next += 0.34;
    pulse = (pulse + 1) % (8 * tune.length);
  }
}
function sync() {
  if (!context) return;
  const audible = !hidden && context.state === 'running';
  if (!audible || !sfxOn) {
    retire(effects);
    effects = null;
    lastCue.clear();
  } else if (!effects) effects = strip(0.88, 0.077);
  if (!audible || !musicOn) {
    clearInterval(timer);
    timer = null;
    retire(score);
    score = null;
  } else if (!score) {
    score = strip(0.61, 0.22);
    next = context.currentTime + 0.025;
    schedule();
    timer = setInterval(schedule, 155);
  }
}
export function unlockAudio() {
  if (globalThis.navigator?.userActivation?.hasBeenActive === false) return;
  unlocked = true;
  if (hidden || (!sfxOn && !musicOn)) return;
  try {
    if (!context || context.state === 'closed') {
      sync();
      const Audio = globalThis.AudioContext || globalThis.webkitAudioContext;
      if (!Audio) return;
      context = new Audio();
      master = context.createGain();
      master.gain.value = 0.82;
      master.connect(context.destination);
      context.onstatechange = sync;
    }
    if (context.state !== 'running') return context.resume().then(sync, () => {});
    sync();
  } catch {
    /* Audio is optional if unavailable or denied. */
  }
}
export function setAudio({ music = musicOn, sfx = sfxOn } = {}) {
  musicOn = !!music;
  sfxOn = !!sfx;
  if (unlocked && (musicOn || sfxOn)) unlockAudio();
  sync();
}

function cue(name, variation) {
  if (!effects || !sfxOn || hidden) return;
  const t = context.currentTime + 0.004;
  if (t - (lastCue.get(name) ?? -1) < 0.045) return;
  lastCue.set(name, t);
  const i = Math.abs(Math.trunc(variation) || 0) % 5;
  const p = [0, 2, 4, 7, 9][i];
  const bubble = (offset, root = 360, volume = 1, pan = 0) => {
    tone(effects, t + offset, root * 0.68, 0.212 * volume, 0.135, 0.008, pan, root * 2.8);
    tone(effects, t + offset + 0.01, root * 1.39, 0.054 * volume, 0.07, 0.003, -pan, root * 3.6);
  };
  const notes = (line, gap = 0.088, volume = 0.16, glass = false, wait = 0) => {
    line.forEach((key, j) =>
      mallet(effects, t + wait + j * gap, key, volume * (1 - 0.055 * j), j % 2 ? 0.18 : -0.18, glass)
    );
  };
  switch (name) {
    case 'tap':
      bubble(0, 408, 0.65);
      break;
    case 'select':
      bubble(0, 331 + i * 50, 0.75);
      notes([65 + p], 0, 0.11);
      break;
    case 'merge':
      bubble(0, 310, 1, -0.2);
      bubble(0.07, 570, 0.75, 0.22);
      notes([69, 74], 0.09, 0.142);
      break;
    case 'picture': {
      const root = [65, 67, 69, 72, 74][i];
      bubble(0, 289, 1);
      bubble(0.055, 550, 0.73);
      notes([root, root + 7, root + 12], 0.081, 0.157, true, 0.043);
      break;
    }
    case 'miss':
      tone(effects, t, 331, 0.215, 0.26, 0.01, 0, 139);
      bubble(0.12, 169, 0.45);
      break;
    case 'win':
      bubble(0, 425, 0.73);
      notes([53, 60, 65], 0.132, 0.168);
      notes([69, 72, 74, 77, 81, 84], 0.108, 0.17, true, 0.145);
      notes([65, 72, 77], 0.016, 0.12, true, 0.794);
      break;
    case 'lose':
      notes([69, 67, 65, 60], 0.14, 0.169);
      bubble(0.65, 187, 0.65);
      break;
    case 'hint':
      notes([76, 81], 0.142, 0.102, true);
      break;
    case 'shuffle':
      [320, 510, 390, 685, 445, 590].forEach((f, j) => bubble(j * 0.051, f, 0.64, (j - 2) * 0.17));
      break;
    case 'undo':
      tone(effects, t, 728, 0.17, 0.18, 0.011, 0.1, 226);
      notes([60], 0, 0.125, false, 0.09);
      break;
    case 'open':
      notes([60, 65, 69], 0.064, 0.142);
      break;
    case 'unlock':
      bubble(0, 382, 0.87);
      notes([62, 69, 74, 79], 0.079, 0.135, true, 0.06);
      break;
  }
}

export function sound(name, variation = 0) {
  if (!sfxOn || hidden) return;
  const stamp = performance.now();
  const resume = unlockAudio();
  if (context?.state === 'running') cue(name, variation);
  else
    resume?.then(() => {
      if (performance.now() - stamp < 170) cue(name, variation);
    });
}

function visibility(value) {
  hidden = value;
  if (!hidden && unlocked) unlockAudio();
  sync();
}
globalThis.document?.addEventListener('visibilitychange', () => visibility(document.hidden));
globalThis.addEventListener?.('pagehide', () => visibility(true));
globalThis.addEventListener?.('pageshow', () => visibility(!!document.hidden));
// Some WebKit builds grant user activation only on the release of a touch.
globalThis.addEventListener?.('pointerup', (e) => {
  if (e.isTrusted && context?.state !== 'running') unlockAudio();
});
