import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Shifter } from '../src/ui/handling.ts';

test('ARR 0 jumps to the wall only after DAS', () => {
  const s = new Shifter();
  s.press(-1);
  assert.equal(s.tick(80), 0);
  assert.equal(s.tick(5), -10);
  s.release(-1);
  assert.equal(s.tick(100), 0);
});
