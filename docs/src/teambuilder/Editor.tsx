import {
  allNatures,
  getAbility,
  getItem,
  getMove,
  getNature,
  getPokemon,
  STAT_NAMES,
  STATS,
  toID,
  TYPES,
  type Move,
  type Pokemon,
  type PokemonSet,
  type StatID,
  type TypeName,
} from '@hum2a/pokemon.js';
import { getLearnset } from '@hum2a/pokemon.js/learnsets';
import {
  ChevronDown,
  ChevronUp,
  Plus,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Trash,
  TriangleExclamationPoint,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Sprite, TypeBadge } from '../components/ui';
import { changeSpeciesSet, clamp, safeStats, STAT_SHORT } from './model';
import { ItemPicker, ItemSprite, MovePicker, SpeciesPicker } from './pickers';

export interface SetEditorProps {
  set: PokemonSet;
  index: number;
  allSets: PokemonSet[];
  onChange: (next: PokemonSet) => void;
  onRemove: () => void;
  onMove: (dir: -1 | 1) => void;
}

/** Full editor for one set. Falls back to a repair screen if the species is unknown. */
export function SetEditor(props: SetEditorProps) {
  const pokemon = getPokemon(props.set.species);
  if (!pokemon) return <UnknownSetEditor {...props} />;
  return <KnownSetEditor {...props} pokemon={pokemon} />;
}

interface LegalMoves {
  moves: Move[];
  label: string;
  loading: boolean;
}

/** The learnset used by the move picker: Gen 9 when available, otherwise every generation. */
function useLegalMoves(p: Pokemon): LegalMoves {
  const [state, setState] = useState<LegalMoves & { forId: string }>({
    forId: '',
    moves: [],
    label: 'Gen 9',
    loading: true,
  });
  useEffect(() => {
    let live = true;
    (async () => {
      const gen9 = await getLearnset(p, { gen: 9 });
      let entries = gen9;
      let label = 'Gen 9';
      if (!entries.length) {
        entries = await getLearnset(p);
        label = 'all gens';
      }
      const seen = new Set<string>();
      const moves: Move[] = [];
      for (const entry of entries) {
        if (seen.has(entry.move.id)) continue;
        seen.add(entry.move.id);
        moves.push(entry.move);
      }
      moves.sort((a, b) => a.name.localeCompare(b.name));
      if (live) setState({ forId: p.id, moves, label, loading: false });
    })().catch(() => {
      if (live) setState({ forId: p.id, moves: [], label: 'Gen 9', loading: false });
    });
    return () => {
      live = false;
    };
  }, [p]);
  // A different species than the one loaded means the async learnset is still on its way.
  return state.forId === p.id ? state : { moves: [], label: 'Gen 9', loading: true };
}

function NumberInput({
  value,
  min,
  max,
  onChange,
  label,
  title,
  className = '',
}: {
  value: number;
  min: number;
  max: number;
  onChange: (value: number) => void;
  label: string;
  title?: string;
  className?: string;
}) {
  const [text, setText] = useState(String(value));
  const [focused, setFocused] = useState(false);
  const shown = focused ? text : String(value);

  const commit = (raw: string) => {
    if (raw.trim() === '') return;
    const n = Math.round(Number(raw));
    if (!Number.isFinite(n)) return;
    onChange(clamp(n, min, max));
  };

  return (
    <input
      type="number"
      inputMode="numeric"
      min={min}
      max={max}
      value={shown}
      aria-label={label}
      title={title}
      className={`no-spin border-2 border-ink bg-white font-mono font-bold outline-none focus:ring-2 focus:ring-gold ${className}`}
      onFocus={() => {
        setFocused(true);
        setText(String(value));
      }}
      onChange={(e) => {
        setText(e.target.value);
        commit(e.target.value);
      }}
      onBlur={(e) => {
        const raw = e.target.value;
        const n = Math.round(Number(raw));
        const next = raw.trim() !== '' && Number.isFinite(n) ? clamp(n, min, max) : value;
        setFocused(false);
        if (next !== value) onChange(next);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
      }}
    />
  );
}

function FieldBox({ label, children, hint }: { label: string; children: ReactNode; hint?: ReactNode }) {
  return (
    <div className="min-w-0">
      <span className="mb-1 block text-[11px] font-bold tracking-wide text-ink/55 uppercase">{label}</span>
      {children}
      {hint && <div className="mt-1 text-[11px] leading-snug font-semibold text-ink/55">{hint}</div>}
    </div>
  );
}

function fixedGender(p: Pokemon): string | null {
  if (p.gender === 'M' || (p.genderRatio && p.genderRatio.M === 1)) return 'Always male';
  if (p.gender === 'F' || (p.genderRatio && p.genderRatio.F === 1)) return 'Always female';
  if (!p.genderRatio) return 'Genderless';
  return null;
}

function speciesNums(allSets: PokemonSet[], skipIndex: number): Set<number> {
  const nums = new Set<number>();
  allSets.forEach((s, i) => {
    if (i === skipIndex) return;
    const p = getPokemon(s.species);
    if (p) nums.add(p.num);
  });
  return nums;
}

type PickerState = null | { kind: 'species' } | { kind: 'item' } | { kind: 'move'; slot: number };

function KnownSetEditor({
  set,
  index,
  allSets,
  onChange,
  onRemove,
  onMove,
  pokemon: p,
}: SetEditorProps & { pokemon: Pokemon }) {
  const [picker, setPicker] = useState<PickerState>(null);
  const legal = useLegalMoves(p);
  const legalIds = useMemo(() => new Set(legal.moves.map((m) => m.id)), [legal.moves]);
  const legalKnown = !legal.loading && legal.moves.length > 0;
  const natures = useMemo(() => allNatures(), []);
  const otherNums = useMemo(() => speciesNums(allSets, index), [allSets, index]);

  const nat = set.nature ? getNature(set.nature) : undefined;
  const stats = safeStats(p, set);
  const evs = set.evs ?? {};
  const ivs = set.ivs ?? {};
  const evTotal = STATS.reduce((sum, s) => sum + (evs[s] ?? 0), 0);
  const count = allSets.length;

  const patch = (part: Partial<PokemonSet>) => onChange({ ...set, ...part });

  const setEv = (stat: StatID, raw: number) => {
    const cur = set.evs ?? {};
    const others = STATS.reduce((sum, s) => sum + (s === stat ? 0 : (cur[s] ?? 0)), 0);
    const value = Math.max(0, Math.min(252, Math.round(raw), 510 - others));
    onChange({ ...set, evs: { ...cur, [stat]: value } });
  };

  const setIv = (stat: StatID, raw: number) => {
    const cur = set.ivs ?? {};
    onChange({ ...set, ivs: { ...cur, [stat]: clamp(Math.round(raw), 0, 31) } });
  };

  const resetStats = () => {
    patch({
      evs: { hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0 },
      ivs: { hp: 31, atk: 31, def: 31, spa: 31, spd: 31, spe: 31 },
    });
  };

  const setMove = (slot: number, name: string) => {
    const arr = [0, 1, 2, 3].map((i) => set.moves[i] ?? '');
    arr[slot] = name;
    onChange({ ...set, moves: arr.filter(Boolean) });
  };

  const removeMove = (slot: number) => {
    onChange({ ...set, moves: set.moves.filter((_, i) => i !== slot) });
  };

  const usedFor = (slot: number) =>
    new Set(set.moves.filter((_, i) => i !== slot).map((m) => getMove(m)?.id ?? toID(m)));

  const item = set.item ? getItem(set.item) : undefined;
  const bigSprite = set.shiny ? p.sprites.animatedShiny : p.sprites.animated;
  const fallbackSprite = set.shiny ? p.sprites.shiny : p.sprites.front;

  const abilityNames = p.abilityList.slice();
  if (set.ability && !abilityNames.includes(set.ability)) abilityNames.unshift(set.ability);
  const currentAbility = set.ability ? getAbility(set.ability) : undefined;

  const natureNames = natures.map((n) => n.name);
  if (set.nature && !natureNames.includes(set.nature)) natureNames.unshift(set.nature);
  const natureSummary = nat
    ? `${nat.name}${nat.plus ? ` (+${STAT_SHORT[nat.plus]} −${STAT_SHORT[nat.minus!]})` : ' (neutral)'}`
    : set.nature
      ? `${set.nature} (unknown)`
      : 'Neutral';

  const teraOptions: string[] = [...TYPES];
  if (set.teraType && !teraOptions.includes(set.teraType)) teraOptions.push(set.teraType);
  const teraCurrent = set.teraType ?? '';
  const teraValid = TYPES.includes(teraCurrent as TypeName);
  const genderFixed = fixedGender(p);

  return (
    <>
      <div className="card overflow-hidden">
        {/* header */}
        <div className="flex flex-wrap items-center gap-3 border-b-[3px] border-ink bg-[#ffe9a8] p-4 sm:gap-4 sm:p-5">
          <div className="scanlines relative grid size-20 shrink-0 place-items-center overflow-hidden rounded-2xl border-[3px] border-ink bg-screen shadow-pop sm:size-28">
            <Sprite
              key={bigSprite}
              src={bigSprite}
              fallback={fallbackSprite}
              alt={p.name}
              className="max-h-16 max-w-[85%] scale-125 object-contain sm:max-h-24"
            />
            <span className="absolute top-1 left-1.5 font-pixel text-[6px] text-ink/70 sm:text-[7px]">
              #{String(p.num).padStart(4, '0')}
            </span>
            {set.shiny && <Sparkles size={11} className="absolute top-1.5 right-1.5 text-dex" />}
          </div>

          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <input
                value={set.name ?? ''}
                onChange={(e) => patch({ name: e.target.value })}
                placeholder={p.name}
                aria-label="Nickname"
                maxLength={24}
                spellCheck={false}
                className="min-w-0 flex-1 rounded-xl border-2 border-transparent bg-transparent px-1.5 py-0.5 text-xl leading-tight font-black outline-none transition placeholder:text-ink/40 hover:border-ink/20 focus:border-ink focus:bg-white sm:text-2xl"
              />
              <button
                type="button"
                onClick={() => patch({ shiny: !set.shiny })}
                aria-pressed={!!set.shiny}
                aria-label="Toggle shiny"
                title={set.shiny ? 'Shiny: yes' : 'Shiny: no'}
                className={`grid size-9 shrink-0 cursor-pointer place-items-center rounded-xl border-[3px] border-ink transition ${
                  set.shiny ? 'bg-gold shadow-pop' : 'bg-white hover:bg-gold/40'
                }`}
              >
                <Sparkles size={16} />
              </button>
            </div>

            <div className="mt-1.5 flex flex-wrap items-center gap-2 px-1.5">
              <span className="text-sm font-extrabold text-ink/70">{p.name}</span>
              {p.types.map((t) => (
                <TypeBadge key={t} type={t} size="xs" />
              ))}
              {p.tier && (
                <span className="rounded-md border-2 border-ink bg-white px-1.5 py-0.5 font-pixel text-[7px]">
                  {p.tier}
                </span>
              )}
              <span className="font-mono text-[11px] font-bold text-ink/55">BST {p.bst}</span>
            </div>
          </div>

          <div className="order-last flex w-full flex-wrap items-center gap-2 xl:order-none xl:w-auto xl:shrink-0">
            <button
              type="button"
              className="btn bg-white px-3 py-1 text-xs"
              onClick={() => setPicker({ kind: 'species' })}
            >
              <RefreshCw size={13} /> Change species
            </button>
            <button
              type="button"
              className="btn bg-white px-2.5 py-1 text-xs"
              onClick={() => onMove(-1)}
              disabled={index === 0}
              aria-label="Move up in team"
              title="Move up"
            >
              <ChevronUp size={14} />
            </button>
            <button
              type="button"
              className="btn bg-white px-2.5 py-1 text-xs"
              onClick={() => onMove(1)}
              disabled={index === count - 1}
              aria-label="Move down in team"
              title="Move down"
            >
              <ChevronDown size={14} />
            </button>
            <button
              type="button"
              className="btn ml-auto bg-white px-3 py-1 text-xs text-dex hover:bg-dex hover:text-white xl:ml-0"
              onClick={onRemove}
            >
              <Trash size={13} /> Remove
            </button>
          </div>
        </div>

        <div className="space-y-5 p-4 sm:p-5">
          {/* details */}
          <section>
            <h4 className="mb-2 font-pixel text-[10px]">DETAILS</h4>
            <div className="grid grid-cols-1 items-start gap-3 sm:grid-cols-2 xl:grid-cols-3">
              <FieldBox
                label="Item"
                hint={p.requiredItem ? <>Required for this forme: <b>{p.requiredItem}</b></> : undefined}
              >
                <button
                  type="button"
                  onClick={() => setPicker({ kind: 'item' })}
                  className="input flex cursor-pointer items-center gap-2 text-left hover:bg-cream"
                >
                  {item ? (
                    <ItemSprite item={item} className="size-6" />
                  ) : (
                    <span className="grid size-6 shrink-0 place-items-center rounded-md border-2 border-dashed border-ink/30 text-ink/30">
                      <X size={12} />
                    </span>
                  )}
                  <span className={`min-w-0 flex-1 truncate ${item || set.item ? 'font-bold' : 'font-semibold text-ink/40'}`}>
                    {item?.name ?? (set.item || 'No item')}
                  </span>
                  <ChevronDown size={16} className="shrink-0 text-ink/40" aria-hidden />
                </button>
              </FieldBox>

              <FieldBox label="Ability" hint={currentAbility?.shortDesc}>
                <select
                  className="input"
                  value={set.ability ?? ''}
                  onChange={(e) => patch({ ability: e.target.value })}
                >
                  {!set.ability && (
                    <option value="" disabled>
                      Select an ability…
                    </option>
                  )}
                  {abilityNames.map((a) => (
                    <option key={a} value={a}>
                      {a}
                      {!p.abilityList.includes(a) ? ' (not available)' : p.abilities.H === a ? ' (Hidden)' : ''}
                    </option>
                  ))}
                </select>
              </FieldBox>

              <FieldBox label="Nature">
                <select
                  className="input"
                  value={set.nature ?? 'Hardy'}
                  onChange={(e) => patch({ nature: e.target.value })}
                >
                  {natureNames.map((name) => {
                    const n = getNature(name);
                    const note = n ? (n.plus ? ` (+${STAT_SHORT[n.plus]}, −${STAT_SHORT[n.minus!]})` : ' (neutral)') : ' (unknown)';
                    return (
                      <option key={name} value={name}>
                        {name}
                        {note}
                      </option>
                    );
                  })}
                </select>
              </FieldBox>

              <FieldBox label="Tera type">
                <div className="flex items-center gap-2">
                  <select
                    className="input min-w-0 flex-1"
                    value={teraCurrent}
                    onChange={(e) => patch({ teraType: e.target.value || undefined })}
                  >
                    <option value="">— None —</option>
                    {teraOptions.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                  {teraValid && <TypeBadge type={teraCurrent} size="sm" />}
                </div>
              </FieldBox>

              <FieldBox label="Level">
                <NumberInput
                  value={set.level ?? 100}
                  min={1}
                  max={100}
                  onChange={(v) => patch({ level: v })}
                  label="Level"
                  className="w-full rounded-xl px-3 py-2 text-center text-sm"
                />
              </FieldBox>

              <FieldBox label="Gender">
                {genderFixed ? (
                  <div className="input flex items-center bg-cream font-bold text-ink/50">{genderFixed}</div>
                ) : (
                  <select
                    className="input"
                    value={set.gender ?? ''}
                    onChange={(e) => patch({ gender: e.target.value as '' | 'M' | 'F' })}
                  >
                    <option value="">Random</option>
                    <option value="M">Male ♂</option>
                    <option value="F">Female ♀</option>
                  </select>
                )}
              </FieldBox>
            </div>
          </section>

          {/* stats */}
          <section>
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <h4 className="font-pixel text-[10px]">STATS</h4>
              <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold">
                <span className={`rounded-md border-2 border-ink px-1.5 py-0.5 ${evTotal > 510 ? 'bg-dex text-white' : 'bg-white text-ink/60'}`}>
                  EVs {evTotal} / 510
                </span>
                <span className="text-ink/60">
                  Lv {set.level ?? 100} · {natureSummary}
                </span>
                <button
                  type="button"
                  onClick={resetStats}
                  title="Reset EVs to 0 and IVs to 31"
                  className="inline-flex cursor-pointer items-center gap-1 rounded-lg border-2 border-ink bg-white px-2 py-0.5 font-bold transition hover:bg-gold"
                >
                  <RotateCcw size={11} /> Reset
                </button>
              </div>
            </div>

            <div className="rounded-2xl border-[3px] border-ink bg-cream p-2.5 sm:p-3">
              <div className="mb-1 hidden items-center gap-1.5 px-0.5 text-[10px] font-bold text-ink/40 uppercase sm:flex sm:gap-2">
                <span className="w-8">Stat</span>
                <span className="w-7 text-right">Base</span>
                <span className="flex-1">EV</span>
                <span className="w-11 text-center">EV</span>
                <span className="w-9 text-center">IV</span>
                <span className="w-10 text-right">Stat</span>
              </div>
              <div className="space-y-1.5">
                {STATS.map((s) => {
                  const others = evTotal - (evs[s] ?? 0);
                  const evMax = Math.max(0, Math.min(252, 510 - others));
                  const plus = nat?.plus === s;
                  const minus = nat?.minus === s;
                  return (
                    <div key={s} className="flex items-center gap-1.5 sm:gap-2">
                      <span className="w-8 shrink-0 text-xs font-extrabold" title={STAT_NAMES[s]}>
                        {STAT_SHORT[s]}
                      </span>
                      <span
                        className="hidden w-7 shrink-0 text-right font-mono text-[11px] font-semibold text-ink/45 sm:inline"
                        title="Base stat"
                      >
                        {p.baseStats[s]}
                      </span>
                      <input
                        type="range"
                        min={0}
                        max={252}
                        step={4}
                        value={Math.min(252, evs[s] ?? 0)}
                        onChange={(e) => setEv(s, Number(e.target.value))}
                        className="min-w-0 flex-1 accent-dex"
                        aria-label={`${STAT_NAMES[s]} EVs`}
                      />
                      <NumberInput
                        value={evs[s] ?? 0}
                        min={0}
                        max={evMax}
                        onChange={(v) => setEv(s, v)}
                        label={`${STAT_NAMES[s]} EVs`}
                        className="w-11 shrink-0 rounded-lg px-1 py-1 text-center text-xs"
                      />
                      <NumberInput
                        value={ivs[s] ?? 31}
                        min={0}
                        max={31}
                        onChange={(v) => setIv(s, v)}
                        label={`${STAT_NAMES[s]} IVs`}
                        title="IV"
                        className="w-9 shrink-0 rounded-lg px-0.5 py-1 text-center text-xs"
                      />
                      <span
                        className={`w-10 shrink-0 text-right font-mono text-sm font-black ${
                          plus ? 'text-[#1d7a30]' : minus ? 'text-dex' : ''
                        }`}
                        title={plus ? 'Boosted by nature' : minus ? 'Hindered by nature' : undefined}
                      >
                        {stats ? stats[s] : '—'}
                        {plus && <span className="ml-0.5 text-[8px]">▲</span>}
                        {minus && <span className="ml-0.5 text-[8px]">▼</span>}
                      </span>
                    </div>
                  );
                })}
              </div>
              {evTotal > 510 && (
                <p className="mt-2 text-xs font-bold text-dex">
                  EV total is {evTotal}. Lower it to 510 or less to see the stats.
                </p>
              )}
            </div>
          </section>

          {/* moves */}
          <section>
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <h4 className="font-pixel text-[10px]">MOVES</h4>
              <span className={`text-[11px] font-bold ${set.moves.length > 4 ? 'text-dex' : 'text-ink/50'}`}>
                {set.moves.length}/4 ·{' '}
                {legal.loading
                  ? 'Loading learnset…'
                  : legal.moves.length
                    ? `${legal.label === 'Gen 9' ? 'Gen 9' : 'All-gen'} learnset loaded`
                    : 'All moves · no learnset data'}
              </span>
            </div>

            <div className="space-y-2">
              {[0, 1, 2, 3].map((slot) => {
                const rawName = set.moves[slot] ?? '';
                const move = rawName ? getMove(rawName) : undefined;
                const illegal = !!move && legalKnown && !legalIds.has(move.id);
                return (
                  <div key={slot} className="flex items-stretch gap-2">
                    <button
                      type="button"
                      onClick={() => setPicker({ kind: 'move', slot })}
                      className={`flex min-w-0 flex-1 items-start gap-2.5 rounded-xl border-[3px] px-3 py-2 text-left transition ${
                        rawName
                          ? 'border-ink bg-white hover:-translate-y-0.5 hover:shadow-pop'
                          : 'border-dashed border-ink/35 bg-cream/50 hover:border-ink hover:bg-white'
                      }`}
                    >
                      {rawName ? (
                        <>
                          <span className="mt-0.5 shrink-0">
                            {move ? (
                              <TypeBadge type={move.type} size="xs" />
                            ) : (
                              <span className="inline-block rounded-md border-2 border-ink bg-ink px-1.5 py-0.5 text-[10px] font-bold text-white">
                                ?
                              </span>
                            )}
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className={`block truncate font-extrabold ${move ? '' : 'text-dex'}`}>
                              {move?.name ?? rawName}
                            </span>
                            {move ? (
                              <span className="mt-0.5 block truncate text-[11px] font-semibold text-ink/55">
                                {move.category}
                                {move.basePower ? ` · ${move.basePower} BP` : ''}
                                {move.accuracy != null ? ` · ${move.accuracy}%` : ''}
                                {move.shortDesc ? ` · ${move.shortDesc}` : ''}
                              </span>
                            ) : (
                              <span className="mt-0.5 block text-[11px] font-bold text-dex">Unknown move</span>
                            )}
                            {illegal && (
                              <span className="mt-0.5 flex items-center gap-1 text-[11px] font-bold text-dex">
                                <TriangleExclamationPoint size={12} /> Not in {p.name}’s learnset
                              </span>
                            )}
                          </span>
                        </>
                      ) : (
                        <span className="flex w-full items-center gap-2 py-0.5 font-bold text-ink/45">
                          <Plus size={16} /> Add move
                          <span className="ml-auto font-mono text-[10px] text-ink/30">#{slot + 1}</span>
                        </span>
                      )}
                    </button>
                    {rawName && (
                      <button
                        type="button"
                        onClick={() => removeMove(slot)}
                        aria-label={`Remove ${move?.name ?? rawName}`}
                        title="Remove move"
                        className="grid w-10 shrink-0 cursor-pointer place-items-center rounded-xl border-[3px] border-ink bg-white transition hover:bg-dex hover:text-white"
                      >
                        <X size={16} />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        </div>
      </div>

      {picker?.kind === 'species' && (
        <SpeciesPicker
          title="Change species"
          subtitle={`Replacing ${p.name}`}
          current={p}
          excludeNums={otherNums}
          onPick={(next) => {
            onChange(changeSpeciesSet(set, next));
            setPicker(null);
          }}
          onClose={() => setPicker(null)}
        />
      )}
      {picker?.kind === 'item' && (
        <ItemPicker
          current={set.item ?? ''}
          requiredItem={p.requiredItem}
          onPick={(name) => {
            patch({ item: name });
            setPicker(null);
          }}
          onClose={() => setPicker(null)}
        />
      )}
      {picker?.kind === 'move' && (
        <MovePicker
          pokemon={p}
          slot={picker.slot}
          current={set.moves[picker.slot]}
          used={usedFor(picker.slot)}
          legal={legal.moves}
          legalLabel={legal.label}
          legalLoading={legal.loading}
          onPick={(move) => {
            setMove(picker.slot, move.name);
            setPicker(null);
          }}
          onClose={() => setPicker(null)}
        />
      )}
    </>
  );
}

function UnknownSetEditor({ set, index, allSets, onChange, onRemove, onMove }: SetEditorProps) {
  const [open, setOpen] = useState(false);
  const exclude = useMemo(() => speciesNums(allSets, index), [allSets, index]);
  const count = allSets.length;
  return (
    <>
      <div className="card overflow-hidden">
        <div className="flex flex-col items-center gap-3 p-8 text-center">
          <div className="grid size-20 place-items-center rounded-2xl border-[3px] border-ink bg-gold shadow-pop">
            <TriangleExclamationPoint size={34} />
          </div>
          <div>
            <p className="font-pixel text-[8px] text-ink/45">SLOT {index + 1}</p>
            <h3 className="mt-1 text-2xl font-black break-all">Unknown Pokémon: “{set.species}”</h3>
            <p className="mx-auto mt-1 max-w-md text-sm font-semibold text-ink/60">
              This set came from an import and the species wasn’t recognised. Choose a species to keep the set, or
              remove the slot.
            </p>
          </div>
          <div className="flex flex-wrap justify-center gap-2">
            <button type="button" className="btn bg-gold" onClick={() => setOpen(true)}>
              <RefreshCw size={16} /> Choose species
            </button>
            <button
              type="button"
              className="btn bg-white px-2.5"
              onClick={() => onMove(-1)}
              disabled={index === 0}
              aria-label="Move up in team"
              title="Move up"
            >
              <ChevronUp size={16} />
            </button>
            <button
              type="button"
              className="btn bg-white px-2.5"
              onClick={() => onMove(1)}
              disabled={index === count - 1}
              aria-label="Move down in team"
              title="Move down"
            >
              <ChevronDown size={16} />
            </button>
            <button
              type="button"
              className="btn bg-white text-dex hover:bg-dex hover:text-white"
              onClick={onRemove}
            >
              <Trash size={16} /> Remove
            </button>
          </div>
        </div>
      </div>
      {open && (
        <SpeciesPicker
          title="Change species"
          subtitle={`Slot ${index + 1} of ${count}`}
          excludeNums={exclude}
          onPick={(p) => {
            onChange(changeSpeciesSet(set, p));
            setOpen(false);
          }}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}
