import { getAbilities, getEvolutionChain, getFormes, STAT_NAMES, statRange, TYPES, type EvolutionNode, type Pokemon, type StatID } from '@hum2a/pokemon.js';
import { getLevelUpMoves, getLearnset, type LearnsetEntry } from '@hum2a/pokemon.js/learnsets';
import { ArrowRight, Sparkles, Volume2, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Code, Sprite, StatBar, TypeBadge } from './ui';

type SpriteKind = 'animated' | 'front' | 'back' | 'artwork' | 'home';

export function PokemonModal({ pokemon: p, onClose, onOpen }: { pokemon: Pokemon; onClose: () => void; onOpen: (p: Pokemon) => void }) {
  const [shiny, setShiny] = useState(false);
  const [kind, setKind] = useState<SpriteKind>('animated');
  const [tab, setTab] = useState<'level' | 'all'>('level');
  const [levelMoves, setLevelMoves] = useState<{ level: number; move: LearnsetEntry['move'] }[] | null>(null);
  const [allMoves, setAllMoves] = useState<LearnsetEntry[] | null>(null);
  const [learnGen, setLearnGen] = useState(9);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = ''; };
  }, [onClose]);

  useEffect(() => {
    let live = true;
    setLevelMoves(null); setAllMoves(null);
    (async () => {
      let gen = 9;
      let lv = await getLevelUpMoves(p, 9);
      for (let g = 8; !lv.length && g >= 1; g--) { lv = await getLevelUpMoves(p, g); gen = g; }
      const all = await getLearnset(p);
      if (live) { setLevelMoves(lv); setAllMoves(all); setLearnGen(gen); }
    })();
    return () => { live = false; };
  }, [p]);

  const spriteUrl = {
    animated: shiny ? p.sprites.animatedShiny : p.sprites.animated,
    front: shiny ? p.sprites.shiny : p.sprites.front,
    back: shiny ? p.sprites.backShiny : p.sprites.back,
    artwork: p.sprites.artwork,
    home: p.sprites.home,
  }[kind];
  const range = statRange(p, 100);
  const formes = getFormes(p);
  const chain = getEvolutionChain(p);
  const abilities = getAbilities(p);
  const hidden = p.abilities.H;
  const gender = p.genderRatio ? `${p.genderRatio.M * 100}% ♂ · ${p.genderRatio.F * 100}% ♀` : 'Genderless';

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-ink/60 p-0 backdrop-blur-sm sm:items-center sm:p-6" onClick={onClose}>
      <div className="max-h-[94vh] w-full max-w-5xl overflow-x-hidden overflow-y-auto rounded-t-3xl border-[4px] border-ink bg-cream shadow-[10px_10px_0_0_#16161d] sm:rounded-3xl" onClick={(e) => e.stopPropagation()}>
        {/* header */}
        <div className="sticky top-0 z-10 flex items-center justify-between border-b-[4px] border-ink bg-dex px-5 py-3 text-white">
          <div className="flex items-center gap-3">
            <span className="font-pixel text-xs">#{String(p.num).padStart(4, '0')}</span>
            <h3 className="text-2xl font-black [text-shadow:2px_2px_0_#16161d]">{p.name}</h3>
            <div className="hidden gap-1 sm:flex">{p.types.map((t) => <TypeBadge key={t} type={t} />)}</div>
          </div>
          <button onClick={onClose} className="grid size-9 cursor-pointer place-items-center rounded-full border-[3px] border-ink bg-white text-ink" aria-label="Close"><X size={18} /></button>
        </div>

        <div className="grid grid-cols-1 gap-6 p-4 sm:p-5 md:grid-cols-[320px_1fr]">
          {/* left column */}
          <div className="space-y-4">
            <div className="card overflow-hidden">
              <div className="scanlines relative grid h-64 place-items-center bg-screen">
                <Sprite key={spriteUrl} src={spriteUrl} fallback={shiny ? p.sprites.shiny : p.sprites.front} alt={p.name} className={`max-h-56 max-w-[85%] object-contain ${kind === 'artwork' || kind === 'home' ? '' : 'scale-150'}`} />
                {p.tier && <span className="absolute top-2 right-2 rounded-md border-2 border-ink bg-white px-1.5 py-0.5 font-pixel text-[8px]">{p.tier}</span>}
              </div>
              <div className="flex flex-wrap gap-1 border-t-[3px] border-ink p-2">
                {(['animated', 'front', 'back', 'artwork', 'home'] as SpriteKind[]).map((k) => (
                  <button key={k} onClick={() => setKind(k)} className={`cursor-pointer rounded-lg border-2 border-ink px-2 py-0.5 text-xs font-bold capitalize ${kind === k ? 'bg-ink text-white' : 'bg-white'}`}>{k}</button>
                ))}
              </div>
              <div className="flex gap-2 border-t-[3px] border-ink p-2">
                <button className="btn flex-1 bg-gold px-2 py-1 text-sm" onClick={() => setShiny((s) => !s)}><Sparkles size={15} />{shiny ? 'Normal' : 'Shiny'}</button>
                <button className="btn flex-1 bg-lens px-2 py-1 text-sm" onClick={() => new Audio(p.cry).play().catch(() => {})}><Volume2 size={15} />Cry</button>
              </div>
            </div>

            <div className="card space-y-1.5 p-4 text-sm">
              {[
                ['Height', `${p.heightm} m`],
                ['Weight', `${p.weightkg} kg`],
                ['Gender', gender],
                ['Egg groups', p.eggGroups?.join(', ') ?? '-'],
                ['Colour', p.color ?? '-'],
                ['Generation', `Gen ${p.gen}`],
                ['Tiers', [p.tier, p.doublesTier && `Doubles ${p.doublesTier}`, p.natDexTier && `NatDex ${p.natDexTier}`].filter(Boolean).join(' · ') || '-'],
                ...(p.requiredItem ? [['Requires', p.requiredItem]] : []),
                ...(p.isNonstandard ? [['Status', p.isNonstandard]] : []),
                ...(p.tags?.length ? [['Tags', p.tags.join(', ')]] : []),
              ].map(([k, v]) => (
                <div key={k} className="flex justify-between gap-3 border-b border-dashed border-ink/15 pb-1.5 last:border-0">
                  <span className="font-bold text-ink/60">{k}</span>
                  <span className="text-right font-semibold">{v}</span>
                </div>
              ))}
            </div>

            <Code title="usage.ts" code={`import { ${p.exportName} } from '@hum2a/pokemon.js';\n\n${p.exportName}.baseStats.spe; // ${p.baseStats.spe}\n${p.exportName}.abilityList;   // ${p.abilityList.length} abilities`} />
          </div>

          {/* right column */}
          <div className="space-y-5">
            <div className="card p-4">
              <div className="mb-3 flex items-center justify-between">
                <h4 className="font-pixel text-[10px]">BASE STATS</h4>
                <span className="font-mono text-sm font-bold">BST {p.bst}</span>
              </div>
              <div className="space-y-2">
                {(Object.keys(p.baseStats) as StatID[]).map((s) => (
                  <StatBar key={s} stat={s} label={STAT_NAMES[s]} value={p.baseStats[s]} extra={<span className="hidden w-20 text-right font-mono text-[11px] text-ink/50 sm:block">{range[s].min}–{range[s].max}</span>} />
                ))}
              </div>
              <p className="mt-2 text-right text-[11px] text-ink/50">Lv. 100 stat range</p>
            </div>

            <div className="card p-4">
              <h4 className="mb-3 font-pixel text-[10px]">TYPE MATCHUPS (DEFENDING)</h4>
              <div className="grid grid-cols-6 gap-1.5 sm:grid-cols-9">
                {TYPES.map((t) => {
                  const m = p.matchups.multipliers[t];
                  const bg = m === 0 ? '#16161d' : m >= 4 ? '#dc0a2d' : m >= 2 ? '#ff8a8a' : m <= 0.25 ? '#2f9e44' : m < 1 ? '#8ce99a' : '#fff';
                  return (
                    <div key={t} className="flex flex-col items-center gap-0.5">
                      <TypeBadge type={t} size="xs" />
                      <span className="w-full rounded border-2 border-ink text-center font-mono text-xs font-bold" style={{ background: bg, color: m === 0 ? '#fff' : '#16161d' }}>
                        {m === 0.25 ? '¼' : m === 0.5 ? '½' : m}×
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="card p-4">
              <h4 className="mb-3 font-pixel text-[10px]">ABILITIES</h4>
              <div className="space-y-2">
                {abilities.map((a) => (
                  <div key={a.id} className="rounded-xl border-2 border-ink bg-cream p-2.5">
                    <div className="font-extrabold">{a.name} {a.name === hidden && <span className="ml-1 rounded bg-ink px-1.5 py-0.5 text-[10px] text-white uppercase">Hidden</span>}</div>
                    <p className="text-sm text-ink/70">{a.shortDesc}</p>
                  </div>
                ))}
              </div>
            </div>

            <div className="card p-4">
              <h4 className="mb-3 font-pixel text-[10px]">EVOLUTION</h4>
              <EvoTree node={chain} current={p} onOpen={onOpen} />
              {formes.length > 1 && (
                <>
                  <h4 className="mt-5 mb-2 font-pixel text-[10px]">FORMES</h4>
                  <div className="flex flex-wrap gap-2">
                    {formes.map((f) => (
                      <button key={f.id} onClick={() => onOpen(f)} className={`flex cursor-pointer items-center gap-1 rounded-xl border-2 border-ink px-2 py-1 text-sm font-bold ${f.id === p.id ? 'bg-gold' : 'bg-white hover:bg-cream'}`}>
                        <Sprite src={f.sprites.front} alt={f.name} className="size-8 object-contain" />
                        {f.forme || 'Base'}
                      </button>
                    ))}
                  </div>
                </>
              )}
            </div>

            <div className="card p-4">
              <div className="mb-3 flex items-center justify-between">
                <h4 className="font-pixel text-[10px]">MOVES</h4>
                <div className="flex gap-1">
                  <button onClick={() => setTab('level')} className={`cursor-pointer rounded-lg border-2 border-ink px-2 py-0.5 text-xs font-bold ${tab === 'level' ? 'bg-ink text-white' : 'bg-white'}`}>Level-up (Gen {learnGen})</button>
                  <button onClick={() => setTab('all')} className={`cursor-pointer rounded-lg border-2 border-ink px-2 py-0.5 text-xs font-bold ${tab === 'all' ? 'bg-ink text-white' : 'bg-white'}`}>All ({allMoves?.length ?? '…'})</button>
                </div>
              </div>
              {!levelMoves ? (
                <p className="animate-pulse text-sm text-ink/60">Loading learnset chunk…</p>
              ) : (
                <div className="max-h-80 overflow-y-auto rounded-xl border-2 border-ink">
                  <table className="w-full text-sm">
                    <thead className="sticky top-0 bg-ink text-left text-xs text-white">
                      <tr><th className="px-2 py-1.5">{tab === 'level' ? 'Lv' : 'How'}</th><th className="px-2">Move</th><th className="px-2">Type</th><th className="px-2">Cat</th><th className="px-2 text-right">Pow</th><th className="px-2 text-right">Acc</th></tr>
                    </thead>
                    <tbody>
                      {(tab === 'level'
                        ? levelMoves.map((x) => ({ key: x.level + x.move.id, how: String(x.level), move: x.move }))
                        : (allMoves ?? []).map((e) => ({ key: e.move.id, how: [...new Set(e.sources.filter((s) => s.gen === Math.max(...e.sources.map((z) => z.gen))).map((s) => ({ level: 'Lv', tm: 'TM', egg: 'Egg', tutor: 'Tutor', event: 'Event', restricted: 'Event', virtual: 'VC', dreamworld: 'DW' })[s.method]))].join('/') + ` · G${Math.max(...e.sources.map((s) => s.gen))}`, move: e.move }))
                      ).map(({ key, how, move }) => (
                        <tr key={key} className="border-t border-ink/10 odd:bg-cream/60" title={move.shortDesc}>
                          <td className="px-2 py-1 font-mono text-xs text-ink/60">{how}</td>
                          <td className="px-2 font-semibold">{move.name}</td>
                          <td className="px-2"><TypeBadge type={move.type} size="xs" /></td>
                          <td className="px-2 text-xs">{move.category}</td>
                          <td className="px-2 text-right font-mono">{move.basePower || '-'}</td>
                          <td className="px-2 text-right font-mono">{move.accuracy ?? '-'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function EvoTree({ node, current, onOpen }: { node: EvolutionNode; current: Pokemon; onOpen: (p: Pokemon) => void }) {
  const Stage = ({ n }: { n: EvolutionNode }) => (
    <button onClick={() => onOpen(n.pokemon)} className={`flex cursor-pointer flex-col items-center rounded-xl border-2 border-ink px-2 py-1 transition hover:-translate-y-0.5 ${n.pokemon.id === current.id || n.pokemon.name === current.baseSpecies ? 'bg-gold' : 'bg-white'}`}>
      <Sprite src={n.pokemon.sprites.front} alt={n.pokemon.name} className="size-14 object-contain" />
      <span className="text-xs font-bold">{n.pokemon.name}</span>
    </button>
  );
  if (!node.evolvesTo.length) return <div className="flex items-center gap-2"><Stage n={node} /><span className="text-sm text-ink/60">Does not evolve.</span></div>;
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Stage n={node} />
      <div className="flex flex-col gap-2">
        {node.evolvesTo.map((c) => (
          <div key={c.pokemon.id} className="flex items-center gap-2">
            <div className="flex flex-col items-center text-center">
              <ArrowRight size={18} />
              <span className="max-w-28 text-[10px] leading-tight font-semibold text-ink/60">{c.method}</span>
            </div>
            <EvoTree node={c} current={current} onOpen={onOpen} />
          </div>
        ))}
      </div>
    </div>
  );
}
