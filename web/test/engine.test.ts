import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createGame, emptyBoard, move, rotate, hold, hardDrop, type Board, type State } from '../src/engine/game.ts';
import { shape, KICKS, I_KICKS, type Piece, type Rot } from '../src/engine/pieces.ts';

// rows are listed top to bottom; '#' is filled
function board(...rows: string[]): Board {
  const b = emptyBoard();
  rows.reverse().forEach((r, y) => [...r].forEach((c, x) => { if (c === '#') b[y][x] = 'G'; }));
  return b;
}
const drop = (s: State, n = 40) => { for (let i = 0; i < n; i++) s = move(s, 0, -1); return s; };
const shift = (s: State, n: number) => { for (let i = 0; i < Math.abs(n); i++) s = move(s, Math.sign(n), 0); return s; };

test('four rotations return the spawn shape', () => {
  for (const p of 'IOTSZJL' as Iterable<Piece>) {
    const key = (r: Rot) => shape(p, r).map(String).sort().join(';');
    let cells = shape(p, 3).map(([x, y]) => [y, (p === 'I' ? 3 : p === 'O' ? 1 : 2) - x]);
    assert.equal(cells.map(String).sort().join(';'), key(0));
  }
});

test('every rotation pair has kicks', () => {
  for (const t of [KICKS, I_KICKS]) assert.equal(Object.keys(t).length, 12);
  assert.deepEqual(I_KICKS['21'].at(-1), [1, 2]);
});

test('T-spin double', () => {
  let s = createGame({ active: 'T', board: board(
    '...#......',
    '###...####',
    '####.#####') });
  s = drop(rotate(s, 1));
  s = rotate(drop(s), 1);
  const { placement } = hardDrop(s);
  assert.equal(placement?.spin, 'full');
  assert.equal(placement?.lines, 2);
});

test('immobile non-T rotation is a mini', () => {
  const b = board('###..#####', '##..######'); // only an S-shaped hole
  const s = createGame({ active: 'S', board: b });
  const turned = rotate({ ...s, active: { piece: 'S', x: 2, y: -1, rot: 3 } }, 1);
  assert.equal(turned.spin, 'mini');
  assert.equal(hardDrop(turned).placement?.lines, 2);
});

test('quad and perfect clear', () => {
  let s = createGame({ active: 'I', board: board(...Array(4).fill('#########.')) });
  s = shift(rotate(s, 1), 10);
  const { placement } = hardDrop(s);
  assert.equal(placement?.lines, 4);
  assert.equal(placement?.perfectClear, true);
});

test('hold and a finite queue', () => {
  let s = createGame({ queue: ['T', 'I'] });
  s = hold(s);
  assert.equal(s.hold, 'T');
  assert.equal(s.active?.piece, 'I');
  assert.equal(hold(s), s);
  s = hardDrop(s).state;
  assert.equal(s.active, null);
  s = hold(s);
  assert.equal(s.active?.piece, 'T');
  assert.equal(s.hold, null);
});
