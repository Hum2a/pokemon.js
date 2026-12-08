import { exportTeam, getPokemon, randomTeam, type PokemonSet } from '@hum2a/pokemon.js';
import type { BattleResult } from '@hum2a/pokemon.js/battle';
import { Dices, Play, Trophy } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Code, Sprite, TypeBadge } from '../components/ui';

function TeamCard({ name, team, color, fainted }: { name: string; team: PokemonSet[]; color: string; fainted: Set<string> }) {
  return (
    <div className="card overflow-hidden">
      <div className="border-b-[3px] border-ink px-3 py-2 font-pixel text-[10px] text-white" style={{ background: color }}>{name.toUpperCase()}</div>
      <div className="grid grid-cols-3 gap-2 p-3">
        {team.map((s) => {
          const p = getPokemon(s.species);
          if (!p) return null;
          const down = fainted.has(s.species);
          return (
            <div key={s.species} className={`flex flex-col items-center rounded-xl border-2 border-ink bg-cream p-1.5 transition ${down ? 'opacity-30 grayscale' : ''}`} title={exportTeam(s)}>
              <Sprite src={p.sprites.front} alt={p.name} className="size-14 object-contain" />
              <span className="w-full truncate text-center text-[11px] font-bold">{p.name}</span>
              <span className="text-[10px] text-ink/50">Lv {s.level} · {s.item}</span>
              <div className="mt-0.5 flex gap-0.5">{p.types.map((t) => <TypeBadge key={t} type={t} size="xs" />)}</div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function BattleTool() {
  const [seed, setSeed] = useState(() => Math.floor(Math.random() * 1e6));
  const [teams, setTeams] = useState<[PokemonSet[], PokemonSet[]]>(() => [randomTeam({ seed }), randomTeam({ seed: seed + 1 })]);
  const [result, setResult] = useState<BattleResult | null>(null);
  const [shown, setShown] = useState(0);
  const [running, setRunning] = useState(false);
  const logRef = useRef<HTMLDivElement>(null);

  const reroll = () => {
    const s = Math.floor(Math.random() * 1e6);
    setSeed(s);
    setTeams([randomTeam({ seed: s }), randomTeam({ seed: s + 1 })]);
    setResult(null);
    setShown(0);
  };

  const run = async () => {
    setRunning(true);
    setResult(null);
    setShown(0);
    const { battle } = await import('@hum2a/pokemon.js/battle');
    const r = await battle({ name: 'Red', team: teams[0] }, { name: 'Blue', team: teams[1] }, { seed });
    setResult(r);
    setRunning(false);
  };

  useEffect(() => {
    if (!result || shown >= result.summary.length) return;
    const t = setTimeout(() => setShown((n) => n + 1), result.summary[shown]?.startsWith('—') ? 380 : 140);
    return () => clearTimeout(t);
  }, [result, shown]);
  useEffect(() => { logRef.current?.scrollTo({ top: logRef.current.scrollHeight }); }, [shown]);

  const visible = result?.summary.slice(0, shown) ?? [];
  const fainted = (side: string) => new Set(visible.filter((l) => l.startsWith(`${side}'s `) && l.endsWith('fainted!')).map((l) => {
    const nick = l.slice(side.length + 3, -' fainted!'.length);
    return teams[side === 'Red' ? 0 : 1].find((s) => (s.name ?? s.species) === nick || s.species === nick)?.species ?? nick;
  }));
  const done = result && shown >= result.summary.length;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-3">
        <button className="btn bg-dex text-white" onClick={run} disabled={running}><Play size={16} />{running ? 'Simulating…' : 'Battle!'}</button>
        <button className="btn bg-white" onClick={reroll} disabled={running}><Dices size={16} />New random teams</button>
        {result && !done && <button className="btn bg-gold" onClick={() => setShown(result.summary.length)}>Skip to end</button>}
        <span className="text-sm text-ink/60">Real Pokémon Showdown engine (@pkmn/sim), running in your browser. Seed {seed}.</span>
      </div>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <TeamCard name="Red" team={teams[0]} color="#dc0a2d" fainted={fainted('Red')} />
        <TeamCard name="Blue" team={teams[1]} color="#2563eb" fainted={fainted('Blue')} />
      </div>
      <div ref={logRef} className="scanlines h-72 overflow-y-auto rounded-2xl border-[3px] border-ink bg-screen p-4 font-mono text-sm shadow-pop">
        {!result && !running && <p className="text-ink/60">Press <b>Battle!</b> to simulate a full 6v6 singles battle.</p>}
        {running && <p className="animate-pulse">Loading the simulator and running the battle…</p>}
        {visible.map((l, i) => (
          <p key={i} className={l.startsWith('—') ? 'mt-2 font-pixel text-[9px] text-ink/60' : l.startsWith('🏆') ? 'mt-2 text-lg font-black' : l.includes('fainted') ? 'font-bold text-dex' : l.startsWith("It's super") ? 'font-bold text-[#1d7a30]' : ''}>{l}</p>
        ))}
      </div>
      {done && result && (
        <div className="card flex items-center gap-3 bg-gold p-4 text-lg font-black"><Trophy />{result.winner ?? 'Nobody'} wins in {result.turns} turns!</div>
      )}
      <Code title="battle.ts" code={`import { randomTeam } from '@hum2a/pokemon.js';\nimport { battle } from '@hum2a/pokemon.js/battle';\n\nconst result = await battle(\n  { name: 'Red', team: randomTeam({ seed: ${seed} }) },\n  { name: 'Blue', team: randomTeam({ seed: ${seed + 1} }) },\n  { seed: ${seed} },\n);\nresult.winner; // ${result ? `'${result.winner}'` : '…'}`} />
    </div>
  );
}
