/**
 * What a Pokémon Showdown checkout must contain before sync-data.mjs copies it.
 *
 * Checked up front, all at once, so an upstream rename or format change fails
 * loudly with every problem listed, and nothing is half-copied into vendor/.
 */
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

/** data/ file (relative to the checkout's data/ directory) → the export build-data.mjs needs from it. */
export const SNAPSHOT_FILES = {
  'pokedex.ts': 'Pokedex',
  'moves.ts': 'Moves',
  'abilities.ts': 'Abilities',
  'items.ts': 'Items',
  'natures.ts': 'Natures',
  'typechart.ts': 'TypeChart',
  'learnsets.ts': 'Learnsets',
  'formats-data.ts': 'FormatsData',
  'aliases.ts': 'Aliases',
  'random-sets.json': null,
  'text/pokedex.ts': 'PokedexText',
  'text/moves.ts': 'MovesText',
  'text/abilities.ts': 'AbilitiesText',
  'text/items.ts': 'ItemsText',
};

/**
 * Problems with a checkout at `dir`, as human-readable strings. Empty means it is safe to copy.
 * @param {string} dir path to a pokemon-showdown checkout (the folder that holds data/ and LICENSE)
 * @returns {Promise<string[]>}
 */
export async function validateSnapshot(dir) {
  const problems = [];
  for (const [file, exportName] of Object.entries(SNAPSHOT_FILES)) {
    const path = join(dir, 'data', file);
    let text;
    try {
      text = await readFile(path, 'utf8');
    } catch {
      problems.push(`data/${file} is missing`);
      continue;
    }
    if (exportName === null) {
      let parsed;
      try {
        parsed = JSON.parse(text);
      } catch (err) {
        problems.push(`data/${file} is not valid JSON (${err.message})`);
        continue;
      }
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed) || Object.keys(parsed).length === 0) {
        problems.push(`data/${file} should be a non-empty JSON object keyed by species`);
      }
    } else if (!new RegExp(`^export const ${exportName}\\b`, 'm').test(text)) {
      problems.push(`data/${file} no longer has \`export const ${exportName}\` (upstream format changed?)`);
    }
  }
  try {
    await readFile(join(dir, 'LICENSE'), 'utf8');
  } catch {
    problems.push('LICENSE is missing');
  }
  return problems;
}
