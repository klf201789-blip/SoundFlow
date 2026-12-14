import * as esbuild from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';

const outdir = path.resolve('dist-electron');
fs.mkdirSync(outdir, { recursive: true });

await Promise.all([
  esbuild.build({
    entryPoints: ['electron/main.ts'],
    bundle: true,
    platform: 'node',
    target: 'node20',
    format: 'cjs',
    outfile: path.join(outdir, 'main.cjs'),
    external: ['electron'],
    sourcemap: false,
  }),
  esbuild.build({
    entryPoints: ['electron/preload.ts'],
    bundle: true,
    platform: 'node',
    target: 'node20',
    format: 'cjs',
    outfile: path.join(outdir, 'preload.cjs'),
    external: ['electron'],
    sourcemap: false,
  }),
]);

// Copy sql.js WASM binary next to main.cjs so the packaged app needs zero node_modules
const wasmSrc = path.resolve('node_modules/sql.js/dist/sql-wasm.wasm');
const wasmDest = path.join(outdir, 'sql-wasm.wasm');
if (fs.existsSync(wasmSrc)) {
  fs.copyFileSync(wasmSrc, wasmDest);
}

console.log('Electron main, preload & sql-wasm copied successfully.');
