import { allNatures, getMove, getPokemon, type Pokemon } from '@hum2a/pokemon.js';
import { getLearnset } from '@hum2a/pokemon.js/learnsets';
import { Swords } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { DamageResult } from '@hum2a/pokemon.js/calc';
import { Code, TypeBadge } from '../components/ui';
import { Field, PokemonPicker } from './shared';

export function DamageTool() {
  const [atk, setAtk] = useState<Pokemon>(getPokemon('garchomp')!);
  const [def, setDef] = useState<Pokemon>(getPokemon('dragonite')!);
  const [move, setMove] = useState('Outrage');
  const [moves, setMoves] = useState<string[]>([]);
  const [nature, setNature] = useState('Adamant');
  const [crit, setCrit] = useState(false);
  const [result, setResult] = useState<DamageResult | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    getLearnset(atk).then((ls) => {
      const names = ls.map((e) => e.move).filter((m) => m.category !== 'Status').sort((a, b) => b.basePower - a.basePower).map((m) => m.name);
      setMoves(names);
      if (!names.includes(move)) setMove(names[0] ?? 'Tackle');
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [atk]);

  useEffect(() => {
    let live = true;
    import('@hum2a/pokemon.js/calc')
      .then(({ damage }) => {
        if (!live) return;
        try {
          setResult(damage({ species: atk.name, nature, evs: { atk: 252, spa: 252, spe: 4 } }, { species: def.name, evs: { hp: 252, def: 4 } }, move, { crit }));
          setError('');
        } catch (e) {
          setError(String(e));
        }
      })
      .catch((e) => setError(String(e)));
    return () => { live = false; };
  }, [atk, def, move, nature, crit]);

  const m = getMove(move);
  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
      <div className="space-y-4">
        <PokemonPicker value={atk} onChange={setAtk} label="Attacker (252 Atk/SpA)" />
        <div className="grid grid-cols-2 gap-3">
          <Field label="Move">
            <select className="input" value={move} onChange={(e) => setMove(e.target.value)}>
              {moves.map((n) => <option key={n}>{n}</option>)}
            </select>
          </Field>
          <Field label="Nature">
            <select className="input" value={nature} onChange={(e) => setNature(e.target.value)}>
              {allNatures().map((n) => <option key={n.id}>{n.name}</option>)}
            </select>
          </Field>
        </div>
        {m && <div className="flex items-center gap-2 text-sm"><TypeBadge type={m.type} /> <b>{m.category}</b> · {m.basePower} BP · {m.accuracy ?? '-'}% <span className="text-ink/60">{m.shortDesc}</span></div>}
        <label className="flex items-center gap-2 font-bold"><input type="checkbox" checked={crit} onChange={(e) => setCrit(e.target.checked)} className="size-4 accent-dex" /> Critical hit</label>
        <PokemonPicker value={def} onChange={setDef} label="Defender (252 HP)" />
      </div>
      <div className="space-y-4">
        <div className="card p-5">
          <div className="mb-2 flex items-center gap-2 font-pixel text-[10px]"><Swords size={16} /> RESULT</div>
          {error && <p className="text-sm text-dex">{error}</p>}
          {result && (
            <>
              <p className="text-4xl font-black">{result.minPercent}% – {result.maxPercent}%</p>
              <p className="mt-1 text-lg font-bold text-dex">{result.koChance || (result.max === 0 ? 'No effect' : '')}</p>
              <div className="relative mt-4 h-6 overflow-hidden rounded-full border-[3px] border-ink bg-[#4ade80]">
                <div className="absolute inset-y-0 right-0 bg-[#ff8a8a]" style={{ width: `${Math.min(100, result.maxPercent)}%` }} />
                <div className="absolute inset-y-0 right-0 bg-dex" style={{ width: `${Math.min(100, result.minPercent)}%` }} />
              </div>
              <p className="mt-3 text-sm text-ink/70">{result.description}</p>
              <p className="mt-2 font-mono text-xs break-all text-ink/50">rolls: {result.rolls.join(', ')}</p>
            </>
          )}
        </div>
        <Code title="calc.ts" code={`import { damage } from '@hum2a/pokemon.js/calc';\n\ndamage(\n  { species: '${atk.name}', nature: '${nature}', evs: { atk: 252, spa: 252 } },\n  { species: '${def.name}', evs: { hp: 252 } },\n  '${move}',${crit ? '\n  { crit: true },' : ''}\n).koChance; // '${result?.koChance ?? ''}'`} />
      </div>
    </div>
  );
}
