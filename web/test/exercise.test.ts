import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createGame, move, hardDrop, type State } from '../src/engine/game.ts';
import { advance, buildCheckpoints, toStep, parseExercises, START, type Exercise } from '../src/exercise/exercise.ts';

const play = (s: State, dx: number) => {
  for (let i = 0; i < Math.abs(dx); i++) s = move(s, Math.sign(dx), 0);
  return hardDrop(s);
};
const start = () => createGame({ queue: ['O', 'O'] });
const a = play(start(), -4), b = play(a.state, 4);
const solution = [toStep(a.placement!, a.state.board), toStep(b.placement!, b.state.board)];
const make = (mode: 'exact' | 'board'): Exercise => ({ schemaVersion: 1, id: 'x', name: 'x', description: '', difficulty: 1,
  tags: [], mode, setup: { board: [], active: '', hold: '', queue: 'OO' }, solution, checkpoints: buildCheckpoints(solution, [], false) });
// same two placements in the opposite order
const c = play(start(), 4), d = play(c.state, -4);
const reversed = (ex: Exercise) => advance(ex, advance(ex, START, c.placement!, c.state.board), d.placement!, d.state.board);

test('board mode accepts another order, exact mode does not', () => {
  assert.equal(reversed(make('board')).status, 'solved');
  assert.equal(reversed(make('exact')).status, 'failed');
});

test('intermediate checkpoints and JSON round trip', () => {
  const ex = { ...make('board'), checkpoints: buildCheckpoints(solution, [1], false) };
  assert.equal(advance(ex, START, a.placement!, a.state.board).checkpoint, 1);
  assert.equal(advance(ex, START, c.placement!, c.state.board).status, 'failed');
  assert.deepEqual(parseExercises(JSON.stringify([ex])), [ex]);
});
