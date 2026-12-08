#!/usr/bin/env node
/**
 * Tree-shaken bundle budget for `import { pikachu } from '@hum2a/pokemon.js'`.
 * The Pokédex is one generated module with pure exports, so a bundler should
 * keep a single species and drop the rest. CI fails if that gzip size regresses.
 */
import { build } from 'esbuild';
import { gzipSync } from 'node:zlib';
import { access } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const generated = join(root, 'src', 'generated', 'pokemon.ts');
try {
  await access(generated);
} catch {
  console.error('Missing generated data. Run `npm run data` before `npm run size`.');
  process.exit(1);
}

/**
 * Budgets for a minified `pikachu`-only bundle.
 * Measured at 5.78 kB minified / 1.87 kB gzip. Headroom covers a fatter species
 * object after a data refresh; a broken tree-shake (the whole dex) still fails.
 */
const PIKACHU_MIN_LIMIT = 8 * 1024;
const PIKACHU_GZIP_LIMIT = 3 * 1024;

const entry = `
  import { pikachu } from './src/index.ts';
  console.log(pikachu.num, pikachu.types.join('/'));
`;

const result = await build({
  stdin: {
    contents: entry,
    resolveDir: root,
    sourcefile: 'size-entry.ts',
    loader: 'ts',
  },
  bundle: true,
  format: 'esm',
  write: false,
  minify: true,
  platform: 'neutral',
  target: 'es2022',
  legalComments: 'none',
  external: ['@pkmn/sim', '@smogon/calc'],
});

const js = result.outputFiles[0].text;
const minified = Buffer.byteLength(js);
const gzip = gzipSync(Buffer.from(js)).length;
const kb = (n) => `${(n / 1024).toFixed(2)} kB`;

console.log(
  `pikachu import: ${kb(minified)} minified (limit ${kb(PIKACHU_MIN_LIMIT)}), ${kb(gzip)} gzip (limit ${kb(PIKACHU_GZIP_LIMIT)})`,
);

const leaked = ['@pkmn/sim', '@smogon/calc'].filter((spec) => js.includes(spec));
if (leaked.length) {
  console.error(`The pikachu bundle pulled in ${leaked.join(', ')}. Those belong on the calc and battle entry points only.`);
  process.exit(1);
}

if (minified > PIKACHU_MIN_LIMIT || gzip > PIKACHU_GZIP_LIMIT) {
  console.error(
    `Size check failed: pikachu is ${minified} B minified / ${gzip} B gzip (limits ${PIKACHU_MIN_LIMIT} / ${PIKACHU_GZIP_LIMIT}).`,
  );
  process.exit(1);
}
