import { matchups } from './typechart.js';
import type { Pokemon, SpeciesData } from './types.js';
import { SHOWDOWN_CDN, toID } from './util.js';

const sprite = (folder: string, id: string, ext = 'png') => `${SHOWDOWN_CDN}/sprites/${folder}/${id}.${ext}`;

/** Turns raw Showdown species data into a rich {@link Pokemon}. Used by the generated named exports. */
export function definePokemon(data: SpeciesData): Pokemon {
  const id = data.spriteid;
  const f = data.forme;
  const tags = data.tags ?? [];
  const isMega = f.startsWith('Mega');
  const cryId = isMega || f.startsWith('Primal') ? id : toID(data.baseSpecies);
  const region = (['Alola', 'Galar', 'Hisui', 'Paldea'] as const).find((r) => f.startsWith(r));
  const abilities = data.abilities as Record<string, string>;
  return Object.freeze({
    ...data,
    bst: Object.values(data.baseStats).reduce((a, b) => a + b, 0),
    sprites: {
      front: sprite('gen5', id),
      shiny: sprite('gen5-shiny', id),
      back: sprite('gen5-back', id),
      backShiny: sprite('gen5-back-shiny', id),
      animated: sprite('ani', id, 'gif'),
      animatedShiny: sprite('ani-shiny', id, 'gif'),
      animatedBack: sprite('ani-back', id, 'gif'),
      animatedBackShiny: sprite('ani-back-shiny', id, 'gif'),
      artwork: sprite('dex', id),
      home: sprite('home', id),
    },
    cry: `${SHOWDOWN_CDN}/audio/cries/${cryId}.mp3`,
    matchups: matchups(data.types),
    isMega,
    isGmax: f === 'Gmax' || f.endsWith('-Gmax'),
    isPrimal: f === 'Primal',
    region,
    isLegendary: tags.includes('Restricted Legendary') || tags.includes('Sub-Legendary'),
    isMythical: tags.includes('Mythical'),
    isParadox: tags.includes('Paradox'),
    fullyEvolved: !data.evos?.length,
    abilityList: (['0', '1', 'H', 'S'] as const).map((k) => abilities[k]).filter(Boolean),
  });
}
