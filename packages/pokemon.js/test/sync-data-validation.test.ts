import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { SNAPSHOT_FILES, validateSnapshot } from '../scripts/showdown-snapshot.mjs';

/** A minimal stand-in for a pokemon-showdown checkout: one tiny entry per file. */
async function writeFixture(dir: string) {
  for (const [file, exportName] of Object.entries(SNAPSHOT_FILES)) {
    const path = join(dir, 'data', file);
    await mkdir(dirname(path), { recursive: true });
    const body =
      exportName === null
        ? JSON.stringify({ venusaur: { level: 84, sets: [] } })
        : `export const ${exportName}: {[k: string]: any} = {\n\tbulbasaur: {},\n};\n`;
    await writeFile(path, body);
  }
  await writeFile(join(dir, 'LICENSE'), 'MIT\n');
}

describe('validateSnapshot (sync-data guard)', () => {
  let dir: string;

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'showdown-fixture-'));
    await writeFixture(dir);
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it('accepts a complete checkout', async () => {
    expect(await validateSnapshot(dir)).toEqual([]);
  });

  it('reports every missing file, not just the first', async () => {
    await rm(join(dir, 'data', 'moves.ts'));
    await rm(join(dir, 'data', 'text', 'items.ts'));
    await rm(join(dir, 'LICENSE'));
    expect(await validateSnapshot(dir)).toEqual([
      'data/moves.ts is missing',
      'data/text/items.ts is missing',
      'LICENSE is missing',
    ]);
  });

  it('fails loudly when an upstream file renames its export', async () => {
    await writeFile(join(dir, 'data', 'pokedex.ts'), 'export const SpeciesData = {};\n');
    const problems = await validateSnapshot(dir);
    expect(problems).toHaveLength(1);
    expect(problems[0]).toMatch(/data\/pokedex\.ts no longer has `export const Pokedex`/);
  });

  it('does not accept a longer export name that merely starts with the expected one', async () => {
    await writeFile(join(dir, 'data', 'moves.ts'), 'export const MovesLegacy = {};\n');
    expect(await validateSnapshot(dir)).toEqual([
      'data/moves.ts no longer has `export const Moves` (upstream format changed?)',
    ]);
  });

  it('rejects random-sets.json that is not a non-empty object', async () => {
    const path = join(dir, 'data', 'random-sets.json');
    await writeFile(path, '{ truncated');
    expect((await validateSnapshot(dir))[0]).toMatch(/random-sets\.json is not valid JSON/);
    await writeFile(path, '[]');
    expect(await validateSnapshot(dir)).toEqual([
      'data/random-sets.json should be a non-empty JSON object keyed by species',
    ]);
  });
});
