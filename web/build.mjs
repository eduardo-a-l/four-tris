import { build } from 'esbuild';
import { mkdirSync, writeFileSync } from 'node:fs';
const out = await build({ entryPoints: ['src/ui/main.ts'], bundle: true, write: false, format: 'iife' });
const opts = (list) => list.map(([v, t]) => `<option value="${v}">${t}</option>`).join('');
const pieces = [...'IOTSZJL'].map(p => [p, p]);
mkdirSync('dist', { recursive: true });
writeFileSync('dist/trainer.html', `<!doctype html><meta charset="utf-8"><title>Tetris Practice Trainer</title>
<style>body{background:#111;color:#ddd;font:14px sans-serif;display:flex;flex-wrap:wrap;gap:16px;justify-content:center}
canvas{max-height:95vh;max-width:100%;touch-action:none}aside{width:220px}label{display:block;margin:8px 0}button{margin:2px}</style>
<canvas id="view" width="468" height="598"></canvas><aside><button id="mode">Play</button>
<div id="panel"><label>Paint <select id="color">${opts([['G', 'Garbage'], ...pieces, ['', 'Erase']])}</select></label>
<label>Active <select id="active">${opts([['', 'From queue'], ...pieces])}</select></label>
<label>Hold <select id="hold">${opts([['', 'Empty'], ...pieces])}</select></label>
<label>Queue <input id="queue" size="16"></label>
<button id="undo">Undo</button><button id="redo">Redo</button><button id="clear">Clear board</button>
<p>Drag to paint, right-drag to erase.</p></div>
<p>←→ move, ↓ soft drop, Space hard drop, ↑/X clockwise, Z/Ctrl counter-clockwise, A 180°, C/Shift hold, R retry, Ctrl+Z / Ctrl+Y undo and redo</p></aside>
<script>${out.outputFiles[0].text.replaceAll('</script', '<\\/script')}</script>`);
