import { emptyBoard, WIDTH, type Board, type Cell, type Placement, type Spin } from '../engine/game.ts';
import type { Piece } from '../engine/pieces.ts';

export interface SetupData { board: string[]; active: Piece | ''; hold: Piece | ''; queue: string } // rows bottom-up
export interface Step { piece: Piece; cells: number[]; lines: number; spin: Spin; after: string[] }
export interface Checkpoint { pieces: number; board: string[]; clear?: { lines: number; spin: Spin } }
export interface Exercise {
  schemaVersion: 1; id: string; name: string; description: string; difficulty: number; tags: string[];
  mode: 'exact' | 'board'; setup: SetupData; solution: Step[]; checkpoints: Checkpoint[];
}
export interface Progress { placed: number; checkpoint: number; since: number; status: 'playing' | 'solved' | 'failed'; reason?: string }
export const START: Progress = { placed: 0, checkpoint: 0, since: 0, status: 'playing' };

export function encodeBoard(b: Board, colors = true): string[] {
  const rows = b.map(r => r.map(c => (c ? (colors ? c : '#') : '.')).join(''));
  while (rows.length && rows.at(-1) === '.'.repeat(WIDTH)) rows.pop();
  return rows;
}
export function decodeBoard(rows: string[]): Board {
  const b = emptyBoard();
  rows.forEach((r, y) => [...r].forEach((c, x) => { if (c !== '.') b[y][x] = c as Cell; }));
  return b;
}
export const toStep = (p: Placement, board: Board): Step => ({
  piece: p.piece, lines: p.lines, spin: p.spin, after: encodeBoard(board, false),
  cells: p.cells.map(([x, y]) => y * WIDTH + x).sort((a, b) => a - b),
});

export function buildCheckpoints(steps: Step[], marks: number[], requireClear: boolean): Checkpoint[] {
  let prev = 0;
  return [...new Set([...marks, steps.length])].filter(n => n > 0 && n <= steps.length).sort((a, b) => a - b).map(n => {
    const last = steps[n - 1];
    const cp: Checkpoint = { pieces: n - prev, board: last.after };
    if (requireClear && (last.lines || last.spin !== 'none')) cp.clear = { lines: last.lines, spin: last.spin };
    prev = n;
    return cp;
  });
}

/** Judge one locked piece. Colors are ignored: only filled cells count. */
export function advance(ex: Exercise, p: Progress, placement: Placement, board: Board): Progress {
  if (p.status !== 'playing') return p;
  const got = toStep(placement, board);
  const cp = ex.checkpoints[p.checkpoint];
  const next = { ...p, placed: p.placed + 1, since: p.since + 1 };
  const fail = (reason: string): Progress => ({ ...next, status: 'failed', reason });
  const sameClear = (e: { lines: number; spin: Spin }) => e.lines === got.lines && e.spin === got.spin;
  if (ex.mode === 'exact') {
    const want = ex.solution[p.placed];
    if (want.piece !== got.piece || String(want.cells) !== String(got.cells)) return fail('Wrong placement');
    if (want.spin !== 'none' && !sameClear(want)) return fail('Right cells, but the spin was missing');
  }
  const reached = String(cp.board) === String(got.after) && (!cp.clear || sameClear(cp.clear));
  // in exact mode a checkpoint only counts on its own placement
  if (reached && (ex.mode === 'board' || next.since === cp.pieces)) {
    const checkpoint = p.checkpoint + 1;
    return { ...next, checkpoint, since: 0, status: checkpoint === ex.checkpoints.length ? 'solved' : 'playing' };
  }
  return next.since >= cp.pieces ? fail('Checkpoint not reached') : next;
}

export function parseExercises(json: string): Exercise[] {
  const list = [JSON.parse(json)].flat();
  for (const e of list) {
    const ok = e?.schemaVersion === 1 && typeof e.id === 'string' && typeof e.name === 'string'
      && ['exact', 'board'].includes(e.mode) && Array.isArray(e.tags) && Array.isArray(e.setup?.board)
      && typeof e.setup.queue === 'string' && e.solution?.length && e.checkpoints?.length;
    if (!ok) throw new Error('Not a version 1 exercise file');
  }
  return list;
}
