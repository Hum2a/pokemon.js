import { getPokemon, pokemonOfTheDay, type Pokemon } from '@hum2a/pokemon.js';
import { BookOpen, Box, Code2, Feather, Package, Swords, Users, Zap } from 'lucide-react';
import { Suspense, lazy, useCallback, useEffect, useState } from 'react';
import { Api } from './components/Api';
import { Dex } from './components/Dex';
import { Hero } from './components/Hero';
import { Playground } from './components/Playground';
import { PokemonModal } from './components/PokemonModal';
import { Code, Sprite, TypeBadge } from './components/ui';

function Github({ size = 16 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden>
      <path d="M12 .5a11.5 11.5 0 0 0-3.64 22.41c.58.1.79-.25.79-.56v-2c-3.2.7-3.88-1.37-3.88-1.37-.53-1.34-1.3-1.7-1.3-1.7-1.05-.72.08-.7.08-.7 1.16.08 1.77 1.19 1.77 1.19 1.03 1.77 2.71 1.26 3.37.96.1-.75.4-1.26.73-1.55-2.56-.29-5.25-1.28-5.25-5.69 0-1.26.45-2.28 1.19-3.09-.12-.29-.52-1.46.11-3.05 0 0 .97-.31 3.17 1.18a11 11 0 0 1 5.77 0c2.2-1.49 3.17-1.18 3.17-1.18.63 1.59.23 2.76.11 3.05.74.81 1.19 1.83 1.19 3.09 0 4.42-2.7 5.39-5.27 5.68.41.36.78 1.06.78 2.14v3.17c0 .31.21.67.8.56A11.5 11.5 0 0 0 12 .5Z" />
    </svg>
  );
}

const GITHUB = 'https://github.com/Hum2a/pokemon.js';

// The teambuilder and online battles are loaded on demand so the landing page stays light.
const Teambuilder = lazy(() => import('./teambuilder/Teambuilder').then((m) => ({ default: m.Teambuilder })));
const BattleApp = lazy(() => import('./battle/BattleApp').then((m) => ({ default: m.BattleApp })));

function readHash(): Pokemon | null {
  const m = location.hash.match(/^#\/pokemon\/([\w-]+)/);
  return m ? getPokemon(m[1]) ?? null : null;
}

interface Route {
  builder: boolean;
  battle: { code: string | null; watch: boolean } | null;
  pokemon: Pokemon | null;
}

function parseRoute(): Route {
  const hash = location.hash;
  if (/^#\/teambuilder(?:$|[/?])/.test(hash)) return { builder: true, battle: null, pokemon: null };
  const battle = hash.match(/^#\/battle(?:\/([A-Za-z0-9]+)(?:\/(watch))?)?\/?$/);
  if (battle) {
    return {
      builder: false,
      battle: { code: battle[1] ? battle[1].toUpperCase() : null, watch: battle[2] === 'watch' },
      pokemon: null,
    };
  }
  return { builder: false, battle: null, pokemon: readHash() };
}

export function App() {
  const [route, setRoute] = useState<Route>(parseRoute);
  useEffect(() => {
    const on = () => setRoute(parseRoute());
    addEventListener('hashchange', on);
    addEventListener('popstate', on);
    return () => {
      removeEventListener('hashchange', on);
      removeEventListener('popstate', on);
    };
  }, []);
  const openP = useCallback((p: Pokemon) => {
    history.pushState(null, '', `#/pokemon/${p.id}`);
    setRoute({ builder: false, battle: null, pokemon: p });
  }, []);
  const close = useCallback(() => {
    history.pushState(null, '', location.pathname);
    setRoute({ builder: false, battle: null, pokemon: null });
  }, []);
  const closeBuilder = useCallback(() => {
    history.pushState(null, '', location.pathname);
    setRoute({ builder: false, battle: null, pokemon: null });
  }, []);
  const closeBattle = useCallback(() => {
    history.pushState(null, '', location.pathname);
    setRoute({ builder: false, battle: null, pokemon: null });
  }, []);
  const potd = pokemonOfTheDay();

  return (
    <>
      <header className="sticky top-0 z-40 border-b-[3px] border-ink bg-white/90 backdrop-blur">
        <div className="mx-auto flex h-[65px] max-w-7xl items-center justify-between px-5 md:px-8">
          <a href="#" className="flex items-center gap-2.5">
            <img src="/favicon.svg" alt="" className="size-8" />
            <span className="font-pixel text-[13px]">pokemon<span className="text-dex">.js</span></span>
          </a>
          <nav className="flex items-center gap-1 text-sm font-bold sm:gap-2">
            <a href="#dex" className="hidden rounded-lg px-3 py-1.5 hover:bg-cream lg:block">Pokédex</a>
            <a href="#/teambuilder" aria-label="Open the teambuilder" className="btn bg-gold px-2.5 py-1.5 text-ink"><Users size={16} /><span className="hidden sm:inline">Teambuilder</span></a>
            <a href="#/battle" aria-label="Battle other trainers online" className="btn bg-dex px-2.5 py-1.5 text-white"><Swords size={16} /><span className="hidden lg:inline">Battle</span></a>
            <a href="#playground" className="hidden rounded-lg px-3 py-1.5 hover:bg-cream lg:block">Playground</a>
            <a href="#api" className="hidden rounded-lg px-3 py-1.5 hover:bg-cream lg:block">API</a>
            <a href="#install" className="hidden rounded-lg px-3 py-1.5 hover:bg-cream lg:block">Install</a>
            <a href={GITHUB} className="btn bg-ink px-3 py-1.5 text-white" target="_blank" rel="noreferrer"><Github size={16} /> <span className="hidden sm:inline">GitHub</span></a>
          </nav>
        </div>
      </header>

      <Hero onOpen={openP} />

      {/* features */}
      <section className="mx-auto max-w-7xl px-5 py-20 md:px-8">
        <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-4">
          {[
            { icon: Feather, title: 'Tree-shakeable', text: 'Each Pokémon is its own named export. Import pikachu and you ship about 6 KB, not the whole Pokédex.', color: '#ffcb05' },
            { icon: BookOpen, title: 'Everything Showdown knows', text: 'Stats, abilities, learnsets for every gen, evolutions, formes, tiers, matchups, sprites and cries.', color: '#9bd4a3' },
            { icon: Swords, title: 'Real battles', text: "Battle other trainers online, or simulate full matches on Pokémon Showdown's engine with greedy or random AIs.", color: '#ff8a8a' },
            { icon: Code2, title: 'Typed to the bone', text: 'TypeScript types for everything, ESM and CJS builds, and zero setup.', color: '#9db7f5' },
          ].map((f) => (
            <div key={f.title} className="card p-5 transition hover:-translate-y-1 hover:shadow-pop-lg">
              <div className="mb-4 grid size-12 place-items-center rounded-xl border-[3px] border-ink" style={{ background: f.color }}><f.icon /></div>
              <h3 className="text-xl font-black">{f.title}</h3>
              <p className="mt-1.5 text-ink/70">{f.text}</p>
            </div>
          ))}
        </div>
      </section>

      <Dex onOpen={openP} />
      <Playground />
      <Api />

      {/* install */}
      <section id="install" className="scroll-mt-20 border-t-[3px] border-ink bg-ink text-white">
        <div className="mx-auto grid max-w-7xl gap-10 px-5 py-20 md:px-8 lg:grid-cols-2">
          <div>
            <p className="mb-3 font-pixel text-[10px] tracking-widest text-gold">04 · INSTALL</p>
            <h2 className="text-4xl font-black md:text-5xl">Gotta import ’em all.</h2>
            <p className="mt-4 text-lg text-white/70">Works in Node 18+, Bun, Deno and every modern bundler. No API keys, no network calls: the data ships inside the package.</p>
            <div className="mt-6 space-y-3 text-ink">
              <Code title="terminal" code={`npm install @hum2a/pokemon.js\n# or\npnpm add @hum2a/pokemon.js\nbun add @hum2a/pokemon.js`} />
            </div>
            <div className="mt-6 flex flex-wrap gap-3">
              {[
                [Package, '@hum2a/pokemon.js', 'Pokédex, types, moves, stats, teams, fun'],
                [Box, '/learnsets', 'lazy, chunked learnsets'],
                [Zap, '/calc', 'damage calc'],
                [Swords, '/battle', 'battle sim'],
              ].map(([Icon, name, d]) => {
                const I = Icon as typeof Package;
                return (
                  <div key={name as string} className="flex items-center gap-2 rounded-xl border-2 border-white/20 px-3 py-2 text-sm">
                    <I size={16} className="text-gold" /> <b className="font-mono">{name as string}</b> <span className="text-white/60">{d as string}</span>
                  </div>
                );
              })}
            </div>
          </div>
          <div className="text-ink">
            <Code title="quickstart.ts" code={`import { getPokemon, effectiveness } from '@hum2a/pokemon.js';\nimport { getLevelUpMoves } from '@hum2a/pokemon.js/learnsets';\nimport { randomBattle } from '@hum2a/pokemon.js/battle';\n\nconst mon = getPokemon('${potd.name}')!;\nconsole.log(mon.types, mon.bst); // ${JSON.stringify(potd.types).replace(/"/g, "'")} ${potd.bst}\n\nconst moves = await getLevelUpMoves(mon);\nconst { winner, summary } = await randomBattle();\nconsole.log(summary.join('\\n'), winner);`} />
            <button onClick={() => openP(potd)} className="card mt-6 flex w-full cursor-pointer items-center gap-4 p-4 text-left transition hover:-translate-y-1">
              <Sprite src={potd.sprites.front} alt={potd.name} className="size-20 object-contain" />
              <div>
                <p className="font-pixel text-[9px] text-dex">POKéMON OF THE DAY</p>
                <p className="text-2xl font-black">{potd.name}</p>
                <div className="mt-1 flex gap-1">{potd.types.map((t) => <TypeBadge key={t} type={t} size="xs" />)}</div>
              </div>
            </button>
          </div>
        </div>
      </section>

      <footer className="border-t-[3px] border-ink bg-dex text-white">
        <div className="mx-auto flex max-w-7xl flex-col gap-4 px-5 py-10 text-sm md:flex-row md:items-center md:justify-between md:px-8">
          <div>
            <p className="font-pixel text-xs">pokemon<span className="text-gold">.js</span></p>
            <p className="mt-2 max-w-xl text-white/80">
              MIT © <a className="underline" href="https://humza-butt.space">Humza Butt</a>. Data from{' '}
              <a className="underline" href="https://github.com/smogon/pokemon-showdown">Pokémon Showdown</a> (MIT) via{' '}
              <a className="underline" href="https://github.com/cRz-Shadows/pokemon-showdown">cRz-Shadows/pokemon-showdown</a>. Battles use{' '}
              <a className="underline" href="https://github.com/pkmn/ps">@pkmn/sim</a> and the damage calc uses <a className="underline" href="https://github.com/smogon/damage-calc">@smogon/calc</a>. Sprites and cries come from the Showdown CDN.
              Pokémon © Nintendo / Creatures / GAME FREAK. This is an unofficial fan project.
            </p>
          </div>
          <FooterLinks />
        </div>
      </footer>

      {route.builder && (
        <Suspense fallback={<div className="fixed inset-0 z-50 grid place-items-center bg-cream"><p className="animate-pulse font-pixel text-xs text-ink/60">LOADING TEAMBUILDER…</p></div>}>
          <Teambuilder onClose={closeBuilder} />
        </Suspense>
      )}
      {route.battle && (
        <Suspense fallback={<div className="fixed inset-0 z-50 grid place-items-center bg-cream"><p className="animate-pulse font-pixel text-xs text-ink/60">LOADING BATTLE…</p></div>}>
          <BattleApp
            key={`${route.battle.code ?? 'lobby'}:${route.battle.watch ? 'watch' : 'play'}`}
            code={route.battle.code}
            watch={route.battle.watch}
            onClose={closeBattle}
          />
        </Suspense>
      )}
      {route.pokemon && !route.builder && !route.battle && <PokemonModal pokemon={route.pokemon} onClose={close} onOpen={openP} />}
    </>
  );
}

function FooterLinks() {
  return (
    <div className="flex flex-wrap gap-2">
      <a href={GITHUB} className="btn bg-white text-ink" target="_blank" rel="noreferrer"><Github size={16} />GitHub</a>
      <a href="#/teambuilder" className="btn bg-screen text-ink"><Users size={16} />Teambuilder</a>
      <a href="#/battle" className="btn bg-dex text-white"><Swords size={16} />Battle</a>
      <a href="#dex" className="btn bg-gold text-ink">Pokédex</a>
    </div>
  );
}

