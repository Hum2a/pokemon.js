import { allNatures, calcStats, getPokemon, STAT_NAMES, STATS, type StatID, type StatsTable } from '@hum2a/pokemon.js';
import { useState } from 'react';
import { Code, StatBar } from '../components/ui';
import { Field, PokemonPicker } from './shared';

export function StatCalcTool() {
  const [p, setP] = useState(getPokemon('garchomp')!);
  const [level, setLevel] = useState(50);
  const [nature, setNature] = useState('Jolly');
  const [evs, setEvs] = useState<StatsTable>({ hp: 4, atk: 252, def: 0, spa: 0, spd: 0, spe: 252 });
  const [ivs, setIvs] = useState<StatsTable>({ hp: 31, atk: 31, def: 31, spa: 31, spd: 31, spe: 31 });
  const total = Object.values(evs).reduce((a, b) => a + b, 0);
  const stats = calcStats(p, { level, nature, evs, ivs: ivs });
  const nat = allNatures().find((n) => n.name === nature);
  const setEv = (s: StatID, v: number) => setEvs((e) => ({ ...e, [s]: Math.max(0, Math.min(252, v, 510 - (total - e[s]))) }));
  const evStr = STATS.filter((s) => evs[s]).map((s) => `${s}: ${evs[s]}`).join(', ');
  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
      <div className="space-y-4">
        <PokemonPicker value={p} onChange={setP} label="Pokémon" />
        <div className="grid grid-cols-2 gap-3">
          <Field label={`Level ${level}`}><input type="range" min={1} max={100} value={level} onChange={(e) => setLevel(+e.target.value)} className="w-full accent-dex" /></Field>
          <Field label="Nature">
            <select className="input" value={nature} onChange={(e) => setNature(e.target.value)}>
              {allNatures().map((n) => <option key={n.id} value={n.name}>{n.name}{n.plus ? ` (+${STAT_NAMES[n.plus]}, -${STAT_NAMES[n.minus!]})` : ''}</option>)}
            </select>
          </Field>
        </div>
        <div className="rounded-xl border-[3px] border-ink bg-cream p-3">
          <div className="mb-2 flex justify-between text-xs font-bold uppercase"><span>EVs</span><span className={total > 508 ? 'text-dex' : ''}>{total} / 510</span></div>
          {STATS.map((s) => (
            <div key={s} className="flex items-center gap-2 text-sm">
              <span className="w-16 font-bold">{STAT_NAMES[s]}</span>
              <input type="range" min={0} max={252} step={4} value={evs[s]} onChange={(e) => setEv(s, +e.target.value)} className="flex-1 accent-dex" />
              <span className="w-8 text-right font-mono">{evs[s]}</span>
              <input type="number" min={0} max={31} value={ivs[s]} onChange={(e) => setIvs((v) => ({ ...v, [s]: Math.max(0, Math.min(31, +e.target.value)) }))} className="w-14 rounded-lg border-2 border-ink px-1 text-center font-mono" title="IV" />
            </div>
          ))}
          <p className="mt-1 text-right text-[11px] text-ink/50">number boxes = IVs</p>
        </div>
      </div>
      <div className="space-y-4">
        <div className="card space-y-2 p-4">
          {STATS.map((s) => (
            <StatBar key={s} stat={s} label={STAT_NAMES[s]} value={stats[s]} max={s === 'hp' ? 400 : 350} extra={<span className={`w-6 text-center font-bold ${nat?.plus === s ? 'text-[#2f9e44]' : nat?.minus === s ? 'text-dex' : 'text-transparent'}`}>{nat?.plus === s ? '▲' : nat?.minus === s ? '▼' : '·'}</span>} />
          ))}
        </div>
        <Code title="stats.ts" code={`import { calcStats } from '@hum2a/pokemon.js';\n\ncalcStats('${p.id}', {\n  level: ${level},\n  nature: '${nature}',\n  evs: { ${evStr} },\n});\n// ${JSON.stringify(stats).replace(/"/g, '')}`} />
      </div>
    </div>
  );
}
