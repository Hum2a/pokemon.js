import { allPokemon, getPokemon, type Pokemon } from '@hum2a/pokemon.js';
import { ChevronLeft, ChevronRight, Sparkles, Swords, Users, Volume2 } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Code, TypeBadge } from './ui';

const STARTERS = ['pikachu', 'charizard', 'gengar', 'lucario', 'greninja', 'mimikyu', 'garchomp', 'eevee', 'rayquaza', 'umbreon', 'snorlax', 'dragonite', 'mewtwo', 'sylveon', 'tyranitar', 'blaziken'];

export function Hero({ onOpen }: { onOpen: (p: Pokemon) => void }) {
  const showcase = useMemo(() => STARTERS.map((s) => getPokemon(s)!).filter(Boolean), []);
  const [i, setI] = useState(0);
  const [shiny, setShiny] = useState(false);
  const [paused, setPaused] = useState(false);
  const p = showcase[i % showcase.length];
  useEffect(() => {
    if (paused) return;
    const t = setInterval(() => setI((n) => n + 1), 3800);
    return () => clearInterval(t);
  }, [paused]);
  const go = (d: number) => { setPaused(true); setI((n) => (n + d + showcase.length) % showcase.length); };
  const count = allPokemon().length.toLocaleString();

  return (
    <section className="relative overflow-hidden border-b-[3px] border-ink bg-dex text-white">
      <div className="pointer-events-none absolute inset-0 opacity-15" style={{ backgroundImage: 'radial-gradient(#fff 1.5px, transparent 1.5px)', backgroundSize: '22px 22px' }} />
      <div className="relative mx-auto grid grid-cols-1 max-w-7xl gap-12 px-5 pt-14 pb-20 md:px-8 lg:grid-cols-[1.1fr_1fr] lg:pt-20">
        <div>
          <p className="mb-5 inline-flex items-center gap-2 rounded-full border-[3px] border-ink bg-gold px-3 py-1.5 font-pixel text-[9px] text-ink shadow-pop">
            <Sparkles size={14} /> NEW · v0.1.0
          </p>
          <h1 className="text-5xl leading-[0.95] font-black tracking-tight [text-shadow:4px_4px_0_#16161d] sm:text-6xl lg:text-7xl">
            Import any Pokémon.
            <br />
            <span className="text-gold">Get everything.</span>
          </h1>
          <p className="mt-6 max-w-xl text-lg font-medium text-white/90 md:text-xl">
            <b>pokemon.js</b> gives you all {count} Pokémon and formes as typed, tree-shakeable imports, with stats, matchups, learnsets, evolutions, sprites, cries, a damage calc, a full <b>teambuilder</b> and <b>live online battles</b> on the real Pokémon Showdown engine.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <a href="#dex" className="btn bg-gold px-3 text-ink">Open the Pokédex</a>
            <a href="#/teambuilder" className="btn bg-screen px-3 text-ink"><Users size={17} />Build a team</a>
            <a href="#/battle" className="btn bg-dex px-3 text-white"><Swords size={17} />Battle online</a>
            <a href="#playground" className="btn bg-white px-3 text-ink">Playground</a>
          </div>
          <div className="mt-8 grid max-w-lg grid-cols-3 gap-3 text-ink">
            {[
              [count, 'Pokémon'],
              ['950', 'moves'],
              ['311', 'abilities'],
              ['535', 'items'],
              ['9', 'generations'],
              ['~6 KB', 'per import'],
            ].map(([n, l]) => (
              <div key={l} className="rounded-xl border-[3px] border-ink bg-white px-3 py-2 shadow-pop">
                <div className="text-xl font-black">{n}</div>
                <div className="text-xs font-bold text-ink/60 uppercase">{l}</div>
              </div>
            ))}
          </div>
        </div>

        {/* Pokédex device */}
        <div className="relative mx-auto w-full max-w-md">
          <div className="rounded-[2rem] border-[4px] border-ink bg-dex-dark p-5 shadow-[10px_10px_0_0_#16161d]">
            <div className="mb-4 flex items-center gap-3">
              <div className="grid size-16 place-items-center rounded-full border-[4px] border-ink bg-white">
                <div className="size-11 rounded-full border-[3px] border-ink bg-lens shadow-[inset_-6px_-6px_0_rgba(0,0,0,.25),inset_5px_5px_0_rgba(255,255,255,.5)]" />
              </div>
              <span className="size-4 rounded-full border-[3px] border-ink bg-[#ff3b3b] animate-blink" />
              <span className="size-4 rounded-full border-[3px] border-ink bg-gold" />
              <span className="size-4 rounded-full border-[3px] border-ink bg-[#4ade80]" />
            </div>
            <div className="rounded-2xl border-[4px] border-ink bg-[#dedede] p-4 pb-3">
              <button
                onClick={() => onOpen(p)}
                className="scanlines relative block h-64 w-full cursor-pointer overflow-hidden rounded-lg border-[3px] border-ink bg-screen"
                aria-label={`Open ${p.name}`}
              >
                <span className="absolute top-2 left-3 font-pixel text-[10px] text-ink/70">No.{String(p.num).padStart(4, '0')}</span>
                <span className="absolute top-2 right-3 font-pixel text-[10px] text-ink/70">{shiny ? '★ SHINY' : ''}</span>
                <img
                  key={p.id + shiny}
                  src={shiny ? p.sprites.animatedShiny : p.sprites.animated}
                  onError={(e) => { (e.target as HTMLImageElement).src = shiny ? p.sprites.shiny : p.sprites.front; }}
                  alt={p.name}
                  className="pixelated animate-float absolute inset-0 m-auto max-h-44 max-w-[75%] scale-125 object-contain"
                />
                <span className="absolute bottom-2 left-0 w-full text-center font-pixel text-xs text-ink">{p.name.toUpperCase()}</span>
              </button>
              <div className="mt-3 flex items-center justify-between">
                <span className="size-4 rounded-full border-[3px] border-ink bg-dex" />
                <div className="flex gap-1">{p.types.map((t) => <TypeBadge key={t} type={t} size="xs" />)}</div>
                <div className="flex flex-col gap-1"><span className="h-1 w-6 rounded bg-ink" /><span className="h-1 w-6 rounded bg-ink" /><span className="h-1 w-6 rounded bg-ink" /></div>
              </div>
            </div>
            <div className="mt-5 flex items-center justify-between gap-3">
              <div className="flex gap-2">
                <button className="grid size-11 cursor-pointer place-items-center rounded-full border-[3px] border-ink bg-ink text-white hover:bg-ink/80" onClick={() => go(-1)} aria-label="Previous"><ChevronLeft /></button>
                <button className="grid size-11 cursor-pointer place-items-center rounded-full border-[3px] border-ink bg-ink text-white hover:bg-ink/80" onClick={() => go(1)} aria-label="Next"><ChevronRight /></button>
              </div>
              <div className="flex gap-2">
                <button className="btn bg-gold px-3 py-1.5 text-sm text-ink" onClick={() => setShiny((s) => !s)}><Sparkles size={16} />Shiny</button>
                <button className="btn bg-lens px-3 py-1.5 text-sm text-ink" onClick={() => new Audio(p.cry).play().catch(() => {})}><Volume2 size={16} />Cry</button>
              </div>
            </div>
          </div>
          <Code
            className="relative z-10 -mt-6 ml-6 -mr-2 text-left md:-mr-8"
            title="app.ts"
            code={`import { ${p.exportName} } from '@hum2a/pokemon.js';\n\n${p.exportName}.types;   // ${JSON.stringify(p.types).replace(/"/g, "'")}\n${p.exportName}.bst;     // ${p.bst}`}
          />
        </div>
      </div>
    </section>
  );
}
