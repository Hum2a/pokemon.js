import { findPokemon, searchPokemon, TYPES, type Pokemon, type TypeName } from '@hum2a/pokemon.js';
import { Search, Shuffle, X } from 'lucide-react';
import { useDeferredValue, useEffect, useMemo, useState } from 'react';
import { SectionTitle, Sprite, TypeBadge } from './ui';

type Sort = 'num' | 'bst' | 'name' | 'spe' | 'atk' | 'spa';

export function Dex({ onOpen }: { onOpen: (p: Pokemon) => void }) {
  const [query, setQuery] = useState('');
  const [types, setTypes] = useState<TypeName[]>([]);
  const [gen, setGen] = useState<number | null>(null);
  const [formes, setFormes] = useState(false);
  const [sort, setSort] = useState<Sort>('num');
  const [limit, setLimit] = useState(60);
  const q = useDeferredValue(query);

  const results = useMemo(() => {
    let list: Pokemon[];
    if (q.trim()) list = searchPokemon(q, 2000).map((r) => r.item).filter((p) => formes || !p.forme || q.length > 2);
    else list = findPokemon({ formes });
    if (types.length) list = list.filter((p) => types.every((t) => p.types.includes(t)));
    if (gen) list = list.filter((p) => p.gen === gen);
    if (!q.trim() || sort !== 'num') {
      const key: Record<Sort, (p: Pokemon) => number | string> = {
        num: (p) => p.num, name: (p) => p.name, bst: (p) => -p.bst, spe: (p) => -p.baseStats.spe, atk: (p) => -p.baseStats.atk, spa: (p) => -p.baseStats.spa,
      };
      const k = key[sort];
      list = [...list].sort((a, b) => { const x = k(a), y = k(b); return x < y ? -1 : x > y ? 1 : 0; });
    }
    return list;
  }, [q, types, gen, formes, sort]);

  useEffect(() => setLimit(60), [q, types, gen, formes, sort]);

  const toggleType = (t: TypeName) => setTypes((ts) => (ts.includes(t) ? ts.filter((x) => x !== t) : ts.length >= 2 ? [ts[1], t] : [...ts, t]));

  return (
    <section id="dex" className="mx-auto max-w-7xl scroll-mt-20 px-5 py-20 md:px-8">
      <SectionTitle kicker="01 · Pokédex" title={<>Every Pokémon, <span className="text-dex">one import away.</span></>}>
        This whole browser runs on the package itself: <code className="rounded bg-ink/10 px-1.5 font-mono text-base">searchPokemon()</code>, <code className="rounded bg-ink/10 px-1.5 font-mono text-base">findPokemon()</code> and the Pokémon objects. Click any Pokémon for the full entry.
      </SectionTitle>

      <div className="card sticky top-[68px] z-20 mb-6 space-y-3 p-4">
        <div className="flex flex-wrap gap-3">
          <div className="relative min-w-60 flex-1">
            <Search className="absolute top-1/2 left-3 -translate-y-1/2 text-ink/40" size={18} />
            <input className="input pl-10" placeholder="Search: pikachu, zard, garchmop, #445…" value={query} onChange={(e) => setQuery(e.target.value)} />
            {query && <button className="absolute top-1/2 right-3 -translate-y-1/2 cursor-pointer text-ink/40 hover:text-ink" onClick={() => setQuery('')}><X size={18} /></button>}
          </div>
          <select className="input w-auto" value={gen ?? ''} onChange={(e) => setGen(e.target.value ? Number(e.target.value) : null)}>
            <option value="">All gens</option>
            {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((g) => <option key={g} value={g}>Gen {g}</option>)}
          </select>
          <select className="input w-auto" value={sort} onChange={(e) => setSort(e.target.value as Sort)}>
            <option value="num">Dex order</option>
            <option value="name">Name</option>
            <option value="bst">Highest BST</option>
            <option value="atk">Highest Attack</option>
            <option value="spa">Highest Sp. Atk</option>
            <option value="spe">Fastest</option>
          </select>
          <label className="flex cursor-pointer items-center gap-2 rounded-xl border-[3px] border-ink bg-white px-3 font-bold select-none">
            <input type="checkbox" className="size-4 accent-dex" checked={formes} onChange={(e) => setFormes(e.target.checked)} /> Formes
          </label>
          <button className="btn bg-gold text-ink" onClick={() => { const pool = findPokemon({ formes: false }); onOpen(pool[Math.floor(Math.random() * pool.length)]); }}>
            <Shuffle size={16} /> Random
          </button>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {TYPES.map((t) => <TypeBadge key={t} type={t} onClick={() => toggleType(t)} active={!types.length || types.includes(t)} />)}
          {types.length > 0 && <button className="ml-1 cursor-pointer text-sm font-bold text-dex underline" onClick={() => setTypes([])}>clear</button>}
        </div>
      </div>

      <p className="mb-4 font-pixel text-[10px] text-ink/60">{results.length} RESULTS</p>
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
        {results.slice(0, limit).map((p) => (
          <button key={p.id} onClick={() => onOpen(p)} className="group card relative flex cursor-pointer flex-col items-center overflow-hidden p-3 text-left transition hover:-translate-y-1 hover:shadow-pop-lg">
            <span className="absolute top-2 left-2.5 font-pixel text-[8px] text-ink/40">#{String(p.num).padStart(4, '0')}</span>
            <div className="mt-3 grid size-24 place-items-center rounded-full bg-cream transition group-hover:bg-screen/50">
              <Sprite src={p.sprites.front} fallback={p.sprites.artwork} alt={p.name} className="size-24 object-contain transition group-hover:scale-110" />
            </div>
            <span className="mt-2 w-full truncate text-center font-extrabold">{p.name}</span>
            <div className="mt-1 flex gap-1">{p.types.map((t) => <TypeBadge key={t} type={t} size="xs" />)}</div>
          </button>
        ))}
      </div>
      {results.length === 0 && <p className="card p-8 text-center text-lg font-bold">No Pokémon found. Even Professor Oak is stumped.</p>}
      {results.length > limit && (
        <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
          <button className="btn bg-white" onClick={() => setLimit((l) => l + 60)}>Show 60 more</button>
          <button className="btn bg-ink text-white" onClick={() => setLimit(results.length)}>Show all {results.length}</button>
          <a href="#playground" className="font-bold text-dex underline">Skip to the playground ↓</a>
        </div>
      )}
    </section>
  );
}
