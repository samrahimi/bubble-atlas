// Only plain data is saved. The canvas and the positions of bubbles are views
// of the board, so resizes, reloads and undo never depend on pixel coordinates.
export const atlas = [
  'Coral Cove',
  'Bramble Wood',
  'Sugarcloud',
  'Neon Tokyo',
  'Star Voyage',
  'Wild Wonders',
  'Sky Kingdoms',
  'Festival of Lights',
].map((name, i) => ({
  name,
  id: 'board' + i,
  src: 'assets/board' + i + '.webp',
  number: i + 1,
  difficulty: i < 2 ? 'easy' : i < 5 ? 'medium' : 'hard',
}));
export const rules = {
  easy: { counts: [2, 2, 2, 2, 2, 2], locks: [0, 0, 0, 0, 0, 0], spare: 4 },
  medium: { counts: [2, 3, 2, 2, 3, 2], locks: [0, 0, 1, 0, 0, 2], spare: 3 },
  hard: { counts: [3, 2, 4, 2, 3, 2], locks: [0, 1, 0, 2, 0, 3], spare: 2 },
};
const easyOrder = [1, 4, 10, 6, 2, 9, 5, 0, 11, 8, 3, 7];
export function start(difficulty, intro = false, random = Math.random) {
  const { counts, locks, spare } = rules[difficulty];
  const pieces = counts.flatMap((count, pic) =>
    Array.from({ length: count }, (_, index) => ({
      id: pic + '-' + index,
      pic,
      mask: 1 << index,
      lock: locks[pic],
    }))
  );
  if (!intro) {
    for (let i = pieces.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [pieces[i], pieces[j]] = [pieces[j], pieces[i]];
    }
  }
  return {
    difficulty,
    pieces: intro && difficulty === 'easy' ? easyOrder.map((i) => pieces[i]) : pieces,
    moves: pieces.length - 6 + spare,
    found: [],
    hints: 2,
  };
}
export const finished = (s) => s.found.length === 6 || s.moves === 0;
export const locked = (s, p) => s.found.length < p.lock;
export const stars = (s) =>
  s.found.length === 6 ? (s.moves >= rules[s.difficulty].spare ? 3 : s.moves > 0 ? 2 : 1) : 0;
export function hint(s) {
  for (const p of s.pieces) {
    if (locked(s, p)) continue;
    const match = s.pieces.find((q) => q.pic === p.pic && p.id !== q.id);
    if (match) return [p.id, match.id];
  }
  return [];
}
export function combine(s, from, to) {
  const a = s.pieces.find((p) => p.id === from),
    b = s.pieces.find((p) => p.id === to);
  if (finished(s) || !a || !b || a === b || locked(s, a) || locked(s, b)) return;
  const next = { ...s, moves: s.moves - 1 };
  if (a.pic !== b.pic) return { next, kind: 'miss' };
  const mask = a.mask | b.mask;
  const complete = mask === (1 << rules[s.difficulty].counts[a.pic]) - 1;
  next.pieces = s.pieces
    .filter((p) => p !== a && !(complete && p === b))
    .map((p) => (p === b ? { ...p, mask } : p));
  if (complete) next.found = [...s.found, b.pic];
  return { next, kind: complete ? 'picture' : 'merge', pic: b.pic };
}
