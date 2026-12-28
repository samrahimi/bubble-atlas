import test from 'node:test';
import assert from 'node:assert/strict';
import { atlas, rules, start, finished, stars, locked, hint, combine } from '../game.js';

// A fixed seed keeps randomized boards and move sequences reproducible.
function randomSource(seed) {
  return () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 2 ** 32;
  };
}

function checkBoard(state) {
  const { counts, locks } = rules[state.difficulty];
  assert.equal(new Set(state.found).size, state.found.length);
  assert.equal(new Set(state.pieces.map((p) => p.id)).size, state.pieces.length);
  // Each original fragment occurs exactly once until its picture disappears.
  for (const [pic, count] of counts.entries()) {
    let mask = 0;
    for (const piece of state.pieces.filter((p) => p.pic === pic)) {
      assert.equal(piece.lock, locks[pic]);
      assert.equal(locked(state, piece), state.found.length < locks[pic]);
      assert.equal(mask & piece.mask, 0);
      mask |= piece.mask;
    }
    assert.equal(mask, state.found.includes(pic) ? 0 : (1 << count) - 1);
  }
}

test('Atlas levels have distinct IDs, playable difficulties and a repeatable first board', () => {
  assert.equal(new Set(atlas.map((level) => level.id)).size, atlas.length);
  for (const level of atlas) assert.ok(Object.hasOwn(rules, level.difficulty));
  const intro = start(atlas[0].difficulty, true, randomSource(1));
  assert.deepEqual(start(atlas[0].difficulty, true, randomSource(2)), intro);
  assert.equal(intro.hints, 2);
  assert.equal(intro.pieces.length, 12);
  assert.equal(intro.moves, 10);
  checkBoard(intro);
});

for (const difficulty of Object.keys(rules)) {
  test(difficulty + ' boards stay solvable through arbitrary matching moves', () => {
    const random = randomSource(2026);
    for (let run = 0; run < 64; run++) {
      let state = start(difficulty, false, random);
      checkBoard(state);
      while (!finished(state)) {
        const suggested = hint(state);
        assert.equal(suggested.length, 2, 'No matching pair left on run ' + run);
        assert.ok(['merge', 'picture'].includes(combine(state, ...suggested)?.kind));
        const free = state.pieces.filter((p) => !locked(state, p));
        const pick = (items) => items[Math.floor(random() * items.length)];
        const a = pick(free);
        const b = pick(free.filter((p) => p.pic === a.pic && p.id !== a.id));
        const { next, kind, pic } = combine(state, a.id, b.id);
        assert.equal(pic, a.pic);
        assert.equal(next.moves, state.moves - 1);
        assert.equal(next.found.length, state.found.length + Number(kind === 'picture'));
        assert.equal(next.pieces.length, state.pieces.length - (kind === 'picture' ? 2 : 1));
        checkBoard(next);
        state = next;
      }
      assert.equal(state.found.length, 6);
      assert.equal(state.moves, rules[difficulty].spare);
      assert.equal(stars(state), 3);
      assert.deepEqual(hint(state), []);
    }
  });

  test(difficulty + ' scores perfect, imperfect and last-move wins, and losing games', () => {
    const { spare } = rules[difficulty];
    for (const [mistakes, score] of [
      [0, 3],
      [1, 2],
      [spare, 1],
      [spare + 1, 0],
    ]) {
      let state = start(difficulty, false, randomSource(17));
      const free = state.pieces.filter((p) => !locked(state, p));
      const a = free[0],
        b = free.find((p) => p.pic !== a.pic);
      for (let i = 0; i < mistakes; i++) {
        const { kind, next } = combine(state, a.id, b.id);
        assert.equal(kind, 'miss');
        assert.deepEqual(next, { ...state, moves: state.moves - 1 });
        state = next;
      }
      while (!finished(state)) {
        assert.equal(stars(state), 0);
        state = combine(state, ...hint(state)).next;
      }
      assert.equal(stars(state), score);
      assert.equal(state.moves, Math.max(0, spare - mistakes));
      assert.equal(state.found.length, score ? 6 : 5);
      assert.equal(combine(state, ...hint(state)), undefined);
    }
  });
}

test('Only finished pictures remove locks, including the last lock at three pictures', () => {
  let state = start('hard');
  const isLocked = (pic) =>
    locked(
      state,
      state.pieces.find((p) => p.pic === pic)
    );
  assert.ok(isLocked(1) && isLocked(3) && isLocked(5));
  state = combine(state, '0-0', '0-1').next;
  assert.ok(isLocked(1));
  state = combine(state, '0-1', '0-2').next;
  assert.ok(!isLocked(1) && isLocked(3) && isLocked(5));
  state = combine(state, '1-0', '1-1').next;
  assert.ok(!isLocked(3) && isLocked(5));
  state = combine(state, '3-0', '3-1').next;
  assert.ok(!isLocked(5));
});

test('Undo can restore any previous board, including two halves merged from four fragments', () => {
  const original = start('hard');
  const snapshots = [];
  const move = (state, a, b) => {
    snapshots.push([state, structuredClone(state)]);
    return combine(state, a, b);
  };
  const first = move(original, '2-0', '2-2');
  assert.equal(first.kind, 'merge');
  assert.equal(first.next.pieces.find((p) => p.id === '2-2').mask, 0b0101);
  const second = move(first.next, '2-3', '2-1');
  const last = move(second.next, '2-2', '2-1');
  assert.equal(last.kind, 'picture');
  assert.deepEqual(last.next.found, [2]);
  assert.deepEqual(combine(second.next, '2-2', '2-1'), last);
  assert.equal(move(first.next, '2-2', '0-0').kind, 'miss');
  for (const [state, snapshot] of snapshots) assert.deepEqual(state, snapshot);
});

test('Locked, missing, repeated and stale selections cost no moves', () => {
  const state = start('hard');
  const before = structuredClone(state);
  for (const pair of [
    ['1-0', '1-1'],
    ['0-0', '1-0'],
    ['1-0', '0-0'],
    ['0-0', '0-0'],
    ['missing', '0-1'],
    ['0-0', undefined],
  ]) {
    assert.equal(combine(state, ...pair), undefined);
  }
  assert.deepEqual(state, before);
  const { next } = combine(state, '0-0', '0-1');
  assert.equal(combine(next, '0-0', '0-1'), undefined);
  assert.equal(next.moves, state.moves - 1);
});
