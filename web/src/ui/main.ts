import { createGame, emptyBoard, move, rotate, hold, hardDrop, cellsOf, WIDTH, type State, type Cell, type Board } from '../engine/game.ts';
import { shape, type Piece } from '../engine/pieces.ts';
import { encodeBoard, decodeBoard, toStep, buildCheckpoints, advance, parseExercises, START, type Exercise, type Step, type Progress } from '../exercise/exercise.ts';
import { startAttempt, finishAttempt, describe, pickRandom, NONE, type Group, type Stats } from '../exercise/library.ts';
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
let mode: 'edit' | 'record' | 'practice' = 'edit', editing = true, game: State, past: any[] = [], future: any[] = [];
const shifter = new Shifter();
let soft = false, softDebt = 0, last = performance.now();

const LIB = 'trainer-exercises-v1';
let library: Exercise[] = [], current: Exercise | null = null, steps: Step[] = [], marks: number[] = [], progress: Progress = START;
try { library = JSON.parse(localStorage.getItem(LIB) ?? '[]'); } catch {}
const read = <T>(key: string, fallback: T): T => { try { return JSON.parse(localStorage.getItem(key) ?? 'null') ?? fallback; } catch { return fallback; } };
const write = (key: string, v: unknown) => { try { localStorage.setItem(key, JSON.stringify(v)); } catch { alert('Could not save. Export your library.'); } };
let groups = read<Group[]>('trainer-groups-v1', []), stats = read<Record<string, Stats>>('trainer-stats-v1', {}), selected = '';
let attempt = { started: false, done: false, assisted: false, at: 0 };
let hint: { text: string; cells?: number[]; color?: string; outline?: string[]; board?: string[] } | null = null, shown = 0;
const group = () => groups.find(x => x.id === selected);
const members = () => library.filter(e => !group() || group()!.ids.includes(e.id));
const saveGroups = () => { write('trainer-groups-v1', groups); render(); };
function practise(e?: Exercise) { if (!e) return alert('No exercises here yet.'); current = e; setMode('practice'); }
function count(p: Progress | null) {
  if (mode !== 'practice' || attempt.done) return;
  const id = current!.id;
  if (!attempt.started) { attempt.started = true; stats[id] = startAttempt(stats[id] ?? NONE); }
  if (p && p.status !== 'playing') { attempt.done = true; stats[id] = finishAttempt(stats[id], p.status === 'solved', performance.now() - attempt.at, attempt.assisted); }
  write('trainer-stats-v1', stats); render();
}
function assist(next: NonNullable<typeof hint>) { if (!attempt.done) attempt.assisted = true; hint = next; }
function solutionStep(i: number) {
  const sol = current!.solution;
  shown = Math.max(0, Math.min(sol.length - 1, i));
  const st = sol[shown];
  assist({ text: `Solution ${shown + 1}/${sol.length}: ${st.piece}`, cells: st.cells, color: COLORS[st.piece],
    board: shown ? sol[shown - 1].after : current!.setup.board });
}
function nextPlacement() {
  const sol = current!.solution, st = sol[progress.placed];
  const before = progress.placed ? sol[progress.placed - 1]?.after : current!.setup.board;
  if (!st || String(encodeBoard(game.board, false)) !== String(before.map(r => r.replace(/[^.]/g, '#'))))
    return assist({ text: 'Your order differs from the recorded one. Use the checkpoint hint.' });
  assist({ text: `Place ${st.piece} on the outlined cells`, cells: st.cells, color: COLORS[st.piece] });
}
const val = (id: string) => $<HTMLInputElement>(id).value;
const setupData = () => ({ board: encodeBoard(setup.board), active: setup.active, hold: setup.hold, queue: setup.queue });
const source = (): Setup => mode === 'practice' ? { ...current!.setup, board: decodeBoard(current!.setup.board) } : setup;
const newGame = (setup = source()) => createGame({ board: setup.board, active: setup.active || undefined, hold: setup.hold || null, queue: pieces(setup.queue) });
function save() { try { localStorage.setItem(KEY, JSON.stringify(setup)); } catch {} }
function sync() {
  $<HTMLSelectElement>('active').value = setup.active;
  $<HTMLSelectElement>('hold').value = setup.hold;
  $<HTMLInputElement>('queue').value = setup.queue;
  game = newGame(); save();
}
function setMode(next: typeof mode) {
  mode = next; editing = mode === 'edit'; past = []; future = []; steps = []; marks = []; progress = START;
  shifter.clear(); soft = false; game = newGame(); hint = null;
  attempt = { started: false, done: false, assisted: false, at: performance.now() };
  $('hints').hidden = mode !== 'practice';
  $('mode').textContent = editing ? 'Record solution' : 'Back to editor';
  $('panel').hidden = !editing;
  $('mark').hidden = mode !== 'record';
  $('form').hidden = mode === 'practice';
}
function status() {
  if (mode === 'record') return `Recording: ${steps.length} pieces, ${marks.length} checkpoints marked`;
  if (mode === 'edit') return current ? `Editing “${current.name}”` : 'New exercise';
  if (progress.status !== 'playing') return progress.status === 'solved' ? `Solved “${current!.name}”!` : `${progress.reason}. R retries.`;
  return `${current!.name}: checkpoint ${progress.checkpoint + 1} of ${current!.checkpoints.length}. ${current!.description}`;
}
const snapshot = () => editing ? structuredClone(setup) : { game, steps, marks, progress };
// history holds setups while editing and whole sessions while playing
function record() { past.push(snapshot()); future = []; }
function step(from: any[], to: any[]) {
  const item = from.pop();
  if (!item) return;
  to.push(snapshot()); hint = null; attempt.assisted = true;
  if (editing) { setup = item; sync(); } else ({ game, steps, marks, progress } = item);
}

function store(list: Exercise[]) {
  library = list;
  write(LIB, list);
  render();
}
function load(e: Exercise) {
  current = e; setup = { ...e.setup, board: decodeBoard(e.setup.board) };
  for (const [id, v] of Object.entries({ name: e.name, desc: e.description, difficulty: e.difficulty, tags: e.tags.join(', '), validation: e.mode }))
    $<HTMLInputElement>(id).value = String(v);
  setMode('edit'); sync();
}
function render() {
  $<HTMLSelectElement>('group').replaceChildren(new Option('All exercises', ''), ...groups.map(x => new Option(x.name, x.id)));
  $<HTMLSelectElement>('group').value = selected;
  $('summary').textContent = describe(members().map(e => stats[e.id]));
  $('rename').hidden = $('drop').hidden = !group();
  $('library').replaceChildren(...library.map(e => {
    const li = document.createElement('li'), st = stats[e.id];
    const g = group();
    if (g) {
      const box = document.createElement('input');
      box.type = 'checkbox'; box.title = 'In this group'; box.checked = g.ids.includes(e.id);
      box.onchange = () => { g.ids = box.checked ? [...g.ids, e.id] : g.ids.filter(i => i !== e.id); saveGroups(); };
      li.append(box);
    }
    li.append(`${e.name} (${'★'.repeat(e.difficulty)}) ${e.tags.join(', ')}. ${describe([st])}${st?.bestMs ? `, best ${(st.bestMs / 1000).toFixed(1)}s` : ''} `);
    const button = (text: string, run: () => void) => {
      const b = document.createElement('button'); b.textContent = text; b.onclick = run; li.append(b);
    };
    button('Practice', () => practise(e));
    button('Edit', () => load(e));
    button('Delete', () => {
      if (!confirm(`Delete “${e.name}”?`)) return;
      if (current?.id === e.id) { current = null; setMode('edit'); }
      delete stats[e.id]; write('trainer-stats-v1', stats);
      for (const x of groups) x.ids = x.ids.filter(i => i !== e.id);
      write('trainer-groups-v1', groups);
      store(library.filter(x => x.id !== e.id));
    });
    return li;
  }));
}
function saveExercise() {
  const unchanged = current && JSON.stringify(current.setup) === JSON.stringify(setupData());
  if (!val('name').trim()) return alert('Give the exercise a name.');
  if (!steps.length && !unchanged) return alert('Record a solution first.');
  const checked = $<HTMLInputElement>('clears').checked;
  const exercise: Exercise = {
    schemaVersion: 1, id: current?.id ?? Date.now().toString(36), name: val('name').trim(), description: val('desc'),
    difficulty: Number(val('difficulty')), tags: val('tags').split(',').map(t => t.trim()).filter(Boolean),
    mode: val('validation') as Exercise['mode'], setup: setupData(),
    solution: steps.length ? steps : current!.solution,
    checkpoints: steps.length ? buildCheckpoints(steps, marks, checked) : current!.checkpoints,
  };
  current = exercise;
  if (steps.length) { delete stats[exercise.id]; write('trainer-stats-v1', stats); }
  store([...library.filter(e => e.id !== exercise.id), exercise]);
  setMode('edit');
}

const actions: Record<string, () => void> = {
  ArrowLeft: () => { shifter.press(-1); game = move(game, -1, 0); },
  ArrowRight: () => { shifter.press(1); game = move(game, 1, 0); },
  ArrowDown: () => { soft = true; softDebt = SOFT_DROP_MS; },
  ArrowUp: () => { game = rotate(game, 1); }, KeyX: () => { game = rotate(game, 1); },
  KeyZ: () => { game = rotate(game, 3); }, ControlLeft: () => { game = rotate(game, 3); },
  KeyA: () => { game = rotate(game, 2); },
  KeyC: () => { const n = hold(game); if (n !== game) { record(); game = n; hint = null; count(null); } },
  ShiftLeft: () => actions.KeyC(),
  Space: () => {
    if (progress.status !== 'playing') return;
    const r = hardDrop(game);
    if (!r.placement) return;
    record(); game = r.state; hint = null;
    if (mode === 'record') steps = [...steps, toStep(r.placement, game.board)];
    else if (mode === 'practice') { progress = advance(current!, progress, r.placement, game.board); count(progress); }
  },
  KeyR: () => setMode(mode),
};
addEventListener('keydown', e => {
  if (['INPUT', 'SELECT', 'TEXTAREA'].includes((e.target as HTMLElement).tagName)) return;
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

$('mode').onclick = () => setMode(editing ? 'record' : 'edit');
addEventListener('click', e => (e.target as HTMLElement).closest('button')?.blur());
$('mark').onclick = () => { if (steps.length > (marks.at(-1) ?? 0)) { record(); marks = [...marks, steps.length]; } };
$('save').onclick = saveExercise;
$('new').onclick = () => { current = null; for (const id of ['name', 'desc', 'tags']) $<HTMLInputElement>(id).value = ''; setMode('edit'); };
$('export').onclick = () => {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify({ exercises: library, groups, stats }, null, 2)], { type: 'application/json' }));
  a.download = 'exercises.json'; a.click();
};
$<HTMLInputElement>('import').onchange = async e => {
  const input = e.target as HTMLInputElement;
  try {
    const data = JSON.parse(await input.files![0].text());
    const added = parseExercises(JSON.stringify(data.exercises ?? data));
    groups = [...groups.filter(x => !data.groups?.some((n: Group) => n.id === x.id)), ...(data.groups ?? [])];
    stats = { ...data.stats, ...stats }; write('trainer-stats-v1', stats); write('trainer-groups-v1', groups);
    store([...library.filter(x => !added.some(n => n.id === x.id)), ...added]);
  } catch (err) { alert(`Import failed: ${(err as Error).message}`); }
  input.value = '';
};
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
    const c = hint?.board ? (hint.board[y]?.[x] === '#' || /[IOTSZJLG]/.test(hint.board[y]?.[x] ?? '') ? 'G' : null) : game.board[y][x];
    square(LEFT + x, ROWS - 1 - y, c ? COLORS[c] : y < 20 ? '#222' : '#161616');
  }
  if (game.active && !hint?.board) {
    let ghost = game;
    for (let n = move(ghost, 0, -1); n !== ghost; n = move(ghost, 0, -1)) ghost = n;
    for (const [s, a] of [[ghost, 0.3], [game, 1]] as const)
      for (const [x, y] of cellsOf(s.active!)) if (y < ROWS) square(LEFT + x, ROWS - 1 - y, COLORS[s.active!.piece], a);
  }
  const outline = (x: number, y: number, color: string) => { g.strokeStyle = color; g.lineWidth = 3; g.strokeRect((LEFT + x) * S + 3, (ROWS - 1 - y) * S + 3, S - 6, S - 6); };
  for (const i of hint?.cells ?? []) outline(i % WIDTH, Math.floor(i / WIDTH), hint!.color!);
  hint?.outline?.forEach((r, y) => [...r].forEach((c, x) => { if (c !== '.') outline(x, y, '#fff'); }));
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
  $('status').textContent = hint ? hint.text : status(); draw(); requestAnimationFrame(frame);
}
$<HTMLSelectElement>('group').onchange = e => { selected = (e.target as HTMLSelectElement).value; render(); };
$('add').onclick = () => { const name = prompt('Group name')?.trim(); if (name) { selected = Date.now().toString(36); groups.push({ id: selected, name, ids: [] }); saveGroups(); } };
$('rename').onclick = () => { const name = prompt('New name', group()!.name)?.trim(); if (name) { group()!.name = name; saveGroups(); } };
$('drop').onclick = () => { if (confirm(`Delete group “${group()!.name}”? Its exercises are kept.`)) { groups = groups.filter(x => x.id !== selected); selected = ''; saveGroups(); } };
$('random').onclick = () => practise(pickRandom(members(), mode === 'practice' ? current?.id : undefined));
$('hpiece').onclick = () => assist({ text: `Recorded next piece: ${current!.solution[progress.placed]?.piece ?? 'none'}` });
$('hplace').onclick = nextPlacement;
$('hcheck').onclick = () => assist({ text: 'Next checkpoint: outlined cells must be filled, all others empty', outline: current!.checkpoints[progress.checkpoint]?.board ?? [] });
$('hsol').onclick = () => solutionStep(0);
$('hprev').onclick = () => hint?.board && solutionStep(shown - 1);
$('hnext').onclick = () => hint?.board && solutionStep(shown + 1);
$('hoff').onclick = () => { hint = null; };
render(); sync(); setMode('edit'); requestAnimationFrame(frame);
