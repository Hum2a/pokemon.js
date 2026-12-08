import { allPokemon, getPokemon, type Pokemon } from '@hum2a/pokemon.js';
import { useId, useMemo, useState } from 'react';
import { Sprite } from '../components/ui';

export function PokemonPicker({ value, onChange, label }: { value: Pokemon; onChange: (p: Pokemon) => void; label?: string }) {
  const id = useId();
  const [text, setText] = useState(value.name);
  const names = useMemo(() => allPokemon().map((p) => p.name), []);
  return (
    <label className="block">
      {label && <span className="mb-1 block text-xs font-bold text-ink/60 uppercase">{label}</span>}
      <div className="flex items-center gap-2">
        <Sprite src={value.sprites.front} alt={value.name} className="size-12 shrink-0 object-contain" />
        <input
          className="input"
          list={id}
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            const p = getPokemon(e.target.value);
            if (p && p.name.toLowerCase() === e.target.value.toLowerCase()) onChange(p);
          }}
          onBlur={() => { const p = getPokemon(text); if (p) { onChange(p); setText(p.name); } else setText(value.name); }}
          onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }}
        />
        <datalist id={id}>{names.map((n) => <option key={n} value={n} />)}</datalist>
      </div>
    </label>
  );
}

export function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block text-xs font-bold text-ink/60 uppercase">{label}</span>
      {children}
    </label>
  );
}
