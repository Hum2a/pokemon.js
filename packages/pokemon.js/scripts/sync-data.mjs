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
import { execFileSync } from 'node:child_process';
import { cp, mkdir, access, readFile, writeFile } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

/** https://github.com/owner/repo for this checkout, or SHOWDOWN_REPOSITORY when set. Credentials are never kept. */
function sourceRepository(dir) {
  const explicit = process.env.SHOWDOWN_REPOSITORY?.trim();
  const raw = explicit || readOrigin(dir);
  if (!raw) return '';
  const ssh = raw.match(/^git@github\.com:(.+?)(?:\.git)?$/);
  if (ssh) return `https://github.com/${ssh[1].replace(/\.git$/, '')}`;
  const https = raw.match(/^https?:\/\/(?:[^@/]+@)?github\.com\/(.+?)(?:\.git)?\/?$/);
  if (https) return `https://github.com/${https[1].replace(/\.git$/, '')}`;
  return raw.replace(/^(https?:\/\/)[^@/]+@/i, '$1').replace(/\.git$/, '').replace(/\/$/, '');
}

function readOrigin(dir) {
  try {
    return execFileSync('git', ['remote', 'get-url', 'origin'], { cwd: dir, encoding: 'utf8' }).trim();
  } catch {
    return '';
  }
}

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
  const repository = sourceRepository(src);
  if (!repository) {
    console.error('Could not tell which repository this checkout came from. Set SHOWDOWN_REPOSITORY to its URL.');
    process.exit(1);
  }
  const readmePath = join(dest, 'README.md');
  let readme = await readFile(readmePath, 'utf8');
  const withCommit = readme.replace(/\(commit `[^`]+`\)/, `(commit \`${revision}\`)`);
  if (withCommit === readme) console.warn('vendor/showdown/README.md has no `(commit `...`)` marker; left the commit line unchanged');
  readme = withCommit;
  if (repository.startsWith('https://github.com/')) {
    const slug = repository.slice('https://github.com/'.length);
    readme = readme.replace(/\[[^\]]*\]\(https:\/\/github\.com\/[^)]+\)/, `[${slug}](${repository})`);
  }
  await writeFile(readmePath, readme);
  await writeFile(join(dest, 'SOURCE'), `repository: ${repository}\nrevision: ${revision}\n`);
  console.log('recorded', repository, revision);
}

console.log('Done. Now run: npm run data');
