import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startAttempt, finishAttempt, describe, pickRandom } from '../src/exercise/library.ts';

test('statistics and random pick', () => {
  let s = finishAttempt(startAttempt(), true, 5000, false);
  s = finishAttempt(startAttempt(s), true, 1000, true);
  assert.equal(s.bestMs, 5000);
  s = finishAttempt(startAttempt(s), false, 100, false);
  assert.equal(describe([s]), '2/3 solved (67%), 1 mistakes');
  assert.equal(pickRandom([{ id: 'a' }, { id: 'b' }], 'a')?.id, 'b');
});
