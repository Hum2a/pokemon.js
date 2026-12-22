import {
  exportTeam,
  getItem,
  getPokemon,
  parseTeam,
  randomTeam,
  TYPE_COLORS,
  type Pokemon,
  type PokemonSet,
} from '@hum2a/pokemon.js';
import {
  ArrowLeft,
  Check,
  CircleCheck,
  Copy,
  Dices,
  Download,
  Plus,
  Sparkles,
  Swords,
  Trash,
  TriangleExclamationPoint,
  Upload,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Sprite } from '../components/ui';
import { SetEditor } from './Editor';
import {
  copyText,
  freshSet,
  loadBuilderState,
  makeTeam,
  mapIndexAfterMove,
  normalizeImportedSet,
  reorder,
  safeFileName,
  TEAM_STORAGE_KEY,
  teamIssues,
  uniqueTeamName,
  type SavedTeam,
} from './model';
import { ItemSprite, SpeciesPicker, useEscape } from './pickers';

const SAMPLE_PASTE = `Pikachu @ Light Ball
Ability: Static
Tera Type: Electric
EVs: 252 SpA / 4 SpD / 252 Spe
Timid Nature
IVs: 0 Atk
- Thunderbolt
- Volt Switch
- Surf
- Grass Knot

Garchomp @ Choice Scarf
Ability: Rough Skin
Tera Type: Ground
EVs: 252 Atk / 4 SpD / 252 Spe
Jolly Nature
- Earthquake
- Outrage
- Stone Edge
- Fire Fang`;

export function Teambuilder({ onClose }: { onClose: () => void }) {
  const [initial] = useState(loadBuilderState);
  const [teams, setTeams] = useState<SavedTeam[]>(initial.teams);
  const [activeId, setActiveId] = useState(initial.activeId);
  const [selected, setSelected] = useState<number | null>(() => {
    const t = initial.teams.find((x) => x.id === initial.activeId) ?? initial.teams[0];
    return t && t.sets.length ? 0 : null;
  });
  const [overlay, setOverlay] = useState<null | 'add' | 'import' | 'export'>(null);
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [overIndex, setOverIndex] = useState<number | null>(null);
  const editorRef = useRef<HTMLDivElement>(null);

  const active = teams.find((t) => t.id === activeId) ?? teams[0];
  const issues = useMemo(() => teamIssues(active.sets), [active.sets]);
  const teamNums = useMemo(() => {
    const nums = new Set<number>();
    for (const s of active.sets) {
      const p = getPokemon(s.species);
      if (p) nums.add(p.num);
    }
    return nums;
  }, [active.sets]);
  const selectedSet = selected != null ? active.sets[selected] : undefined;

  // Persist every change to this browser.
  useEffect(() => {
    try {
      localStorage.setItem(TEAM_STORAGE_KEY, JSON.stringify({ teams, activeId }));
    } catch {
      /* storage full or disabled: keep working in memory */
    }
  }, [teams, activeId]);

  useEffect(() => {
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previous;
    };
  }, []);

  // Pickers and dialogs register a capture-phase Escape listener that stops
  // propagation, so this only closes the teambuilder when nothing is on top.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  const scrollToEditor = () => {
    if (window.innerWidth < 1024) {
      requestAnimationFrame(() => editorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
    }
  };

  const updateActive = (patch: (team: SavedTeam) => SavedTeam) => {
    setTeams((prev) => prev.map((t) => (t.id === activeId ? patch(t) : t)));
  };

  const commitSets = (next: PokemonSet[], nextSelected?: number | null) => {
    updateActive((t) => ({ ...t, sets: next, updatedAt: Date.now() }));
    if (nextSelected !== undefined) setSelected(nextSelected);
  };

  const selectSlot = (index: number, scroll = false) => {
    if (index < 0 || index >= active.sets.length) return;
    setSelected(index);
    if (scroll) scrollToEditor();
  };

  const renameTeam = (name: string) => updateActive((t) => ({ ...t, name }));

  const addFromPicker = (p: Pokemon) => {
    setOverlay(null);
    if (active.sets.length >= 6 || teamNums.has(p.num)) return;
    const next = [...active.sets, freshSet(p)];
    commitSets(next, next.length - 1);
    scrollToEditor();
  };

  const replaceSet = (index: number, next: PokemonSet) => {
    commitSets(active.sets.map((s, i) => (i === index ? next : s)));
  };

  const removeSet = (index: number) => {
    const next = active.sets.filter((_, i) => i !== index);
    let nextSelected: number | null;
    if (!next.length) nextSelected = null;
    else if (selected == null || selected === index) nextSelected = Math.min(index, next.length - 1);
    else if (selected > index) nextSelected = selected - 1;
    else nextSelected = selected;
    commitSets(next, nextSelected);
  };

  const moveSet = (from: number, to: number) => {
    if (from === to || from < 0 || to < 0 || from >= active.sets.length || to >= active.sets.length) return;
    const next = reorder(active.sets, from, to);
    const nextSelected = selected == null ? null : mapIndexAfterMove(selected, from, to);
    commitSets(next, nextSelected);
  };

  const endDrag = () => {
    setDragIndex(null);
    setOverIndex(null);
  };

  const handleDrop = (target: number) => {
    if (dragIndex != null) moveSet(dragIndex, target);
    endDrag();
  };

  const selectTeam = (id: string) => {
    if (id === activeId) return;
    const team = teams.find((t) => t.id === id);
    if (!team) return;
    setActiveId(id);
    setSelected(team.sets.length ? 0 : null);
    if (team.sets.length) scrollToEditor();
  };

  const addEmptyTeam = () => {
    const team = makeTeam(uniqueTeamName(teams, 'New team'), []);
    setTeams([team, ...teams]);
    setActiveId(team.id);
    setSelected(null);
  };

  /** Start a new squad from generated/imported sets, reusing the current team if it's still empty. */
  const addSquad = (baseName: string, sets: PokemonSet[]) => {
    setOverlay(null);
    if (active.sets.length === 0) {
      const customName = active.name.trim() !== '' && active.name.trim().toLowerCase() !== 'new team';
      const name = customName
        ? active.name
        : uniqueTeamName(
            teams.filter((t) => t.id !== active.id),
            baseName,
          );
      updateActive((t) => ({ ...t, name, sets, updatedAt: Date.now() }));
      setSelected(sets.length ? 0 : null);
    } else {
      const team = makeTeam(uniqueTeamName(teams, baseName), sets);
      setTeams([team, ...teams]);
      setActiveId(team.id);
      setSelected(sets.length ? 0 : null);
    }
  };

  const rollRandom = () => addSquad('Random squad', randomTeam());

  const deleteTeam = (team: SavedTeam) => {
    const label = team.name.trim() || 'Untitled team';
    if (!window.confirm(`Delete "${label}"? This can't be undone.`)) return;
    const remaining = teams.filter((t) => t.id !== team.id);
    if (!remaining.length) {
      const fresh = makeTeam('New team', []);
      setTeams([fresh]);
      setActiveId(fresh.id);
      setSelected(null);
      return;
    }
    setTeams(remaining);
    if (team.id === activeId) {
      setActiveId(remaining[0].id);
      setSelected(remaining[0].sets.length ? 0 : null);
    }
  };

  const handleImport = (mode: 'replace' | 'new', raw: PokemonSet[]) => {
    const sets = raw.slice(0, 6).map(normalizeImportedSet);
    if (mode === 'replace') {
      setOverlay(null);
      commitSets(sets, sets.length ? 0 : null);
    } else {
      addSquad('Imported team', sets);
    }
    if (sets.length) scrollToEditor();
  };

  return (
    <>
      <div
        className="fixed inset-0 z-50 overflow-y-auto overscroll-contain bg-cream"
        role="dialog"
        aria-modal="true"
        aria-label="Teambuilder"
      >
        <header className="sticky top-0 z-30 border-b-[3px] border-ink bg-dex text-white">
          <div className="mx-auto flex h-[65px] max-w-7xl items-center justify-between gap-2 px-4 sm:px-5 md:px-8">
            <div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
              <button
                type="button"
                onClick={onClose}
                aria-label="Back to site"
                title="Back to site"
                className="grid size-10 shrink-0 cursor-pointer place-items-center rounded-xl border-[3px] border-ink bg-white text-ink shadow-pop transition hover:-translate-y-0.5 hover:bg-gold"
              >
                <ArrowLeft size={18} />
              </button>
              <div className="min-w-0">
                <p className="font-pixel text-[8px] tracking-widest text-gold">TEAMBUILDER</p>
                <h1 className="truncate text-lg leading-tight font-black sm:text-xl">Build your team</h1>
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
              <button
                type="button"
                onClick={rollRandom}
                className="btn bg-gold px-2.5 py-1.5 text-sm text-ink"
                title="Roll a random team"
                aria-label="Roll a random team"
              >
                <Dices size={16} />
                <span className="hidden sm:inline">Random</span>
              </button>
              <button
                type="button"
                onClick={() => setOverlay('import')}
                className="btn bg-white px-2.5 py-1.5 text-sm text-ink"
                title="Import a Showdown / PokePaste team"
                aria-label="Import team"
              >
                <Upload size={16} />
                <span className="hidden sm:inline">Import</span>
              </button>
              <button
                type="button"
                onClick={() => setOverlay('export')}
                className="btn bg-white px-2.5 py-1.5 text-sm text-ink"
                title="Export this team as Showdown / PokePaste text"
                aria-label="Export team"
              >
                <Download size={16} />
                <span className="hidden sm:inline">Export</span>
              </button>
            </div>
          </div>
        </header>

        <main className="mx-auto max-w-7xl px-4 py-5 sm:px-5 md:px-8 md:py-7">
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-[370px_minmax(0,1fr)] lg:items-start lg:gap-6">
            {/* left: team + saved teams */}
            <div className="min-w-0 space-y-5">
              <section className="card p-4">
                <div className="flex items-start gap-2">
                  <div className="min-w-0 flex-1">
                    <label htmlFor="team-name" className="mb-1 block font-pixel text-[8px] text-ink/45">
                      TEAM NAME
                    </label>
                    <input
                      id="team-name"
                      value={active.name}
                      onChange={(e) => renameTeam(e.target.value)}
                      maxLength={40}
                      placeholder="Untitled team"
                      spellCheck={false}
                      className="w-full rounded-lg border-2 border-transparent bg-transparent px-1 py-0.5 text-2xl leading-tight font-black outline-none transition placeholder:text-ink/30 hover:border-ink/20 focus:border-ink focus:bg-white"
                    />
                  </div>
                  <span
                    className="mt-1.5 shrink-0 rounded-xl border-[3px] border-ink bg-screen px-2.5 py-1 font-pixel text-[9px] shadow-pop"
                    title="Pokémon on this team"
                  >
                    {active.sets.length}/6
                  </span>
                </div>
                <p className="mt-0.5 px-1 text-[11px] font-semibold text-ink/45">
                  Saved automatically in this browser · drag slots to reorder
                </p>

                <div className="mt-4 grid grid-cols-2 gap-2.5">
                  {Array.from({ length: 6 }, (_, i) => {
                    const set = active.sets[i];
                    if (!set) {
                      return (
                        <button
                          key={`empty-${i}`}
                          type="button"
                          onClick={() => setOverlay('add')}
                          className="group flex min-h-[68px] cursor-pointer flex-col items-center justify-center gap-0.5 rounded-2xl border-[3px] border-dashed border-ink/30 bg-cream/40 p-2 text-ink/40 transition hover:border-ink hover:bg-screen/40 hover:text-ink"
                        >
                          <Plus size={18} className="transition group-hover:scale-110" />
                          <span className="text-[10px] font-extrabold tracking-wide uppercase">Add Pokémon</span>
                        </button>
                      );
                    }
                    const p = getPokemon(set.species);
                    const item = set.item ? getItem(set.item) : undefined;
                    const displayName = set.name?.trim() || p?.name || set.species;
                    const slotIssues = issues.filter((x) => x.index === i);
                    const isSelected = selected === i;
                    return (
                      <div
                        key={i}
                        role="button"
                        tabIndex={0}
                        draggable
                        aria-label={`Edit ${displayName}, slot ${i + 1}`}
                        aria-pressed={isSelected}
                        title={slotIssues.length ? slotIssues.map((x) => x.problem).join('\n') : undefined}
                        onClick={() => selectSlot(i, true)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            selectSlot(i, true);
                          }
                        }}
                        onDragStart={(e) => {
                          setDragIndex(i);
                          e.dataTransfer.effectAllowed = 'move';
                          e.dataTransfer.setData('text/plain', String(i));
                        }}
                        onDragEnd={endDrag}
                        onDragOver={(e) => {
                          if (dragIndex == null) return;
                          e.preventDefault();
                          e.dataTransfer.dropEffect = 'move';
                          if (overIndex !== i) setOverIndex(i);
                        }}
                        onDrop={(e) => {
                          e.preventDefault();
                          handleDrop(i);
                        }}
                        className={`relative flex min-h-[68px] cursor-pointer items-center rounded-2xl border-[3px] p-2 text-left transition select-none ${
                          isSelected
                            ? 'border-ink bg-gold shadow-pop'
                            : 'border-ink bg-cream hover:-translate-y-0.5 hover:bg-gold/35 hover:shadow-pop'
                        } ${overIndex === i && dragIndex != null && dragIndex !== i ? 'ring-4 ring-lens/70' : ''} ${
                          dragIndex === i ? 'opacity-50' : ''
                        }`}
                      >
                        <span className="absolute top-1 left-1.5 font-pixel text-[7px] text-ink/40">{i + 1}</span>
                        <span
                          className={`ml-0.5 grid size-11 shrink-0 place-items-center rounded-xl border-2 border-ink ${
                            isSelected ? 'bg-white/60' : 'bg-screen/50'
                          }`}
                        >
                          {p ? (
                            <Sprite
                              key={set.shiny ? 'shiny' : 'normal'}
                              src={set.shiny ? p.sprites.shiny : p.sprites.front}
                              fallback={p.sprites.artwork}
                              alt={p.name}
                              className="pointer-events-none size-10 object-contain"
                            />
                          ) : (
                            <span className="font-pixel text-[10px]">?</span>
                          )}
                        </span>
                        <span className="ml-2 min-w-0 flex-1">
                          <span className="flex items-center gap-1">
                            <span className="min-w-0 flex-1 truncate text-sm leading-tight font-extrabold">
                              {displayName}
                            </span>
                            {set.shiny && <Sparkles size={10} className="shrink-0 text-dex" />}
                            {slotIssues.length > 0 && (
                              <TriangleExclamationPoint size={12} className="shrink-0 text-dex" />
                            )}
                          </span>
                          <span className="mt-0.5 flex items-center gap-1 text-[11px] leading-tight font-semibold text-ink/60">
                            {item && (
                              <span className="pointer-events-none inline-flex">
                                <ItemSprite item={item} className="size-3.5" />
                              </span>
                            )}
                            <span className="truncate">{set.item || 'No item'}</span>
                          </span>
                          <span className="mt-1 flex items-center gap-1">
                            {p?.types.map((t) => (
                              <span
                                key={t}
                                className="size-2 rounded-full border border-ink/50"
                                style={{ background: TYPE_COLORS[t] }}
                                title={t}
                              />
                            ))}
                            {set.level && set.level !== 100 && (
                              <span className="ml-auto font-mono text-[10px] font-bold text-ink/45">
                                Lv {set.level}
                              </span>
                            )}
                          </span>
                        </span>
                      </div>
                    );
                  })}
                </div>

                {active.sets.length === 0 ? (
                  <p className="mt-4 rounded-xl border-2 border-dashed border-ink/20 px-3 py-2.5 text-xs font-semibold text-ink/50">
                    Add up to six Pokémon. Click any slot to get started.
                  </p>
                ) : issues.length > 0 ? (
                  <div className="mt-4 rounded-xl border-2 border-ink bg-gold/30 p-2.5">
                    <p className="mb-1.5 flex items-center gap-1.5 text-xs font-black">
                      <TriangleExclamationPoint size={14} className="text-dex" /> {issues.length} thing
                      {issues.length === 1 ? '' : 's'} to fix
                    </p>
                    <ul className="space-y-1">
                      {issues.map((issue, k) => (
                        <li key={k}>
                          <button
                            type="button"
                            onClick={() => {
                              if (issue.index < active.sets.length) selectSlot(issue.index, true);
                            }}
                            title="Jump to this Pokémon"
                            className="flex w-full cursor-pointer items-start gap-1.5 rounded-lg px-1 py-0.5 text-left text-xs font-semibold hover:bg-black/5"
                          >
                            <span className="mt-px shrink-0 rounded border border-ink/40 bg-white px-1 font-pixel text-[7px]">
                              #{issue.index + 1}
                            </span>
                            <span>{issue.problem}</span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : (
                  <p className="mt-4 flex items-center gap-2 rounded-xl border-2 border-ink bg-screen px-3 py-2 text-xs font-bold">
                    <CircleCheck size={15} /> No basic issues found.
                  </p>
                )}

                {active.sets.length > 0 && (
                  <a
                    href="#/battle"
                    onClick={() => {
                      try {
                        sessionStorage.setItem('pokemonjs.battle.preselect', active.id);
                      } catch {
                        /* ignore */
                      }
                    }}
                    className="btn mt-3 w-full bg-dex text-white"
                  >
                    <Swords size={16} /> Battle with this team
                  </a>
                )}
              </section>

              <section className="card p-4">
                <div className="mb-3 flex items-center justify-between gap-2">
                  <h3 className="font-pixel text-[10px]">YOUR TEAMS</h3>
                  <button type="button" onClick={addEmptyTeam} className="btn bg-gold px-2.5 py-1 text-xs">
                    <Plus size={14} /> New team
                  </button>
                </div>
                <div className="max-h-64 space-y-2 overflow-y-auto pr-1">
                  {teams.map((t) => (
                    <div
                      key={t.id}
                      className={`flex items-center gap-1 rounded-xl border-2 border-ink transition ${
                        t.id === activeId ? 'bg-gold' : 'bg-cream'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => selectTeam(t.id)}
                        className="min-w-0 flex-1 cursor-pointer px-3 py-2 text-left"
                      >
                        <span className="block truncate text-sm font-extrabold">
                          {t.name.trim() || 'Untitled team'}
                        </span>
                        <span className="text-[11px] font-semibold text-ink/60">
                          {t.sets.length} Pokémon{t.id === activeId ? ' · editing' : ''}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteTeam(t)}
                        aria-label={`Delete ${t.name.trim() || 'Untitled team'}`}
                        title="Delete team"
                        className="mr-2 grid size-7 shrink-0 cursor-pointer place-items-center rounded-lg border-2 border-ink bg-white text-ink/60 transition hover:bg-dex hover:text-white"
                      >
                        <Trash size={13} />
                      </button>
                    </div>
                  ))}
                </div>
                <p className="mt-3 text-[11px] font-semibold text-ink/45">
                  Teams are stored locally in this browser. Export to share or back them up.
                </p>
              </section>
            </div>

            {/* right: editor */}
            <div ref={editorRef} className="min-w-0 scroll-mt-20">
              {selectedSet && selected != null ? (
                <SetEditor
                  key={`${active.id}-${selected}`}
                  set={selectedSet}
                  index={selected}
                  allSets={active.sets}
                  onChange={(next) => replaceSet(selected, next)}
                  onRemove={() => removeSet(selected)}
                  onMove={(dir) => moveSet(selected, selected + dir)}
                />
              ) : (
                <EmptyState
                  onAdd={() => setOverlay('add')}
                  onRandom={rollRandom}
                  onImport={() => setOverlay('import')}
                />
              )}
            </div>
          </div>
        </main>
      </div>

      {overlay === 'add' && (
        <SpeciesPicker
          title="Add a Pokémon"
          subtitle={`${active.sets.length} / 6 on ${active.name.trim() || 'Untitled team'}`}
          excludeNums={teamNums}
          onPick={addFromPicker}
          onClose={() => setOverlay(null)}
        />
      )}
      {overlay === 'import' && <ImportModal onImport={handleImport} onClose={() => setOverlay(null)} />}
      {overlay === 'export' && <ExportModal team={active} onClose={() => setOverlay(null)} />}
    </>
  );
}

function EmptyState({ onAdd, onRandom, onImport }: { onAdd: () => void; onRandom: () => void; onImport: () => void }) {
  return (
    <div className="card flex min-h-[420px] flex-col items-center justify-center gap-4 p-8 text-center">
      <div className="grid size-20 place-items-center rounded-2xl border-[3px] border-ink bg-screen shadow-pop">
        <Swords size={34} />
      </div>
      <div>
        <h3 className="text-2xl font-black sm:text-3xl">Pick a Pokémon to start building.</h3>
        <p className="mx-auto mt-2 max-w-md font-medium text-ink/65">
          Choose a slot on the left or add a new Pokémon. Every set exports straight to Showdown / PokePaste
          format and your teams are saved right here in this browser.
        </p>
      </div>
      <div className="flex flex-wrap justify-center gap-2">
        <button type="button" className="btn bg-dex text-white" onClick={onAdd}>
          <Plus size={16} /> Add Pokémon
        </button>
        <button type="button" className="btn bg-gold" onClick={onRandom}>
          <Dices size={16} /> Random team
        </button>
        <button type="button" className="btn bg-white" onClick={onImport}>
          <Upload size={16} /> Import paste
        </button>
      </div>
    </div>
  );
}

function ImportModal({
  onImport,
  onClose,
}: {
  onImport: (mode: 'replace' | 'new', sets: PokemonSet[]) => void;
  onClose: () => void;
}) {
  useEscape(onClose);
  const [text, setText] = useState('');
  const parsed = useMemo(() => parseTeam(text), [text]);
  const shown = useMemo(() => parsed.slice(0, 6).map(normalizeImportedSet), [parsed]);
  const issues = useMemo(() => (shown.length ? teamIssues(shown) : []), [shown]);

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
        aria-label="Import team"
        className="flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-t-3xl border-[4px] border-ink bg-cream shadow-[10px_10px_0_0_#16161d] sm:rounded-3xl"
      >
        <div className="flex items-center justify-between gap-3 border-b-[4px] border-ink bg-dex px-4 py-3 text-white sm:px-5">
          <div className="min-w-0">
            <h3 className="text-xl leading-tight font-black [text-shadow:2px_2px_0_#16161d]">Import team</h3>
            <p className="mt-0.5 truncate text-xs font-semibold text-white/75">
              Paste a Showdown / PokePaste export
            </p>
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

        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain p-4 sm:p-5">
          <textarea
            autoFocus
            value={text}
            onChange={(e) => setText(e.target.value)}
            className="input h-60 resize-none font-mono text-[12px] leading-relaxed sm:h-64 sm:text-[13px]"
            placeholder={SAMPLE_PASTE}
            aria-label="Team paste"
            spellCheck={false}
          />
          <div className="flex flex-wrap items-center gap-2 text-sm">
            {shown.length === 0 ? (
              <p className="font-semibold text-ink/55">Paste one or more sets above to see a preview.</p>
            ) : (
              <>
                <span className="font-extrabold">{shown.length} Pokémon found</span>
                {parsed.length > 6 && (
                  <span className="rounded-lg border-2 border-ink bg-gold px-2 py-0.5 text-xs font-bold">
                    Only the first 6 are imported
                  </span>
                )}
                <span
                  className={`rounded-lg border-2 border-ink px-2 py-0.5 text-xs font-bold ${
                    issues.length ? 'bg-gold' : 'bg-screen'
                  }`}
                >
                  {issues.length
                    ? `${issues.length} thing${issues.length === 1 ? '' : 's'} to check`
                    : 'No basic issues'}
                </span>
              </>
            )}
          </div>
          {shown.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {shown.map((s, i) => {
                const p = getPokemon(s.species);
                return (
                  <div
                    key={i}
                    className="flex items-center gap-1.5 rounded-xl border-2 border-ink bg-white px-2 py-1"
                    title={s.species}
                  >
                    {p ? (
                      <Sprite
                        src={p.sprites.front}
                        fallback={p.sprites.artwork}
                        alt={p.name}
                        className="size-9 object-contain"
                      />
                    ) : (
                      <span className="grid size-9 place-items-center font-black text-dex">?</span>
                    )}
                    <div className="leading-tight">
                      <div className="text-xs font-extrabold">{s.name?.trim() || p?.name || s.species}</div>
                      <div className="text-[10px] font-semibold text-ink/55">
                        {s.item || 'No item'} · {s.moves.length} move{s.moves.length === 1 ? '' : 's'}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
          {issues.length > 0 && (
            <ul className="max-h-28 space-y-1 overflow-y-auto rounded-xl border-2 border-ink bg-gold/25 p-2 text-xs font-semibold">
              {issues.slice(0, 8).map((issue, i) => (
                <li key={i} className="flex items-start gap-1.5">
                  <TriangleExclamationPoint size={13} className="mt-0.5 shrink-0 text-dex" />
                  <span>
                    <b>{shown[issue.index]?.species ?? issue.index + 1}:</b> {issue.problem}
                  </span>
                </li>
              ))}
              {issues.length > 8 && <li className="text-ink/55">…and {issues.length - 8} more.</li>}
            </ul>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2 border-t-[3px] border-ink bg-white p-3 sm:px-5">
          <button type="button" className="btn bg-white" onClick={onClose}>
            Cancel
          </button>
          {shown.length > 0 && (
            <button type="button" className="btn bg-screen" onClick={() => onImport('replace', shown)}>
              Replace current team
            </button>
          )}
          <button
            type="button"
            className="btn bg-gold"
            disabled={!shown.length}
            onClick={() => onImport('new', shown)}
          >
            <Plus size={16} /> Import as new team
          </button>
        </div>
      </div>
    </div>
  );
}

function ExportModal({ team, onClose }: { team: SavedTeam; onClose: () => void }) {
  useEscape(onClose);
  const paste = useMemo(() => (team.sets.length ? exportTeam(team.sets) : ''), [team.sets]);
  const [copied, setCopied] = useState<'idle' | 'ok' | 'fail'>('idle');
  const timer = useRef<number | null>(null);

  useEffect(
    () => () => {
      if (timer.current != null) window.clearTimeout(timer.current);
    },
    [],
  );

  const copy = async () => {
    if (!paste) return;
    const ok = await copyText(paste);
    setCopied(ok ? 'ok' : 'fail');
    if (timer.current != null) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setCopied('idle'), 1600);
  };

  const download = () => {
    if (!paste) return;
    const blob = new Blob([paste], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = safeFileName(team.name);
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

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
        aria-label="Export team"
        className="flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-t-3xl border-[4px] border-ink bg-cream shadow-[10px_10px_0_0_#16161d] sm:rounded-3xl"
      >
        <div className="flex items-center justify-between gap-3 border-b-[4px] border-ink bg-dex px-4 py-3 text-white sm:px-5">
          <div className="min-w-0">
            <h3 className="text-xl leading-tight font-black [text-shadow:2px_2px_0_#16161d]">Export team</h3>
            <p className="mt-0.5 truncate text-xs font-semibold text-white/75">
              {team.name.trim() || 'Untitled team'} · {team.sets.length} Pokémon · Showdown / PokePaste format
            </p>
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

        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain p-4 sm:p-5">
          <textarea
            readOnly
            value={paste}
            onFocus={(e) => e.currentTarget.select()}
            className="input h-72 w-full resize-none font-mono text-[12px] leading-relaxed sm:h-80 sm:text-[13px]"
            placeholder="No Pokémon on this team yet. Add some first, or roll a random team."
            aria-label="Exported team paste"
            spellCheck={false}
          />
          <p className="text-xs font-semibold text-ink/55">
            Works with Pokémon Showdown, PokePaste and <code className="rounded bg-ink/10 px-1 font-mono">parseTeam()</code> from{' '}
            <code className="rounded bg-ink/10 px-1 font-mono">@hum2a/pokemon.js</code>.
          </p>
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2 border-t-[3px] border-ink bg-white p-3 sm:px-5">
          <button type="button" className="btn bg-white" onClick={onClose}>
            Close
          </button>
          <button type="button" className="btn bg-screen" disabled={!paste} onClick={download}>
            <Download size={16} /> Download .txt
          </button>
          <button type="button" className="btn bg-gold" disabled={!paste} onClick={copy}>
            {copied === 'ok' ? <Check size={16} /> : <Copy size={16} />}
            {copied === 'ok' ? 'Copied!' : copied === 'fail' ? 'Copy failed' : 'Copy team'}
          </button>
        </div>
      </div>
    </div>
  );
}
