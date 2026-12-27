// Bundles src/ into one self-contained file: dist/index.html. Add --serve to rebuild on each page load.
import { build } from 'esbuild';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { createServer } from 'node:http';
async function make() {
  const glb = await readFile('assets/player.glb').then(b => b.toString('base64'), () => ''); // optional car model
  const out = await build({ entryPoints: ['src/boot.js'], bundle: true, define: { PLAYER_GLB: JSON.stringify(glb) }, minify: true, format: 'esm', target: 'es2022', write: false, legalComments: 'inline' });
  const js = out.outputFiles[0].text.replaceAll('</script', '<\\/script');
  const css = await readFile('src/fonts.css', 'utf8');
  const page = (await readFile('src/index.html', 'utf8')).replace('/*FONTS*/', () => css).replace('/*GAME*/', () => js);
  await mkdir('dist', { recursive: true }); await writeFile('dist/index.html', page); return page;
}
if (process.argv.includes('--serve')) createServer(async (q, r) => { try { const p = await make(); r.setHeader('content-type', 'text/html'); r.end(p); } catch (e) { r.end(String(e)); } }).listen(5173, () => console.log('http://localhost:5173'));
else console.log(`dist/index.html ${((await make()).length / 1024).toFixed(0)} KB`);
