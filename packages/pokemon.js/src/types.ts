export type TypeName =
  | 'Normal' | 'Fire' | 'Water' | 'Electric' | 'Grass' | 'Ice' | 'Fighting' | 'Poison' | 'Ground'
  | 'Flying' | 'Psychic' | 'Bug' | 'Rock' | 'Ghost' | 'Dragon' | 'Dark' | 'Steel' | 'Fairy';

export type StatID = 'hp' | 'atk' | 'def' | 'spa' | 'spd' | 'spe';
export type StatsTable<T = number> = Record<StatID, T>;

export type Nonstandard = 'Past' | 'Future' | 'Unobtainable' | 'LGPE' | 'Gigantamax' | 'CAP' | 'Custom' | 'Pokestar' | 'Unreleased';

export type EvoType = 'trade' | 'useItem' | 'levelMove' | 'levelExtra' | 'levelFriendship' | 'levelHold' | 'other';

export interface SpeciesData {
  /** Showdown ID, e.g. `charizardmegax`. */
  id: string;
  /** National Pokédex number. */
  num: number;
  name: string;
  /** Name of the named export for this Pokémon, e.g. `charizardMegaX`. */
  exportName: string;
  baseSpecies: string;
  /** Forme name, e.g. `Mega-X`, `Alola`, `Gmax`. Empty for the base forme. */
  forme: string;
  gen: number;
  types: TypeName[];
  baseStats: StatsTable;
  abilities: { 0: string; 1?: string; H?: string; S?: string };
  heightm: number;
  weightkg: number;
  color?: string;
  eggGroups?: string[];
  /** Fixed gender, if any (`N` = genderless). */
  gender?: 'M' | 'F' | 'N';
  /** Odds of each gender, or `null` for genderless Pokémon. */
  genderRatio: { M: number; F: number } | null;
  prevo?: string;
  evos?: string[];
  evoType?: EvoType;
  evoLevel?: number;
  evoItem?: string;
  evoMove?: string;
  evoCondition?: string;
  evoRegion?: string;
  otherFormes?: string[];
  cosmeticFormes?: string[];
  formeOrder?: string[];
  canGigantamax?: string;
  requiredItem?: string;
  requiredItems?: string[];
  requiredAbility?: string;
  requiredMove?: string;
  changesFrom?: string;
  battleOnly?: string | string[];
  tags?: string[];
  /** Smogon singles tier for the current generation (e.g. `OU`, `UU`, `Uber`, `LC`). */
  tier?: string;
  doublesTier?: string;
  natDexTier?: string;
  isNonstandard?: Nonstandard;
  spriteid: string;
  canHatch?: boolean;
  cannotDynamax?: boolean;
}

export interface Sprites {
  /** Gen 5 style pixel sprite (static PNG). */
  front: string;
  shiny: string;
  back: string;
  backShiny: string;
  /** Animated 3D sprite (GIF). */
  animated: string;
  animatedShiny: string;
  animatedBack: string;
  animatedBackShiny: string;
  /** Larger Pokédex artwork. */
  artwork: string;
  /** HOME-style render. */
  home: string;
}

export interface Matchups {
  /** Damage multiplier taken from each attacking type. */
  multipliers: Record<TypeName, number>;
  /** Types dealing > 1x, e.g. `{ Ground: 4, Water: 2 }`. */
  weaknesses: Partial<Record<TypeName, number>>;
  /** Types dealing < 1x (but not 0). */
  resistances: Partial<Record<TypeName, number>>;
  immunities: TypeName[];
}

export interface Pokemon extends SpeciesData {
  /** Base stat total. */
  bst: number;
  sprites: Sprites;
  /** Cry audio (MP3) from the Showdown CDN. */
  cry: string;
  /** Defensive type matchups computed from the Showdown type chart. */
  matchups: Matchups;
  isMega: boolean;
  isGmax: boolean;
  isPrimal: boolean;
  /** Regional variant region, if any. */
  region?: 'Alola' | 'Galar' | 'Hisui' | 'Paldea';
  isLegendary: boolean;
  isMythical: boolean;
  isParadox: boolean;
  /** True when this Pokémon has no further evolutions. */
  fullyEvolved: boolean;
  /** Ability names in slot order (regular, then hidden, then special). */
  abilityList: string[];
}

export type MoveCategory = 'Physical' | 'Special' | 'Status';

export interface MoveData {
  id: string;
  num: number;
  name: string;
  type: TypeName;
  category: MoveCategory;
  basePower: number;
  /** Accuracy percentage, or `null` if the move never misses. */
  accuracy: number | null;
  pp: number;
  priority: number;
  target: string;
  flags?: string[];
  critRatio?: number;
  multihit?: number | [number, number];
  drain?: [number, number];
  recoil?: [number, number];
  status?: string;
  volatileStatus?: string;
  boosts?: Partial<Record<StatID | 'accuracy' | 'evasion', number>>;
  secondaryChance?: number;
  isZ?: boolean;
  isMax?: boolean;
  isNonstandard?: Nonstandard;
  contestType?: string;
  desc?: string;
  shortDesc?: string;
}
export type Move = MoveData;

export interface AbilityData {
  id: string;
  num: number;
  name: string;
  rating?: number;
  flags?: string[];
  isNonstandard?: Nonstandard;
  desc?: string;
  shortDesc?: string;
}
export type Ability = AbilityData;

export interface ItemData {
  id: string;
  num: number;
  name: string;
  gen: number;
  isBerry?: boolean;
  isGem?: boolean;
  isPokeball?: boolean;
  megaStone?: string | Record<string, string>;
  megaEvolves?: string | string[];
  zMove?: string | boolean;
  zMoveType?: string;
  itemUser?: string[];
  flingBasePower?: number;
  naturalGift?: { basePower: number; type: string };
  isNonstandard?: Nonstandard;
  desc?: string;
  shortDesc?: string;
}
export interface Item extends ItemData {
  /** Item sprite from the Showdown CDN. */
  sprite: string;
}

export interface NatureData {
  id: string;
  name: string;
  plus?: Exclude<StatID, 'hp'>;
  minus?: Exclude<StatID, 'hp'>;
}
export type Nature = NatureData;
