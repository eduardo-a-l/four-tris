import { build } from 'esbuild';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
const out = await build({ entryPoints: ['src/ui/main.ts'], bundle: true, write: false, format: 'iife' });
const js = out.outputFiles[0].text.replaceAll('</script', '<\\/script');
mkdirSync('dist', { recursive: true });
writeFileSync('dist/trainer.html', readFileSync('src/ui/page.html', 'utf8').replace('/*APP*/', () => js));
