import { createGame, emptyBoard, move, rotate, hold, hardDrop, cellsOf, WIDTH, type State, type Cell, type Board } from '../engine/game.ts';
import { shape, type Piece } from '../engine/pieces.ts';
import { encodeBoard, decodeBoard, toStep, buildCheckpoints, advance, parseExercises, START, type Exercise, type Step, type Progress } from '../exercise/exercise.ts';
import { startAttempt, finishAttempt, describe, pickRandom, NONE, type Group, type Stats } from '../exercise/library.ts';
import { Shifter, HANDLING } from './handling.ts';

interface Setup { board: Board; active: Piece | ''; hold: Piece | ''; queue: string }
const KEY = 'trainer-setup-v1';
const ROWS = 23, S = 30, LEFT = 4;
const softMs = () => 1000 / (HANDLING.sdf * 1.2);
const COLORS: Record<string, string> = { I: '#31c7a0', O: '#d8b732', T: '#a5489c', S: '#83b332', Z: '#d0444f', J: '#5465c4', L: '#d98232', G: '#b4b7c6' };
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
let attempt = { started: false, done: false, assisted: false, at: 0, end: 0 };
let hint: { text: string; cells?: number[]; color?: string; outline?: string[]; board?: string[] } | null = null, shown = 0;
const group = () => groups.find(x => x.id === selected);
const members = () => library.filter(e => !group() || group()!.ids.includes(e.id));
const saveGroups = () => { write('trainer-groups-v1', groups); render(); };
function practise(e?: Exercise) { if (!e) return alert('No exercises here yet.'); current = e; setMode('practice'); }
function count(p: Progress | null) {
  if (mode !== 'practice' || attempt.done) return;
  const id = current!.id;
  if (!attempt.started) { attempt.started = true; stats[id] = startAttempt(stats[id] ?? NONE); }
  if (p && p.status !== 'playing') { attempt.done = true; attempt.end = performance.now(); stats[id] = finishAttempt(stats[id], p.status === 'solved', performance.now() - attempt.at, attempt.assisted); }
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
  attempt = { started: false, done: false, assisted: false, at: performance.now(), end: 0 };
  document.body.dataset.mode = next;
  view(next === 'practice' ? 'practice' : 'editor'); $('cplist').hidden = true; $('cptoggle').textContent = 'Show';
  $('hints').hidden = mode !== 'practice';
  $('panel').hidden = !editing;
  $('mark').hidden = mode !== 'record';
  $('record').textContent = mode === 'record' ? 'Cancel recording' : 'Record solution';
  render();
}
function status() {
  if (mode === 'record') return `Recording: ${steps.length} pieces, ${marks.length} checkpoints marked`;
  if (mode === 'edit') return document.body.dataset.view === 'practice' ? 'Pick an exercise on the left.' : '';
  if (progress.status !== 'playing') return progress.status === 'solved' ? `Solved “${current!.name}”!` : `${progress.reason}. R retries.`;
  return `Checkpoint ${progress.checkpoint + 1} of ${current!.checkpoints.length}`;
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
function view(name: string) {
  document.body.dataset.view = name;
  document.querySelectorAll('[data-go]').forEach(b => b.classList.toggle('on', (b as HTMLElement).dataset.go === name));
}
const el = (tag: string, text = '', cls = '') => { const n = document.createElement(tag); n.textContent = text; n.className = cls; return n; };
const button = (text: string, run: () => void, cls = '') => { const b = el('button', text, cls); b.onclick = run; return b; };
const closed = new Set<string>();
const level = (n: number) => ['Very easy', 'Easy', 'Medium', 'Hard', 'Very hard'][n - 1] ?? 'Medium';
function validation(e: Exercise) {
  const box = el('div', '', 'box');
  box.append(el('small', 'Validation'), e.mode === 'exact' ? 'Exact sequence' : 'Board states');
  return box;
}
function remove(e: Exercise) {
  if (!confirm(`Delete “${e.name}”?`)) return;
  current = null; delete stats[e.id]; write('trainer-stats-v1', stats);
  for (const x of groups) x.ids = x.ids.filter(i => i !== e.id);
  write('trainer-groups-v1', groups); store(library.filter(x => x.id !== e.id)); setMode('edit');
}
function render() {
  const query = val('search').toLowerCase();
  $('library').replaceChildren(...[{ id: '', name: 'All exercises', ids: library.map(e => e.id) }, ...groups].map(g => {
    const d = el('details') as HTMLDetailsElement, head = el('summary', g.name);
    const list = library.filter(e => g.ids.includes(e.id));
    head.append(el('span', String(list.length)));
    d.open = !closed.has(g.id);
    head.onclick = () => { selected = g.id; if (d.open) closed.add(g.id); else closed.delete(g.id); };
    d.append(head, ...list.filter(e => `${e.name} ${e.tags}`.toLowerCase().includes(query)).map(e => {
      const st = stats[e.id];
      const row = button('', () => { selected = g.id; practise(e); }, e.id === current?.id ? 'ex on' : 'ex');
      row.append(el('i', '', st?.solved ? 'dot solved' : st?.attempts ? 'dot tried' : 'dot'), e.name);
      return row;
    }));
    if (g.id) d.append(
      button('Rename', () => { const n = prompt('New name', g.name)?.trim(); if (n) { g.name = n; saveGroups(); } }),
      button('Delete group', () => { if (confirm(`Delete group “${g.name}”? Its exercises are kept.`)) { groups = groups.filter(x => x.id !== g.id); selected = ''; saveGroups(); } }));
    return d;
  }));
  const e = current, i = members().findIndex(x => x.id === e?.id);
  $('crumb').textContent = mode === 'practice' ? `${group()?.name ?? 'All exercises'} › ${e!.name}` : e ? `Editing ${e.name}` : 'New exercise';
  $('position').textContent = `${i + 1} / ${members().length}`;
  $('info').replaceChildren();
  if (e) {
    const tags = el('div');
    tags.append(el('span', level(e.difficulty), `tag l${e.difficulty}`), ...e.tags.map(t => el('span', t, 'tag')));
    const st = stats[e.id];
    const actions = el('p', '', 'row');
    actions.append(button('Edit', () => load(e)), button('Delete', () => remove(e)));
    $('info').append(el('h2', e.name), tags, el('p', e.description), validation(e),
      el('p', describe([st]) + (st?.bestMs ? `, best ${(st.bestMs / 1000).toFixed(1)}s` : '')), ...groups.map(g => {
        const label = el('label'), box = document.createElement('input');
        box.type = 'checkbox'; box.checked = g.ids.includes(e.id);
        box.onchange = () => { g.ids = box.checked ? [...g.ids, e.id] : g.ids.filter(x => x !== e.id); saveGroups(); };
        label.append(box, ` In ${g.name}`); return label;
      }), actions);
  } else $('info').append(el('p', 'No exercise selected.'));
  const total = (k: 'attempts' | 'solved' | 'mistakes') => library.reduce((n, x) => n + (stats[x.id]?.[k] ?? 0), 0);
  const rate = total('attempts') ? `${Math.round(100 * total('solved') / total('attempts'))}%` : '–';
  $('tiles').replaceChildren(...[['Attempts', total('attempts')], ['Solved', total('solved')], ['Completion', rate], ['Mistakes', total('mistakes')]].map(([name, v]) => {
    const tile = el('div', '', 'box'); tile.append(el('small', String(name)), el('strong', String(v))); return tile;
  }));
  const table = [['Exercise', 'Results', 'Best'], ...library.map(x => [x.name, describe([stats[x.id]]), stats[x.id]?.bestMs ? `${(stats[x.id].bestMs! / 1000).toFixed(1)}s` : ''])];
  $('statsTable').replaceChildren(...table.map((r, n) => { const tr = el('tr'); tr.append(...r.map(c => el(n ? 'td' : 'th', c))); return tr; }));
}
let cpKey = '';
function checkpoints() {
  const on = mode === 'practice', list = on ? current!.checkpoints : [];
  const key = on ? `${current!.id} ${progress.checkpoint} ${attempt.at}` : '';
  if (key === cpKey) return;
  cpKey = key;
  $('cptitle').textContent = `Checkpoints (${on ? progress.checkpoint : 0}/${list.length})`;
  let total = 0;
  $('cplist').replaceChildren(...[null, ...list].map((c, n) => {
    total += c?.pieces ?? 0;
    const row = el('div', '', n === progress.checkpoint ? 'cp on' : 'cp'), thumb = document.createElement('canvas');
    thumb.width = 60; thumb.height = 48;
    const t = thumb.getContext('2d')!, rows = c ? c.board : current?.setup.board ?? [];
    rows.slice(0, 8).forEach((r, y) => [...r].forEach((v, x) => { if (v !== '.') { t.fillStyle = COLORS[v] ?? COLORS.G; t.fillRect(x * 6, 42 - y * 6, 5, 5); } }));
    row.append(el('b', String(n)), el('span', c ? `After ${total} placement${total > 1 ? 's' : ''}` : 'Start'), thumb);
    return row;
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
  ArrowDown: () => { soft = true; softDebt = softMs(); },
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
  const v = document.body.dataset.view;
  if (v !== 'practice' && v !== 'editor') return;
  if (['INPUT', 'SELECT', 'TEXTAREA'].includes((e.target as HTMLElement).tagName)) return;
  if ((e.ctrlKey || e.metaKey) && (e.code === 'KeyZ' || e.code === 'KeyY')) {
    e.preventDefault();
    return e.code === 'KeyY' || e.shiftKey ? step(future, past) : step(past, future);
  }
  const shortcut = { KeyG: 'randomGroup', KeyF: 'random' }[e.code];
  if (shortcut && v === 'practice' && !e.ctrlKey && !e.metaKey && !e.altKey) {
    e.preventDefault();
    if (!e.repeat) { shifter.clear(); soft = false; $(shortcut).click(); }
    return;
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
  if (!editing || document.body.dataset.view !== 'editor') return;
  record();
  painting = e.button === 2 ? null : (($<HTMLSelectElement>('color').value || null) as Cell);
  paint(e);
};
canvas.onpointermove = paint;
addEventListener('pointerup', () => { painting = undefined; });
canvas.oncontextmenu = e => e.preventDefault();

$('record').onclick = () => setMode(mode === 'record' ? 'edit' : 'record');
$('retry').onclick = () => setMode(mode);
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

function square(col: number, row: number, color: string, alpha = 1, size = S) {
  g.globalAlpha = alpha; g.fillStyle = color; g.beginPath();
  g.roundRect(col * S + 1, row * S + 1, size - 2, size - 2, 3); g.fill(); g.globalAlpha = 1;
}
function panel(x: number, title: string, height: number, top = 3 * S) {
  g.fillStyle = '#101125'; g.strokeStyle = '#3a3c68'; g.lineWidth = 1.5;
  g.beginPath(); g.roundRect(x, top, LEFT * S - 14, height, 10); g.fill(); g.stroke();
  g.fillStyle = '#ecebff'; g.font = '600 15px system-ui'; g.textAlign = 'center';
  g.fillText(title, x + (LEFT * S - 14) / 2, top + 24);
}
function mini(p: Piece, center: number, top: number) {
  const cells = shape(p, 0), xs = cells.map(c => c[0]), ys = cells.map(c => c[1]), m = 22;
  const left = center - (Math.min(...xs) + Math.max(...xs) + 1) * m / 2;
  for (const [x, y] of cells) square((left + x * m) / S, (top + (Math.max(...ys) - y) * m) / S, COLORS[p], 1, m);
}
let counter: [string, string][] = [];
function draw() {
  g.clearRect(0, 0, canvas.width, canvas.height);
  for (let y = 0; y < ROWS; y++) for (let x = 0; x < WIDTH; x++) {
    const c = hint?.board ? (/[#IOTSZJLG]/.test(hint.board[y]?.[x] ?? '.') ? 'G' : null) : game.board[y][x];
    if (y < 20) { g.fillStyle = '#0e0f22'; g.fillRect((LEFT + x) * S, (ROWS - 1 - y) * S, S, S); g.strokeStyle = '#242648'; g.lineWidth = 1; g.strokeRect((LEFT + x) * S, (ROWS - 1 - y) * S, S, S); }
    if (c) square(LEFT + x, ROWS - 1 - y, COLORS[c]);
  }
  g.strokeStyle = '#7b5cf0'; g.lineWidth = 3; g.strokeRect(LEFT * S - 1, 3 * S - 1, WIDTH * S + 2, 20 * S - 1);
  if (game.active && !hint?.board) {
    let ghost = game;
    for (let n = move(ghost, 0, -1); n !== ghost; n = move(ghost, 0, -1)) ghost = n;
    for (const [s, a] of [[ghost, 0.3], [game, 1]] as const)
      for (const [x, y] of cellsOf(s.active!)) if (y < ROWS) square(LEFT + x, ROWS - 1 - y, COLORS[s.active!.piece], a);
  }
  const outline = (x: number, y: number, color: string) => { g.strokeStyle = color; g.lineWidth = 3; g.strokeRect((LEFT + x) * S + 3, (ROWS - 1 - y) * S + 3, S - 6, S - 6); };
  for (const i of hint?.cells ?? []) outline(i % WIDTH, Math.floor(i / WIDTH), hint!.color!);
  hint?.outline?.forEach((r, y) => [...r].forEach((c, x) => { if (c !== '.') outline(x, y, '#fff'); }));
  const right = (LEFT + WIDTH) * S + 12, half = (LEFT * S - 14) / 2;
  panel(2, 'Hold', 130); panel(right, 'Next', 390);
  if (game.hold) mini(game.hold, 2 + half, 3 * S + 52);
  game.queue.slice(0, 5).forEach((p, i) => mini(p, right + half, 3 * S + 50 + i * 68));
  if (counter.length) {
    panel(right, '', 130, 17 * S);
    counter.forEach(([label, value], i) => {
      g.fillStyle = '#9c9cc4'; g.font = '12px system-ui'; g.fillText(label, right + half, 17 * S + 28 + i * 54);
      g.fillStyle = '#ecebff'; g.font = '600 20px system-ui'; g.fillText(value, right + half, 17 * S + 52 + i * 54);
    });
  }
  if (game.toppedOut) { g.fillStyle = '#ff7b8a'; g.fillText('Topped out', 2 + half, 9 * S); }
}
function frame(now: number) {
  const dt = now - last; last = now;
  if (!editing) {
    const n = shifter.tick(dt);
    for (let i = 0; i < Math.abs(n); i++) game = move(game, Math.sign(n), 0);
    if (soft) for (softDebt += dt; softDebt >= softMs(); softDebt -= softMs()) game = move(game, 0, -1);
  }
  $('status').textContent = status(); $('hinttext').textContent = hint?.text ?? '';
  const secs = mode === 'practice' ? ((attempt.end || now) - attempt.at) / 1000 : 0;
  counter = mode === 'practice' ? [['Pieces', String(progress.placed)], ['Time', `${secs.toFixed(2)}s`]] : [];
  checkpoints();
  $('hprev').hidden = $('hnext').hidden = !hint?.board; $('hoff').hidden = !hint; draw(); requestAnimationFrame(frame);
}
document.querySelectorAll<HTMLElement>('[data-go]').forEach(b => b.onclick = () => {
  const go = b.dataset.go!;
  if (go === 'practice' && current && mode !== 'practice') practise(current);
  else if (go === 'editor' && mode === 'practice') load(current!);
  else view(go);
});
$('add').onclick = () => { const name = prompt('Group name')?.trim(); if (name) { selected = Date.now().toString(36); groups.push({ id: selected, name, ids: [] }); saveGroups(); } };
$('search').oninput = () => render();
$('random').onclick = () => { selected = ''; practise(pickRandom(library, current?.id)); };
$('randomGroup').onclick = () => practise(pickRandom(members(), current?.id));
const turn = (d: number) => { const m = members(); if (m.length) practise(m[(m.findIndex(x => x.id === current?.id) + d + m.length) % m.length]); };
$('prev').onclick = () => turn(-1);
$('nextex').onclick = () => turn(1);
$('cptoggle').onclick = () => {
  const show = $('cplist').hidden;
  $('cplist').hidden = !show; $('cptoggle').textContent = show ? 'Hide' : 'Show';
  if (show && !attempt.done) attempt.assisted = true;
};
const opts = (id: string, list: [string, string][]) => $(id).append(...list.map(([v, t]) => new Option(t, v)));
const all: [string, string][] = [...'IOTSZJL'].map(p => [p, p]);
opts('color', [['G', 'Garbage'], ...all, ['', 'Erase']]); opts('active', [['', 'From queue'], ...all]); opts('hold', [['', 'Empty'], ...all]);
opts('difficulty', [1, 2, 3, 4, 5].map(n => [String(n), level(n)]));
$('palette').append(...['G', ...'IOTSZJL', ''].map(v => {
  const b = button(v ? '' : '✕', () => {
    $<HTMLSelectElement>('color').value = v;
    for (const other of $('palette').children) other.classList.toggle('on', other === b);
  }, v === 'G' ? 'on' : '');
  b.title = v === 'G' ? 'Garbage' : v || 'Erase';
  if (v) b.style.background = COLORS[v];
  return b;
}));
Object.assign(HANDLING, read('trainer-handling-v1', {}));
for (const k of ['das', 'arr', 'sdf'] as const) {
  const input = $<HTMLInputElement>(k);
  input.value = String(Math.round(HANDLING[k]));
  input.onchange = () => { HANDLING[k] = Math.max(k === 'sdf' ? 1 : 0, Number(input.value) || 0); input.value = String(HANDLING[k]); write('trainer-handling-v1', HANDLING); };
}
$('hpiece').onclick = () => assist({ text: `Recorded next piece: ${current!.solution[progress.placed]?.piece ?? 'none'}` });
$('hplace').onclick = nextPlacement;
$('hcheck').onclick = () => assist({ text: 'Next checkpoint: outlined cells must be filled, all others empty', outline: current!.checkpoints[progress.checkpoint]?.board ?? [] });
$('hsol').onclick = () => solutionStep(0);
$('hprev').onclick = () => hint?.board && solutionStep(shown - 1);
$('hnext').onclick = () => hint?.board && solutionStep(shown + 1);
$('hoff').onclick = () => { hint = null; };
sync(); setMode('edit'); view('practice'); requestAnimationFrame(frame);
