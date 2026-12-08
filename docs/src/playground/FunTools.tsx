import { findPokemon, getPokemon, shinyOdds, whosThatPokemon, type WhosThatPokemon } from '@hum2a/pokemon.js';
import { Eye, HelpCircle, RotateCcw } from 'lucide-react';
import { useState } from 'react';
import { Code } from '../components/ui';
import { Field } from './shared';

export function WhosThatTool() {
  const [gen, setGen] = useState<number | 0>(1);
  const [round, setRound] = useState<WhosThatPokemon>(() => whosThatPokemon({ gen: 1 }));
  const [guess, setGuess] = useState('');
  const [state, setState] = useState<'playing' | 'won' | 'lost'>('playing');
  const [hints, setHints] = useState(0);
  const [streak, setStreak] = useState(0);
  const next = (g = gen) => { setRound(whosThatPokemon(g ? { gen: g } : {})); setGuess(''); setState('playing'); setHints(0); };
  const submit = () => {
    if (!guess.trim() || state !== 'playing') return;
    if (round.guess(guess)) { setState('won'); setStreak((s) => s + 1); new Audio(round.answer.cry).play().catch(() => {}); }
    else { setHints((h) => Math.min(h + 1, round.hints.length)); setGuess(''); }
  };
  const revealed = state !== 'playing';
  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1fr_1fr]">
      <div className="relative overflow-hidden rounded-3xl border-[4px] border-ink bg-[conic-gradient(from_0deg,#ffcb05,#ff9f1c,#ffcb05,#ff9f1c,#ffcb05,#ff9f1c,#ffcb05,#ff9f1c,#ffcb05)] shadow-pop-lg">
        <p className="absolute top-3 left-0 w-full text-center font-pixel text-sm text-[#2563eb] [text-shadow:2px_2px_0_#ffcb05,3px_3px_0_#16161d]">WHO'S THAT POKéMON?</p>
        <div className="grid h-80 place-items-center pt-6">
          <img key={round.answer.id} src={round.silhouette} onError={(e) => { (e.target as HTMLImageElement).src = round.answer.sprites.front; }} alt="?" className={`max-h-60 max-w-[70%] object-contain ${revealed ? 'reveal' : 'silhouette'}`} draggable={false} />
        </div>
        {revealed && <p className="absolute bottom-4 left-0 w-full text-center text-3xl font-black text-white [text-shadow:3px_3px_0_#16161d]">It's {round.answer.name}!</p>}
      </div>
      <div className="space-y-4">
        <div className="flex gap-3">
          <Field label="Generation">
            <select className="input" value={gen} onChange={(e) => { const g = +e.target.value; setGen(g); next(g); }}>
              <option value={0}>All</option>
              {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((g) => <option key={g} value={g}>Gen {g}</option>)}
            </select>
          </Field>
          <div className="card flex flex-1 flex-col justify-center px-4"><span className="text-xs font-bold text-ink/60 uppercase">Streak</span><span className="text-2xl font-black">{streak} 🔥</span></div>
        </div>
        <div className="flex gap-2">
          <input className="input" placeholder="Your guess…" value={guess} disabled={revealed} onChange={(e) => setGuess(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && submit()} />
          <button className="btn bg-dex text-white" onClick={submit} disabled={revealed}>Guess</button>
        </div>
        <div className="flex flex-wrap gap-2">
          <button className="btn bg-white text-sm" onClick={() => setHints((h) => Math.min(h + 1, round.hints.length))} disabled={revealed || hints >= round.hints.length}><HelpCircle size={16} />Hint</button>
          <button className="btn bg-white text-sm" onClick={() => { setState('lost'); setStreak(0); }} disabled={revealed}><Eye size={16} />Reveal</button>
          <button className="btn bg-gold text-sm" onClick={() => next()}><RotateCcw size={16} />Next</button>
        </div>
        <ul className="space-y-1.5">
          {round.hints.slice(0, revealed ? round.hints.length : hints).map((h) => <li key={h} className="rounded-xl border-2 border-ink bg-white px-3 py-1.5 text-sm font-semibold">💡 {h}</li>)}
        </ul>
        <Code title="game.ts" code={`import { whosThatPokemon } from '@hum2a/pokemon.js';\n\nconst round = whosThatPokemon({ gen: ${gen || 'undefined'} });\nround.silhouette; // render with filter: brightness(0)\nround.guess('${revealed ? round.answer.name : '???'}'); // ${revealed ? 'true' : '…'}`} />
      </div>
    </div>
  );
}

export function ShinyTool() {
  const [gen, setGen] = useState(9);
  const [charm, setCharm] = useState(true);
  const [masuda, setMasuda] = useState(false);
  const [n, setN] = useState(500);
  const [hunt, setHunt] = useState<{ found: boolean; count: number; mon: string } | null>(null);
  const odds = shinyOdds({ gen, shinyCharm: charm, masuda });
  const doHunt = () => {
    const pool = findPokemon({ formes: false, gen: gen === 9 ? 9 : undefined });
    let i = 0;
    while (i < 50000 && Math.random() >= odds.probability) i++;
    setHunt({ found: true, count: i + 1, mon: pool[Math.floor(Math.random() * pool.length)].id });
  };
  const mon = hunt && getPokemon(hunt.mon);
  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <Field label="Game generation">
            <select className="input" value={gen} onChange={(e) => setGen(+e.target.value)}>{[2, 3, 4, 5, 6, 7, 8, 9].map((g) => <option key={g} value={g}>Gen {g}</option>)}</select>
          </Field>
          <Field label={`Encounters: ${n}`}><input type="range" min={1} max={10000} value={n} onChange={(e) => setN(+e.target.value)} className="w-full accent-dex" /></Field>
        </div>
        <label className="flex items-center gap-2 font-bold"><input type="checkbox" className="size-4 accent-dex" checked={charm} onChange={(e) => setCharm(e.target.checked)} /> Shiny Charm</label>
        <label className="flex items-center gap-2 font-bold"><input type="checkbox" className="size-4 accent-dex" checked={masuda} onChange={(e) => setMasuda(e.target.checked)} /> Masuda Method</label>
        <div className="grid grid-cols-3 gap-3">
          {[
            ['Odds', `1 / ${odds.oneIn.toLocaleString()}`],
            [`In ${n}`, `${(odds.within(n) * 100).toFixed(1)}%`],
            ['For 90%', odds.encountersFor(0.9).toLocaleString()],
          ].map(([k, v]) => <div key={k} className="card p-3"><div className="text-xs font-bold text-ink/60 uppercase">{k}</div><div className="text-xl font-black">{v}</div></div>)}
        </div>
        <Code title="shiny.ts" code={`import { shinyOdds } from '@hum2a/pokemon.js';\n\nconst odds = shinyOdds({ gen: ${gen}, shinyCharm: ${charm}, masuda: ${masuda} });\nodds.oneIn;              // ${odds.oneIn}\nodds.within(${n});        // ${odds.within(n).toFixed(3)}\nodds.encountersFor(0.9); // ${odds.encountersFor(0.9)}`} />
      </div>
      <div className="card grid place-items-center gap-3 bg-[radial-gradient(circle,#fff7cc,#fff)] p-6 text-center">
        {mon ? (
          <>
            <img src={mon.sprites.animatedShiny} onError={(e) => { (e.target as HTMLImageElement).src = mon.sprites.shiny; }} alt={mon.name} className="pixelated h-40 object-contain" />
            <p className="text-2xl font-black">✨ Shiny {mon.name}!</p>
            <p className="font-semibold text-ink/70">Found after <b>{hunt!.count.toLocaleString()}</b> encounters{hunt!.count > odds.oneIn ? ' (unlucky!)' : ' (lucky!)'}</p>
          </>
        ) : (
          <p className="text-lg font-bold text-ink/60">Simulate a shiny hunt with your current odds.</p>
        )}
        <button className="btn bg-gold" onClick={doHunt}>✨ Go shiny hunting</button>
      </div>
    </div>
  );
}
