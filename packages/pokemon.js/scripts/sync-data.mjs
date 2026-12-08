#!/usr/bin/env node
/**
 * Refresh the vendored Pokémon Showdown data snapshot from a Showdown checkout.
 *
 *   npm run sync-data -- "E:\Humza\Programming\Pokemon\Pokemon_Trainer_Tournament_Simulator\pokemon-showdown"
 *
 * Any fork of smogon/pokemon-showdown works (the default snapshot comes from
 * cRz-Shadows/pokemon-showdown, the fork used by the Pokémon Trainer Tournament Simulator).
 * Then run `npm run data` to regenerate src/generated.
 */
import { cp, mkdir, access, readFile, writeFile } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const src = process.argv[2] || process.env.SHOWDOWN_PATH;
if (!src) {
  console.error('Usage: npm run sync-data -- <path to a pokemon-showdown checkout>');
  process.exit(1);
}
const dest = join(dirname(fileURLToPath(import.meta.url)), '..', 'vendor', 'showdown');
const files = [
  'pokedex.ts', 'moves.ts', 'abilities.ts', 'items.ts', 'natures.ts', 'typechart.ts', 'learnsets.ts',
  'formats-data.ts', 'aliases.ts', 'random-sets.json',
  'text/pokedex.ts', 'text/moves.ts', 'text/abilities.ts', 'text/items.ts',
];
await mkdir(join(dest, 'data', 'text'), { recursive: true });
for (const f of files) {
  const from = join(src, 'data', f);
  await access(from);
  await cp(from, join(dest, 'data', f));
  console.log('copied', f);
}
await cp(join(src, 'LICENSE'), join(dest, 'LICENSE'));

const revision = process.env.SHOWDOWN_REVISION?.trim();
if (revision) {
  const readmePath = join(dest, 'README.md');
  const readme = await readFile(readmePath, 'utf8');
  const next = readme.replace(/\(commit `[^`]+`\)/, `(commit \`${revision}\`)`);
  if (next === readme) {
    console.warn('vendor/showdown/README.md has no `(commit `...`)` marker; left it unchanged');
  } else {
    await writeFile(readmePath, next);
  }
  await writeFile(
    join(dest, 'SOURCE'),
    `repository: https://github.com/cRz-Shadows/pokemon-showdown\nrevision: ${revision}\n`,
  );
  console.log('recorded revision', revision);
}

console.log('Done. Now run: npm run data');
