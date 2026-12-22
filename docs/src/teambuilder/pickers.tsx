import {
  allItems,
  allMoves,
  allPokemon,
  getMove,
  getPokemon,
  searchItems,
  searchPokemon,
  TYPES,
  type Item,
  type Move,
  type Pokemon,
  type TypeName,
} from '@hum2a/pokemon.js';
import { Check, Search, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Sprite, TypeBadge } from '../components/ui';

/** Close the topmost picker on Escape without also closing the teambuilder behind it. */
export function useEscape(onClose: () => void) {
  const ref = useRef(onClose);
  useEffect(() => {
    ref.current = onClose;
  }, [onClose]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      e.stopPropagation();
      ref.current();
    };
    document.addEventListener('keydown', onKey, true);
    return () => document.removeEventListener('keydown', onKey, true);
  }, []);
}

export function ItemSprite({ item, className = 'size-7' }: { item: Item; className?: string }) {
  return (
    <img
      key={item.sprite}
      src={item.sprite}
      alt=""
      loading="lazy"
      className={`pixelated shrink-0 object-contain ${className}`}
      onError={(e) => {
        e.currentTarget.style.visibility = 'hidden';
      }}
    />
  );
}

interface PickerShellProps {
  title: string;
  subtitle?: ReactNode;
  placeholder: string;
  search: string;
  onSearch: (value: string) => void;
  onClose: () => void;
  onEnter?: () => void;
  toolbar?: ReactNode;
  footer?: ReactNode;
  maxWidth?: string;
  children: ReactNode;
}

export function PickerShell({
  title,
  subtitle,
  placeholder,
  search,
  onSearch,
  onClose,
  onEnter,
  toolbar,
  footer,
  maxWidth = 'max-w-2xl',
  children,
}: PickerShellProps) {
  useEscape(onClose);
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    inputRef.current?.focus();
  }, []);
  return (
    <div
      className="fixed inset-0 z-[70] flex items-end justify-center bg-ink/60 p-0 backdrop-blur-sm sm:items-center sm:p-6"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={`flex max-h-[92vh] w-full ${maxWidth} flex-col overflow-hidden rounded-t-3xl border-[4px] border-ink bg-cream shadow-[10px_10px_0_0_#16161d] sm:rounded-3xl`}
      >
        <div className="flex items-center justify-between gap-3 border-b-[4px] border-ink bg-dex px-4 py-3 text-white sm:px-5">
          <div className="min-w-0">
            <h3 className="truncate text-xl leading-tight font-black [text-shadow:2px_2px_0_#16161d]">{title}</h3>
            {subtitle && <p className="mt-0.5 truncate text-xs font-semibold text-white/75">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="grid size-9 shrink-0 cursor-pointer place-items-center rounded-full border-[3px] border-ink bg-white text-ink transition hover:bg-gold"
          >
            <X size={18} />
          </button>
        </div>
        <div className="space-y-3 border-b-[3px] border-ink bg-white p-3 sm:p-4">
          <div className="relative">
            <Search className="absolute top-1/2 left-3 -translate-y-1/2 text-ink/40" size={18} />
            <input
              ref={inputRef}
              className="input pl-10 pr-9"
              placeholder={placeholder}
              value={search}
              onChange={(e) => onSearch(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && onEnter) {
                  e.preventDefault();
                  onEnter();
                }
              }}
              aria-label={placeholder}
              spellCheck={false}
              autoComplete="off"
            />
            {search && (
              <button
                type="button"
                onClick={() => {
                  onSearch('');
                  inputRef.current?.focus();
                }}
                aria-label="Clear search"
                className="absolute top-1/2 right-2 grid size-7 -translate-y-1/2 cursor-pointer place-items-center rounded-lg text-ink/40 hover:bg-cream hover:text-ink"
              >
                <X size={16} />
              </button>
            )}
          </div>
          {toolbar}
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-3 sm:p-4">{children}</div>
        {footer && <div className="border-t-[3px] border-ink bg-white px-4 py-2.5">{footer}</div>}
      </div>
    </div>
  );
}

// ---------------- species ----------------

interface SpeciesPickerProps {
  title?: string;
  subtitle?: ReactNode;
  current?: Pokemon;
  excludeNums?: Set<number>;
  onPick: (p: Pokemon) => void;
  onClose: () => void;
}

export function SpeciesPicker({
  title = 'Choose a Pokémon',
  subtitle,
  current,
  excludeNums,
  onPick,
  onClose,
}: SpeciesPickerProps) {
  const [query, setQuery] = useState('');
  const [formes, setFormes] = useState(false);
  const [limit, setLimit] = useState(48);
  const changeQuery = (value: string) => {
    setQuery(value);
    setLimit(48);
  };
  const toggleFormes = (value: boolean) => {
    setFormes(value);
    setLimit(48);
  };

  const q = query.trim();
  const results = useMemo(() => {
    if (q) {
      if (/^#?\d+$/.test(q)) {
        const exact = getPokemon(Number(q.replace('#', '')));
        const rest = searchPokemon(q, 400)
          .map((r) => r.item)
          .filter((p) => p.id !== exact?.id);
        return exact ? [exact, ...rest] : rest;
      }
      return searchPokemon(q, 500).map((r) => r.item);
    }
    const all = allPokemon();
    return formes ? all : all.filter((p) => !p.forme);
  }, [q, formes]);

  const visible = results.slice(0, limit);
  const exclude = excludeNums ?? new Set<number>();

  return (
    <PickerShell
      title={title}
      subtitle={subtitle}
      placeholder="Search Pokémon: pikachu, zard, #445…"
      search={query}
      onSearch={changeQuery}
      onClose={onClose}
      maxWidth="max-w-4xl"
      toolbar={
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs font-bold text-ink/50">
            {results.length} POKéMON
            {exclude.size > 0 ? ' · greyed out = already on this team' : ''}
          </p>
          {!q && (
            <label className="flex cursor-pointer items-center gap-2 text-sm font-bold select-none">
              <input
                type="checkbox"
                className="size-4 accent-dex"
                checked={formes}
                onChange={(e) => toggleFormes(e.target.checked)}
              />
              Include formes
            </label>
          )}
        </div>
      }
    >
      {visible.length ? (
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 md:grid-cols-4">
          {visible.map((p) => {
            const disabled = exclude.has(p.num);
            const isCurrent = current?.id === p.id;
            return (
              <button
                key={p.id}
                type="button"
                disabled={disabled}
                onClick={() => onPick(p)}
                title={`${p.name}${p.tier ? ` · ${p.tier}` : ''}`}
                className={`group relative flex flex-col items-center rounded-2xl border-[3px] border-ink px-2 pt-4 pb-2 text-ink transition ${
                  disabled
                    ? 'cursor-not-allowed border-ink/30 bg-cream/70 opacity-40'
                    : isCurrent
                      ? 'cursor-pointer bg-gold shadow-pop'
                      : 'cursor-pointer bg-white hover:-translate-y-1 hover:bg-screen/50 hover:shadow-pop'
                }`}
              >
                <span className="absolute top-1 left-2 font-pixel text-[7px] text-ink/35">
                  #{String(p.num).padStart(4, '0')}
                </span>
                {isCurrent && (
                  <span className="absolute top-1 right-1 flex items-center gap-0.5 rounded-md border border-ink bg-ink px-1 py-0.5 text-[9px] font-bold text-white">
                    <Check size={9} /> NOW
                  </span>
                )}
                {disabled && (
                  <span className="absolute top-1 right-1 rounded-md border border-ink bg-ink px-1 py-0.5 text-[9px] font-bold text-white">
                    ON TEAM
                  </span>
                )}
                <Sprite
                  src={p.sprites.front}
                  fallback={p.sprites.artwork}
                  alt={p.name}
                  className="size-16 object-contain transition group-hover:scale-110"
                />
                <span className="mt-1.5 line-clamp-2 text-center text-xs leading-tight font-extrabold sm:text-sm">
                  {p.name}
                </span>
                <span className="mt-0.5 font-mono text-[10px] font-bold text-ink/45">BST {p.bst}</span>
                <span className="mt-1 flex flex-wrap justify-center gap-0.5">
                  {p.types.map((t) => (
                    <TypeBadge key={t} type={t} size="xs" />
                  ))}
                </span>
              </button>
            );
          })}
        </div>
      ) : (
        <div className="flex flex-col items-center gap-2 p-10 text-center">
          <div className="grid size-14 place-items-center rounded-2xl border-[3px] border-ink bg-gold">
            <Search size={24} />
          </div>
          <p className="text-lg font-black">No Pokémon match “{q}”.</p>
          <p className="max-w-sm text-sm font-semibold text-ink/55">
            Try a species name, a dex number like #445, or a forme like “charizard mega”.
          </p>
        </div>
      )}
      {results.length > limit && (
        <div className="mt-4 flex flex-wrap justify-center gap-2">
          <button type="button" className="btn bg-white" onClick={() => setLimit((l) => l + 60)}>
            Show 60 more
          </button>
          <button type="button" className="btn bg-ink text-white" onClick={() => setLimit(results.length)}>
            Show all {results.length}
          </button>
        </div>
      )}
    </PickerShell>
  );
}

// ---------------- items ----------------

interface ItemPickerProps {
  current?: string;
  requiredItem?: string;
  onPick: (itemName: string) => void;
  onClose: () => void;
}

export function ItemPicker({ current, requiredItem, onPick, onClose }: ItemPickerProps) {
  const [query, setQuery] = useState('');
  const [showAll, setShowAll] = useState(false);
  const [limit, setLimit] = useState(80);
  const changeQuery = (value: string) => {
    setQuery(value);
    setLimit(80);
  };
  const toggleAll = (value: boolean) => {
    setShowAll(value);
    setLimit(80);
  };

  const q = query.trim();
  const results = useMemo(() => {
    const keep = (i: Item) => !i.isPokeball && (showAll || !i.isNonstandard);
    if (q) return searchItems(q, 400).map((r) => r.item).filter(keep);
    return allItems()
      .filter(keep)
      .slice()
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [q, showAll]);

  const visible = results.slice(0, limit);

  return (
    <PickerShell
      title="Choose an item"
      subtitle={requiredItem ? `${requiredItem} is required for this forme` : 'Hold items, berries, choice items and more'}
      placeholder="Search items: leftovers, choice scarf, berry…"
      search={query}
      onSearch={changeQuery}
      onClose={onClose}
      maxWidth="max-w-2xl"
      onEnter={() => {
        if (visible[0]) onPick(visible[0].name);
      }}
      toolbar={
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs font-bold text-ink/50">{results.length} ITEMS</p>
          <label className="flex cursor-pointer items-center gap-2 text-sm font-bold select-none">
            <input
              type="checkbox"
              className="size-4 accent-dex"
              checked={showAll}
              onChange={(e) => toggleAll(e.target.checked)}
            />
            Include past / unobtainable items
          </label>
        </div>
      }
      footer={
        <p className="text-xs font-semibold text-ink/55">
          Showing {showAll ? 'all' : 'standard'} held items. Press Enter to pick the first match.
        </p>
      }
    >
      <button
        type="button"
        onClick={() => onPick('')}
        className={`mb-2 flex w-full items-center gap-3 rounded-xl border-2 border-ink px-2.5 py-2 text-left transition ${
          !current ? 'bg-gold shadow-pop' : 'bg-white hover:bg-cream'
        }`}
      >
        <span className="grid size-7 shrink-0 place-items-center rounded-lg border-2 border-dashed border-ink/40 text-ink/40">
          <X size={14} />
        </span>
        <span className="font-extrabold">No item</span>
        {!current && (
          <span className="ml-auto rounded bg-ink px-1.5 py-0.5 font-pixel text-[7px] text-white">CURRENT</span>
        )}
      </button>

      {visible.length ? (
        <div className="space-y-1.5">
          {visible.map((item) => {
            const isCurrent = item.name === current;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onPick(item.name)}
                className={`flex w-full items-start gap-2.5 rounded-xl border-2 border-ink px-2.5 py-2 text-left transition ${
                  isCurrent ? 'bg-gold shadow-pop' : 'bg-white hover:bg-cream'
                }`}
              >
                <ItemSprite item={item} className="mt-0.5 size-7" />
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                    <span className="font-extrabold">{item.name}</span>
                    {isCurrent && (
                      <span className="rounded bg-ink px-1.5 py-0.5 font-pixel text-[7px] text-white">CURRENT</span>
                    )}
                    {item.isNonstandard && (
                      <span className="rounded border border-ink/30 bg-cream px-1.5 py-0.5 text-[10px] font-bold text-ink/55">
                        {item.isNonstandard}
                      </span>
                    )}
                  </span>
                  {item.shortDesc && (
                    <span className="mt-0.5 block text-xs leading-snug text-ink/65">{item.shortDesc}</span>
                  )}
                </span>
              </button>
            );
          })}
        </div>
      ) : (
        <p className="p-8 text-center text-sm font-bold text-ink/55">
          No items match “{q}”. {!showAll && 'Try including past items.'}
        </p>
      )}

      {results.length > limit && (
        <div className="mt-4 flex justify-center">
          <button type="button" className="btn bg-white" onClick={() => setLimit((l) => l + 80)}>
            Show more ({results.length - limit} left)
          </button>
        </div>
      )}
    </PickerShell>
  );
}

// ---------------- moves ----------------

function moveSearchText(m: Move): string {
  return `${m.name} ${m.type} ${m.category}`.toLowerCase();
}

interface MovePickerProps {
  pokemon: Pokemon;
  slot: number;
  current?: string;
  used: Set<string>;
  legal: Move[];
  legalLabel: string;
  legalLoading: boolean;
  onPick: (move: Move) => void;
  onClose: () => void;
}

export function MovePicker({
  pokemon,
  slot,
  current,
  used,
  legal,
  legalLabel,
  legalLoading,
  onPick,
  onClose,
}: MovePickerProps) {
  const [tab, setTab] = useState<'legal' | 'all'>('legal');
  const [query, setQuery] = useState('');
  const [type, setType] = useState<TypeName | ''>('');
  const all = useMemo(
    () =>
      allMoves()
        .filter((m) => !m.isZ && !m.isMax)
        .slice()
        .sort((a, b) => a.name.localeCompare(b.name)),
    [],
  );
  const legalEmpty = !legalLoading && legal.length === 0;
  const effectiveTab: 'legal' | 'all' = tab === 'legal' && !legalEmpty ? 'legal' : 'all';
  const base = effectiveTab === 'legal' ? legal : all;
  const loading = effectiveTab === 'legal' && legalLoading;
  const currentMove = current ? getMove(current) : undefined;

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return base.filter(
      (m) => (!type || m.type === type) && (!q || moveSearchText(m).includes(q)),
    );
  }, [base, query, type]);

  const pickFirst = () => {
    const first = filtered.find((m) => !used.has(m.id));
    if (first) onPick(first);
  };

  return (
    <PickerShell
      title="Choose a move"
      subtitle={`${pokemon.name} · move slot ${slot + 1}`}
      placeholder="Search moves: bolt, fire, status…"
      search={query}
      onSearch={setQuery}
      onClose={onClose}
      onEnter={pickFirst}
      maxWidth="max-w-2xl"
      toolbar={
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex rounded-xl border-[3px] border-ink bg-cream p-0.5">
            <button
              type="button"
              onClick={() => setTab('legal')}
              disabled={legalEmpty}
              className={`cursor-pointer rounded-lg px-2.5 py-1 text-xs font-bold transition disabled:cursor-not-allowed disabled:opacity-45 ${
                effectiveTab === 'legal' ? 'bg-ink text-white' : 'hover:bg-white'
              }`}
            >
              Legal · {legalLoading ? '…' : legalLabel}
            </button>
            <button
              type="button"
              onClick={() => setTab('all')}
              className={`cursor-pointer rounded-lg px-2.5 py-1 text-xs font-bold transition ${
                effectiveTab === 'all' ? 'bg-ink text-white' : 'hover:bg-white'
              }`}
            >
              All moves
            </button>
          </div>
          <select
            className="input w-auto py-1 text-xs"
            value={type}
            onChange={(e) => setType(e.target.value as TypeName | '')}
            aria-label="Filter by type"
          >
            <option value="">All types</option>
            {TYPES.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
          <span className="ml-auto text-xs font-bold text-ink/50">{filtered.length} shown</span>
        </div>
      }
      footer={
        <p className="text-xs font-semibold text-ink/55">
          Press Enter to pick the first move. Moves already in this set are marked and can’t be picked twice.
        </p>
      }
    >
      {loading ? (
        <p className="animate-pulse p-8 text-center text-sm font-bold text-ink/55">
          Loading {pokemon.name}’s learnset…
        </p>
      ) : filtered.length ? (
        <div className="space-y-1.5">
          {filtered.map((m) => {
            const isCurrent = m.id === currentMove?.id;
            const disabled = used.has(m.id);
            return (
              <button
                key={m.id}
                type="button"
                disabled={disabled}
                onClick={() => onPick(m)}
                title={m.shortDesc}
                className={`flex w-full items-start gap-2.5 rounded-xl border-2 border-ink px-2.5 py-2 text-left transition ${
                  disabled
                    ? 'cursor-not-allowed bg-cream/60 opacity-45'
                    : isCurrent
                      ? 'cursor-pointer bg-gold shadow-pop'
                      : 'cursor-pointer bg-white hover:bg-cream'
                }`}
              >
                <span className="mt-0.5 shrink-0">
                  <TypeBadge type={m.type} size="xs" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                    <span className="font-extrabold">{m.name}</span>
                    {isCurrent && (
                      <span className="rounded bg-ink px-1.5 py-0.5 font-pixel text-[7px] text-white">CURRENT</span>
                    )}
                    {disabled && (
                      <span className="rounded border border-ink/40 bg-cream px-1.5 py-0.5 text-[10px] font-bold">
                        In moveset
                      </span>
                    )}
                    {m.isNonstandard && (
                      <span className="text-[10px] font-bold text-ink/45">{m.isNonstandard}</span>
                    )}
                  </span>
                  <span className="mt-0.5 block text-[11px] font-semibold text-ink/55">
                    {m.category}
                    {m.basePower ? ` · ${m.basePower} BP` : ''}
                    {m.accuracy != null ? ` · ${m.accuracy}%` : ''}
                    {m.priority ? ` · ${m.priority > 0 ? '+' : ''}${m.priority} priority` : ''}
                  </span>
                  {m.shortDesc && (
                    <span className="mt-0.5 block text-xs leading-snug text-ink/65">{m.shortDesc}</span>
                  )}
                </span>
              </button>
            );
          })}
        </div>
      ) : (
        <p className="p-8 text-center text-sm font-bold text-ink/55">No moves match your filters.</p>
      )}
    </PickerShell>
  );
}
