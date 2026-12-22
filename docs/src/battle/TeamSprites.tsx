import { getPokemon, type PokemonSet } from '@hum2a/pokemon.js';
import { Sprite } from '../components/ui';

export function TeamSprites({
  sets,
  size = 'size-10',
  className = '',
}: {
  sets: readonly PokemonSet[];
  size?: string;
  className?: string;
}) {
  return (
    <div className={`flex flex-wrap items-center gap-1 ${className}`}>
      {sets.map((s, i) => {
        const p = getPokemon(s.species);
        const name = s.name?.trim() || p?.name || s.species;
        if (!p) {
          return (
            <span
              key={`${s.species}-${i}`}
              title={`${name} (unknown)`}
              className={`grid ${size} shrink-0 place-items-center rounded-lg border-2 border-dashed border-ink/30 font-pixel text-[8px] text-dex`}
            >
              ?
            </span>
          );
        }
        return (
          <Sprite
            key={`${p.id}-${i}`}
            src={s.shiny ? p.sprites.shiny : p.sprites.front}
            fallback={p.sprites.artwork}
            alt={name}
            className={`${size} shrink-0 object-contain`}
          />
        );
      })}
    </div>
  );
}
