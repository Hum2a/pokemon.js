#!/usr/bin/env node
/**
 * Compiles the vendored Pokémon Showdown data (vendor/showdown/data, MIT) into
 * compact, typed modules under src/generated. Run `npm run sync-data -- <path>`
 * first to refresh the vendored snapshot from a Showdown checkout.
 */
import { transform } from 'esbuild';
import { mkdir, readFile, writeFile, rm, mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dataDir = join(root, 'vendor/showdown/data');
const outDir = join(root, 'src/generated');
const tmp = await mkdtemp(join(tmpdir(), 'pokemonjs-'));

async function load(rel, exportName) {
  const src = await readFile(join(dataDir, rel), 'utf8');
  const { code } = await transform(src, { loader: 'ts', format: 'esm' });
  const file = join(tmp, rel.replace(/[\\/]/g, '_').replace(/\.ts$/, '.mjs'));
  await writeFile(file, code);
  const mod = await import(pathToFileURL(file).href);
  return mod[exportName];
}

const toID = (s) => ('' + s).toLowerCase().replace(/[^a-z0-9]+/g, '');
const clean = (o) => {
  for (const k of Object.keys(o)) if (o[k] === undefined || o[k] === null || (Array.isArray(o[k]) && !o[k].length)) delete o[k];
  return o;
};

const [Pokedex, PokedexText, FormatsData, Moves, MovesText, Abilities, AbilitiesText, Items, ItemsText, Natures, TypeChart, Learnsets, Aliases] =
  await Promise.all([
    load('pokedex.ts', 'Pokedex'),
    load('text/pokedex.ts', 'PokedexText'),
    load('formats-data.ts', 'FormatsData'),
    load('moves.ts', 'Moves'),
    load('text/moves.ts', 'MovesText'),
    load('abilities.ts', 'Abilities'),
    load('text/abilities.ts', 'AbilitiesText'),
    load('items.ts', 'Items'),
    load('text/items.ts', 'ItemsText'),
    load('natures.ts', 'Natures'),
    load('typechart.ts', 'TypeChart'),
    load('learnsets.ts', 'Learnsets'),
    load('aliases.ts', 'Aliases'),
  ]);
const randomSets = JSON.parse(await readFile(join(dataDir, 'random-sets.json'), 'utf8'));

await rm(outDir, { recursive: true, force: true });
await mkdir(join(outDir, 'learnsets'), { recursive: true });

// ---------- types ----------
const typechart = {};
for (const [id, t] of Object.entries(TypeChart)) {
  if (t.isNonstandard) continue; // drops ??? and Stellar handled below
  typechart[id[0].toUpperCase() + id.slice(1)] = Object.fromEntries(
    Object.entries(t.damageTaken).filter(([k]) => /^[A-Z]/.test(k) && k !== 'Stellar'),
  );
}

// ---------- species ----------
function genOf(s) {
  const f = s.forme || '';
  if (/^(Mega|Primal)/.test(f) || s.isPrimal) return 6;
  if (/Gmax/.test(f)) return 8;
  if (/Alola/.test(f)) return 7;
  if (/Galar|Hisui/.test(f)) return 8;
  if (/Paldea/.test(f)) return 9;
  const n = s.num;
  return n > 905 ? 9 : n > 809 ? 8 : n > 721 ? 7 : n > 649 ? 6 : n > 493 ? 5 : n > 386 ? 4 : n > 251 ? 3 : n > 151 ? 2 : 1;
}

function exportName(name) {
  const words = name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[’'.]/g, '')
    .replace(/%/g, '')
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean);
  let id = words.map((w, i) => (i === 0 ? w[0].toLowerCase() + w.slice(1) : w[0].toUpperCase() + w.slice(1))).join('');
  id = id.replace(/^[A-Z]+(?=[a-z]|$)/, (m) => m.toLowerCase());
  if (/^[0-9]/.test(id)) id = '_' + id;
  return id;
}

const species = [];
const usedNames = new Set();
for (const [id, raw] of Object.entries(Pokedex)) {
  if (raw.num <= 0) continue; // MissingNo., CAP, Pokéstar
  const fd = FormatsData[id] || {};
  const isNonstandard = raw.isNonstandard ?? fd.isNonstandard ?? null;
  if (isNonstandard === 'CAP' || isNonstandard === 'Custom') continue;
  const name = raw.name;
  const baseSpecies = raw.baseSpecies || name;
  const forme = raw.forme || '';
  let gender = raw.gender || null;
  let genderRatio = raw.genderRatio || null;
  if (!gender && !genderRatio) genderRatio = { M: 0.5, F: 0.5 };
  if (gender) genderRatio = gender === 'M' ? { M: 1, F: 0 } : gender === 'F' ? { M: 0, F: 1 } : null;
  const spriteid = toID(baseSpecies) + (baseSpecies !== name ? '-' + toID(forme) : '');
  let en = exportName(name);
  if (usedNames.has(en)) throw new Error('Duplicate export name ' + en + ' for ' + name);
  usedNames.add(en);
  const sp = clean({
    id,
    num: raw.num,
    name,
    exportName: en,
    baseSpecies,
    forme,
    gen: raw.gen || genOf({ ...raw, forme }),
    types: raw.types,
    baseStats: raw.baseStats,
    abilities: raw.abilities,
    heightm: raw.heightm,
    weightkg: raw.weightkg,
    color: raw.color,
    eggGroups: raw.eggGroups,
    gender: gender || undefined,
    genderRatio,
    prevo: raw.prevo,
    evos: raw.evos,
    evoType: raw.evoType,
    evoLevel: raw.evoLevel,
    evoItem: raw.evoItem,
    evoMove: raw.evoMove,
    evoCondition: raw.evoCondition,
    evoRegion: raw.evoRegion,
    otherFormes: raw.otherFormes,
    cosmeticFormes: raw.cosmeticFormes,
    formeOrder: raw.formeOrder,
    canGigantamax: raw.canGigantamax,
    requiredItem: raw.requiredItem,
    requiredItems: raw.requiredItems,
    requiredAbility: raw.requiredAbility,
    requiredMove: raw.requiredMove,
    changesFrom: raw.changesFrom,
    battleOnly: raw.battleOnly,
    tags: raw.tags,
    tier: fd.tier,
    doublesTier: fd.doublesTier,
    natDexTier: fd.natDexTier,
    isNonstandard: isNonstandard || undefined,
    spriteid,
    canHatch: raw.canHatch,
    cannotDynamax: raw.cannotDynamax,
  });
  sp.genderRatio = genderRatio; // keep explicit null for genderless
  species.push(sp);
}

// inherit legendary/mythical tags from base species for formes
const byName = new Map(species.map((s) => [s.name, s]));
for (const s of species) {
  if (!s.tags && s.baseSpecies !== s.name) {
    const base = byName.get(s.baseSpecies);
    if (base?.tags) s.tags = base.tags;
  }
}

// ---------- moves ----------
const moves = {};
for (const [id, m] of Object.entries(Moves)) {
  if (m.isNonstandard === 'CAP' || m.isNonstandard === 'Custom' || m.num <= 0 && !m.isZ && !m.isMax) continue;
  const t = MovesText[id] || {};
  const sec = m.secondary ?? (m.secondaries && m.secondaries[0]) ?? null;
  moves[id] = clean({
    id,
    num: m.num,
    name: m.name,
    type: m.type,
    category: m.category,
    basePower: m.basePower,
    accuracy: m.accuracy === true ? null : m.accuracy,
    pp: m.pp,
    priority: m.priority,
    target: m.target,
    flags: Object.keys(m.flags || {}).length ? Object.keys(m.flags) : undefined,
    critRatio: m.critRatio,
    multihit: m.multihit,
    drain: m.drain,
    recoil: m.recoil,
    status: m.status,
    volatileStatus: m.volatileStatus,
    boosts: m.boosts,
    secondaryChance: sec && sec.chance ? sec.chance : undefined,
    isZ: m.isZ ? true : undefined,
    isMax: m.isMax ? true : undefined,
    isNonstandard: m.isNonstandard || undefined,
    contestType: m.contestType,
    desc: t.desc || t.shortDesc,
    shortDesc: t.shortDesc || t.desc,
  });
  if (m.accuracy === true) moves[id].accuracy = null; // never misses
}

// ---------- abilities ----------
const abilities = {};
for (const [id, a] of Object.entries(Abilities)) {
  if (a.num <= 0 && id !== 'noability') continue;
  if (a.isNonstandard === 'CAP' || a.isNonstandard === 'Custom') continue;
  const t = AbilitiesText[id] || {};
  abilities[id] = clean({
    id, num: a.num, name: a.name, rating: a.rating,
    flags: Object.keys(a.flags || {}).length ? Object.keys(a.flags) : undefined,
    isNonstandard: a.isNonstandard || undefined,
    desc: t.desc || t.shortDesc, shortDesc: t.shortDesc || t.desc,
  });
}

// ---------- items ----------
const items = {};
for (const [id, it] of Object.entries(Items)) {
  if (it.isNonstandard === 'CAP' || it.isNonstandard === 'Custom' || it.num < 0) continue;
  const t = ItemsText[id] || {};
  items[id] = clean({
    id, num: it.num, name: it.name, gen: it.gen,
    isBerry: it.isBerry || undefined,
    isGem: it.isGem || undefined,
    isPokeball: it.isPokeball || undefined,
    megaStone: it.megaStone, megaEvolves: it.megaEvolves,
    zMove: it.zMove, zMoveType: it.zMoveType,
    itemUser: it.itemUser,
    flingBasePower: it.fling && it.fling.basePower,
    naturalGift: it.naturalGift,
    isNonstandard: it.isNonstandard || undefined,
    desc: t.desc || t.shortDesc, shortDesc: t.shortDesc || t.desc,
  });
}

// ---------- natures ----------
const natures = {};
for (const [id, n] of Object.entries(Natures)) natures[id] = clean({ id, name: n.name, plus: n.plus, minus: n.minus });

// ---------- aliases (pokemon/moves/items/abilities only) ----------
const aliases = {};
for (const [a, target] of Object.entries(Aliases)) {
  const t = toID(target);
  if (species.some((s) => s.id === t) || moves[t] || items[t] || abilities[t]) aliases[a] = t;
}

// ---------- learnsets (bucketed, lazy) ----------
const BUCKET = 50;
const buckets = {};
const speciesIds = new Set(species.map((s) => s.id));
for (const [id, ls] of Object.entries(Learnsets)) {
  if (!speciesIds.has(id) || !ls.learnset) continue;
  const sp = species.find((s) => s.id === id);
  const b = Math.floor(sp.num / BUCKET);
  const compact = {};
  for (const [move, sources] of Object.entries(ls.learnset)) if (moves[move]) compact[move] = sources.join(' ');
  (buckets[b] ||= {})[id] = compact;
}
let loaders = '';
for (const [b, data] of Object.entries(buckets)) {
  await writeFile(join(outDir, 'learnsets', `b${b}.ts`), `/* generated */\nconst data: Record<string, Record<string, string>> = ${JSON.stringify(data)};\nexport default data;\n`);
  loaders += `  ${b}: () => import('./learnsets/b${b}.js'),\n`;
}
await writeFile(
  join(outDir, 'learnset-loaders.ts'),
  `/* generated by scripts/build-data.mjs */\nexport const LEARNSET_BUCKET = ${BUCKET};\nexport const learnsetLoaders: Record<number, () => Promise<{ default: Record<string, Record<string, string>> }>> = {\n${loaders}};\n`
);

// ---------- random battle sets ----------
const rs = {};
for (const [id, v] of Object.entries(randomSets)) if (speciesIds.has(id)) rs[id] = v;

// ---------- write ----------
const hdr = '/* eslint-disable */\n/* generated by scripts/build-data.mjs from Pokémon Showdown data (MIT). Do not edit. */\n';
const json = (v) => JSON.stringify(v);
await writeFile(join(outDir, 'typechart.ts'), `${hdr}export const typechartData = ${json(typechart)} as const;\n`);
await writeFile(join(outDir, 'moves.ts'), `${hdr}import type { MoveData } from '../types.js';\nexport const movesData: Record<string, MoveData> = ${json(moves)} as any;\n`);
await writeFile(join(outDir, 'abilities.ts'), `${hdr}import type { AbilityData } from '../types.js';\nexport const abilitiesData: Record<string, AbilityData> = ${json(abilities)} as any;\n`);
await writeFile(join(outDir, 'items.ts'), `${hdr}import type { ItemData } from '../types.js';\nexport const itemsData: Record<string, ItemData> = ${json(items)} as any;\n`);
await writeFile(join(outDir, 'natures.ts'), `${hdr}import type { NatureData } from '../types.js';\nexport const naturesData: Record<string, NatureData> = ${json(natures)} as any;\n`);
await writeFile(join(outDir, 'aliases.ts'), `${hdr}export const aliasesData: Record<string, string> = ${json(aliases)};\n`);
await writeFile(join(outDir, 'random-sets.ts'), `${hdr}export interface RandomSetsEntry { level: number; sets: { role: string; movepool: string[]; abilities?: string[]; teraTypes?: string[] }[] }\nexport const randomSetsData: Record<string, RandomSetsEntry> = ${json(rs)};\n`);

let pk = `${hdr}import { definePokemon } from '../define.js';\n\n`;
for (const s of species) pk += `/** ${s.name} (#${s.num}) */\nexport const ${s.exportName} = /*#__PURE__*/ definePokemon(${json(s)});\n`;
pk += `\n/** Every Pokémon above, in source order. A function (not an array) so unused data tree-shakes. */\nexport function __allSpecies() {\n  return [${species.map((s) => s.exportName).join(', ')}];\n}\n`;
await writeFile(join(outDir, 'pokemon.ts'), pk);

await rm(tmp, { recursive: true, force: true });
console.log(`species ${species.length}, moves ${Object.keys(moves).length}, abilities ${Object.keys(abilities).length}, items ${Object.keys(items).length}, natures ${Object.keys(natures).length}, learnset buckets ${Object.keys(buckets).length}, random sets ${Object.keys(rs).length}, aliases ${Object.keys(aliases).length}`);
