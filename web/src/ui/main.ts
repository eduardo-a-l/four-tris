import { createGame, emptyBoard, move, rotate, hold, hardDrop, cellsOf, WIDTH, type State, type Cell, type Board } from '../engine/game.ts';
import { shape, type Piece } from '../engine/pieces.ts';
import { Shifter, SOFT_DROP_MS } from './handling.ts';

interface Setup { board: Board; active: Piece | ''; hold: Piece | ''; queue: string }
const KEY = 'trainer-setup-v1';
const ROWS = 23, S = 26, LEFT = 4;
const COLORS: Record<string, string> = { I: '#31c7a0', O: '#d8b732', T: '#a5489c', S: '#83b332', Z: '#d0444f', J: '#5465c4', L: '#d98232', G: '#888' };
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const canvas = $<HTMLCanvasElement>('view'), g = canvas.getContext('2d')!;
const pieces = (s: string) => [...s.toUpperCase()].filter(c => 'IOTSZJL'.includes(c)) as Piece[];

let setup: Setup = { board: emptyBoard(), active: 'T', hold: '', queue: 'IOSZJL' };
try { const saved = JSON.parse(localStorage.getItem(KEY) ?? 'null'); if (saved?.board) setup = saved; } catch {}
let editing = true, game: State, past: any[] = [], future: any[] = [];
const shifter = new Shifter();
let soft = false, softDebt = 0, last = performance.now();

const newGame = () => createGame({ board: setup.board, active: setup.active || undefined, hold: setup.hold || null, queue: pieces(setup.queue) });
function save() { try { localStorage.setItem(KEY, JSON.stringify(setup)); } catch {} }
function sync() {
  $<HTMLSelectElement>('active').value = setup.active;
  $<HTMLSelectElement>('hold').value = setup.hold;
  $<HTMLInputElement>('queue').value = setup.queue;
  game = newGame(); save();
}
function setMode(edit: boolean) {
  editing = edit; past = []; future = []; shifter.clear(); soft = false; game = newGame();
  $('mode').textContent = edit ? 'Play' : 'Back to editor';
  $('panel').hidden = !edit;
}
// history holds setups while editing and game states while playing
function record() { past.push(editing ? structuredClone(setup) : game); future = []; }
function step(from: any[], to: any[]) {
  const item = from.pop();
  if (!item) return;
  to.push(editing ? structuredClone(setup) : game);
  if (editing) { setup = item; sync(); } else game = item;
}

const actions: Record<string, () => void> = {
  ArrowLeft: () => { shifter.press(-1); game = move(game, -1, 0); },
  ArrowRight: () => { shifter.press(1); game = move(game, 1, 0); },
  ArrowDown: () => { soft = true; softDebt = SOFT_DROP_MS; },
  ArrowUp: () => { game = rotate(game, 1); }, KeyX: () => { game = rotate(game, 1); },
  KeyZ: () => { game = rotate(game, 3); }, ControlLeft: () => { game = rotate(game, 3); },
  KeyA: () => { game = rotate(game, 2); },
  KeyC: () => { const n = hold(game); if (n !== game) { record(); game = n; } },
  ShiftLeft: () => actions.KeyC(),
  Space: () => { const r = hardDrop(game); if (r.placement) { record(); game = r.state; } },
  KeyR: () => setMode(false),
};
addEventListener('keydown', e => {
  if (['INPUT', 'SELECT'].includes((e.target as HTMLElement).tagName)) return;
  if ((e.ctrlKey || e.metaKey) && (e.code === 'KeyZ' || e.code === 'KeyY')) {
    e.preventDefault();
    return e.code === 'KeyY' || e.shiftKey ? step(future, past) : step(past, future);
  }
  if (editing || !actions[e.code]) return;
  e.preventDefault();
  if (!e.repeat) actions[e.code]();
});
addEventListener('keyup', e => {
  if (e.code === 'ArrowLeft') shifter.release(-1);
  if (e.code === 'ArrowRight') shifter.release(1);
  if (e.code === 'ArrowDown') soft = false;
});
addEventListener('blur', () => { shifter.clear(); soft = false; });

let painting: Cell | undefined;
function paint(e: PointerEvent) {
  const x = Math.floor(e.offsetX * canvas.width / canvas.clientWidth / S) - LEFT;
  const y = ROWS - 1 - Math.floor(e.offsetY * canvas.height / canvas.clientHeight / S);
  if (painting === undefined || x < 0 || x >= WIDTH || y < 0 || y >= ROWS) return;
  setup.board[y][x] = painting; game = newGame(); save();
}
canvas.onpointerdown = e => {
  if (!editing) return;
  record();
  painting = e.button === 2 ? null : (($<HTMLSelectElement>('color').value || null) as Cell);
  paint(e);
};
canvas.onpointermove = paint;
addEventListener('pointerup', () => { painting = undefined; });
canvas.oncontextmenu = e => e.preventDefault();

$('mode').onclick = () => { setMode(!editing); $('mode').blur(); };
$('clear').onclick = () => { record(); setup.board = emptyBoard(); sync(); };
$('undo').onclick = () => step(past, future);
$('redo').onclick = () => step(future, past);
for (const id of ['active', 'hold', 'queue'] as const)
  $<HTMLInputElement>(id).onchange = e => { record(); (setup as any)[id] = (e.target as HTMLInputElement).value; sync(); };

function square(col: number, row: number, color: string, alpha = 1) {
  g.globalAlpha = alpha; g.fillStyle = color;
  g.fillRect(col * S + 1, row * S + 1, S - 2, S - 2); g.globalAlpha = 1;
}
function mini(p: Piece, col: number, row: number) {
  for (const [x, y] of shape(p, 0)) square(col + x * 0.8, row - y * 0.8, COLORS[p]);
}
function draw() {
  g.clearRect(0, 0, canvas.width, canvas.height);
  for (let y = 0; y < ROWS; y++) for (let x = 0; x < WIDTH; x++) {
    const c = game.board[y][x];
    square(LEFT + x, ROWS - 1 - y, c ? COLORS[c] : y < 20 ? '#222' : '#161616');
  }
  if (game.active) {
    let ghost = game;
    for (let n = move(ghost, 0, -1); n !== ghost; n = move(ghost, 0, -1)) ghost = n;
    for (const [s, a] of [[ghost, 0.3], [game, 1]] as const)
      for (const [x, y] of cellsOf(s.active!)) if (y < ROWS) square(LEFT + x, ROWS - 1 - y, COLORS[s.active!.piece], a);
  }
  g.fillStyle = '#999'; g.font = '14px sans-serif';
  g.fillText('HOLD', 8, 20); g.fillText('NEXT', (LEFT + WIDTH) * S + 8, 20);
  if (game.hold) mini(game.hold, 0.3, 3);
  game.queue.slice(0, 5).forEach((p, i) => mini(p, LEFT + WIDTH + 0.4, 3 + i * 2.6));
  if (game.toppedOut) g.fillText('TOPPED OUT', 8, 200);
}
function frame(now: number) {
  const dt = now - last; last = now;
  if (!editing) {
    const n = shifter.tick(dt);
    for (let i = 0; i < Math.abs(n); i++) game = move(game, Math.sign(n), 0);
    if (soft) for (softDebt += dt; softDebt >= SOFT_DROP_MS; softDebt -= SOFT_DROP_MS) game = move(game, 0, -1);
  }
  draw(); requestAnimationFrame(frame);
}
sync(); setMode(true); requestAnimationFrame(frame);
