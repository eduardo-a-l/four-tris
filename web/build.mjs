import { build } from 'esbuild';
import { mkdirSync, writeFileSync } from 'node:fs';
const out = await build({ entryPoints: ['src/ui/main.ts'], bundle: true, write: false, format: 'iife' });
const opts = (list) => list.map(([v, t]) => `<option value="${v}">${t}</option>`).join('');
const pieces = [...'IOTSZJL'].map(p => [p, p]);
mkdirSync('dist', { recursive: true });
writeFileSync('dist/trainer.html', `<!doctype html><meta charset="utf-8"><title>Tetris Practice Trainer</title>
<style>body{background:#111;color:#ddd;font:14px sans-serif;display:flex;flex-wrap:wrap;gap:16px;justify-content:center}
canvas{align-self:flex-start;position:sticky;top:8px;width:auto;height:auto;max-height:95vh;max-width:100%;touch-action:none}aside{width:260px}label{display:block;margin:8px 0}button{margin:2px}</style>
<canvas id="view" width="468" height="598"></canvas><aside><p id="status"></p><button id="mode">Record solution</button><button id="mark">Mark checkpoint</button>
<div id="panel"><label>Paint <select id="color">${opts([['G', 'Garbage'], ...pieces, ['', 'Erase']])}</select></label>
<label>Active <select id="active">${opts([['', 'From queue'], ...pieces])}</select></label>
<label>Hold <select id="hold">${opts([['', 'Empty'], ...pieces])}</select></label>
<label>Queue <input id="queue" size="16"></label>
<button id="undo">Undo</button><button id="redo">Redo</button><button id="clear">Clear board</button>
<p>Drag to paint, right-drag to erase.</p></div>
<div id="hints"><button id="hpiece">Next piece</button><button id="hplace">Next placement</button><button id="hcheck">Next checkpoint</button>
<button id="hsol">Show solution</button><button id="hprev">◀</button><button id="hnext">▶</button><button id="hoff">Hide hint</button></div>
<div id="form"><label>Name <input id="name"></label><label>Description <input id="desc"></label>
<label>Difficulty <select id="difficulty">${opts([1, 2, 3, 4, 5].map(n => [n, n]))}</select></label>
<label>Tags, comma separated <input id="tags"></label>
<label>Validation <select id="validation">${opts([['exact', 'Exact sequence'], ['board', 'Board states']])}</select></label>
<label><input type="checkbox" id="clears"> Checkpoints require the same clear or spin</label>
<button id="save">Save exercise</button><button id="new">New</button></div>
<h3>Exercises</h3><select id="group"></select><button id="add">New group</button><button id="rename">Rename</button><button id="drop">Delete group</button>
<p id="summary"></p><button id="random">Random practice</button><ul id="library"></ul><button id="export">Export</button><label>Import <input type="file" id="import" accept=".json"></label>
<p>←→ move, ↓ soft drop, Space hard drop, ↑/X clockwise, Z/Ctrl counter-clockwise, A 180°, C/Shift hold, R retry, Ctrl+Z / Ctrl+Y undo and redo</p></aside>
<script>${out.outputFiles[0].text.replaceAll('</script', '<\\/script')}</script>`);
