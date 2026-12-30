import { type Piece, type Rot, type Point, spawnOf, shape, KICKS, I_KICKS } from './pieces.ts';

export const WIDTH = 10;
export const HEIGHT = 40;
export type Cell = Piece | 'G' | null;
export type Board = Cell[][]; // board[y][x], row 0 at the bottom
export type Spin = 'none' | 'mini' | 'full';
export interface Active { piece: Piece; x: number; y: number; rot: Rot }
export interface State {
  board: Board; active: Active | null; hold: Piece | null; queue: Piece[];
  holdUsed: boolean; spin: Spin; toppedOut: boolean;
}
export interface Placement { piece: Piece; cells: Point[]; lines: number; spin: Spin; perfectClear: boolean }

export const emptyBoard = (): Board => Array.from({ length: HEIGHT }, () => Array<Cell>(WIDTH).fill(null));
export const cellsOf = (a: Active): Point[] => shape(a.piece, a.rot).map(([x, y]) => [a.x + x, a.y + y]);
const filled = (b: Board, x: number, y: number) => x < 0 || x >= WIDTH || y < 0 || y >= HEIGHT || b[y][x] !== null;
export const fits = (b: Board, a: Active) => cellsOf(a).every(([x, y]) => !filled(b, x, y));

function enter(s: State, piece: Piece | undefined, queue: Piece[]): State {
  const active = piece ? spawnOf(piece) : null;
  return { ...s, queue, active, spin: 'none', toppedOut: !!active && !fits(s.board, active) };
}

export function createGame(init: { board?: Board; active?: Piece; hold?: Piece | null; queue?: Piece[] }): State {
  const queue = [...(init.queue ?? [])];
  const first = init.active ?? queue.shift();
  const base: State = { board: (init.board ?? emptyBoard()).map(r => [...r]), active: null,
    hold: init.hold ?? null, queue: [], holdUsed: false, spin: 'none', toppedOut: false };
  return enter(base, first, queue);
}

export function move(s: State, dx: number, dy: number): State {
  if (!s.active || s.toppedOut) return s;
  const next = { ...s.active, x: s.active.x + dx, y: s.active.y + dy };
  return fits(s.board, next) ? { ...s, active: next, spin: 'none' } : s;
}

// All-Mini+: T uses the corner rule; any piece that is immobile after rotating is at least a mini.
function detectSpin(b: Board, a: Active, kick: Point): Spin {
  const immobile = ([[1, 0], [-1, 0], [0, 1], [0, -1]] as Point[])
    .every(([dx, dy]) => !fits(b, { ...a, x: a.x + dx, y: a.y + dy }));
  if (a.piece === 'T') {
    // corners clockwise from top-left; the two starting at index `rot` are the front ones
    const c = ([[0, 2], [2, 2], [2, 0], [0, 0]] as Point[]).map(([x, y]) => filled(b, a.x + x, a.y + y));
    if (c.filter(Boolean).length >= 3) {
      const front = c[a.rot] && c[(a.rot + 1) % 4];
      const longKick = Math.abs(kick[0]) === 1 && Math.abs(kick[1]) === 2;
      return front || longKick ? 'full' : 'mini';
    }
  }
  return immobile ? 'mini' : 'none';
}

export function rotate(s: State, turns: 1 | 2 | 3): State {
  const a = s.active;
  if (!a || s.toppedOut) return s;
  const rot = ((a.rot + turns) % 4) as Rot;
  const table = a.piece === 'I' ? I_KICKS : KICKS;
  const tests: Point[] = [[0, 0], ...(a.piece === 'O' ? [] : table[`${a.rot}${rot}`])];
  for (const [dx, down] of tests) {
    const next = { ...a, rot, x: a.x + dx, y: a.y - down };
    if (fits(s.board, next)) return { ...s, active: next, spin: detectSpin(s.board, next, [dx, down]) };
  }
  return s;
}

export function hold(s: State): State {
  if (s.holdUsed || s.toppedOut) return s;
  const queue = [...s.queue];
  const incoming = s.hold ?? queue.shift();
  if (!incoming) return s;
  return enter({ ...s, hold: s.active?.piece ?? null, holdUsed: true }, incoming, queue);
}

export function hardDrop(s: State): { state: State; placement: Placement | null } {
  if (!s.active || s.toppedOut) return { state: s, placement: null };
  let cur = s;
  for (let n = move(cur, 0, -1); n !== cur; n = move(cur, 0, -1)) cur = n;
  const a = cur.active!;
  const cells = cellsOf(a);
  const locked = cur.board.map(r => [...r]);
  for (const [x, y] of cells) locked[y][x] = a.piece;
  const board = locked.filter(r => r.some(c => c === null));
  const lines = HEIGHT - board.length;
  while (board.length < HEIGHT) board.push(Array<Cell>(WIDTH).fill(null));
  const perfectClear = lines > 0 && board.every(r => r.every(c => c === null));
  const queue = [...cur.queue];
  const piece = queue.shift();
  const state = enter({ ...cur, board, holdUsed: false }, piece, queue);
  return { state, placement: { piece: a.piece, cells, lines, spin: cur.spin, perfectClear } };
}
