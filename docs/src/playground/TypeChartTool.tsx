import { effectiveness, matchups, TYPE_COLORS, TYPES, type TypeName } from '@hum2a/pokemon.js';
import { useState } from 'react';
import { Code, TypeBadge } from '../components/ui';

const cell = (m: number) => (m === 0 ? ['#16161d', '#fff', '0'] : m === 2 ? ['#7ee08a', '#16161d', '2'] : m === 0.5 ? ['#ff9a9a', '#16161d', '½'] : ['#fff', '#16161d', '']);

export function TypeChartTool() {
  const [hover, setHover] = useState<[TypeName, TypeName] | null>(null);
  const [def, setDef] = useState<TypeName[]>(['Water', 'Flying']);
  const m = matchups(def);
  const toggle = (t: TypeName) => setDef((d) => (d.includes(t) ? d.filter((x) => x !== t) : d.length >= 2 ? [d[1], t] : [...d, t]));
  return (
    <div className="grid grid-cols-1 gap-6 xl:grid-cols-[auto_1fr]">
      <div className="overflow-x-auto">
        <table className="border-separate border-spacing-0.5 text-[10px]">
          <thead>
            <tr>
              <th className="p-1 text-left font-pixel text-[7px] text-ink/50">ATK ↓ DEF →</th>
              {TYPES.map((t) => (
                <th key={t} className="p-0">
                  <div className="h-16 w-6 rounded-sm border-2 border-ink text-white [writing-mode:vertical-rl] rotate-180 font-bold" style={{ background: TYPE_COLORS[t] }}>
                    <span className="block py-1">{t.slice(0, 3).toUpperCase()}</span>
                  </div>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {TYPES.map((a) => (
              <tr key={a}>
                <td className="pr-1"><TypeBadge type={a} size="xs" /></td>
                {TYPES.map((d) => {
                  const v = effectiveness(a, d);
                  const [bg, fg, label] = cell(v);
                  const hl = hover && (hover[0] === a || hover[1] === d);
                  return (
                    <td key={d} onMouseEnter={() => setHover([a, d])} onMouseLeave={() => setHover(null)} className="size-6 rounded-sm border border-ink/30 text-center font-mono font-bold" style={{ background: bg, color: fg, outline: hl ? '2px solid #ffcb05' : undefined }}>
                      {label}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
        <p className="mt-2 h-5 text-sm font-semibold">{hover ? `${hover[0]} → ${hover[1]}: ${effectiveness(hover[0], hover[1])}×` : 'Hover a cell'}</p>
      </div>
      <div className="space-y-4">
        <div>
          <p className="mb-2 text-sm font-bold">Pick up to two defending types:</p>
          <div className="flex flex-wrap gap-1.5">{TYPES.map((t) => <TypeBadge key={t} type={t} onClick={() => toggle(t)} active={def.includes(t)} />)}</div>
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          {[
            ['Weak to', Object.entries(m.weaknesses)],
            ['Resists', Object.entries(m.resistances)],
            ['Immune to', m.immunities.map((t) => [t, 0])],
          ].map(([title, list]) => (
            <div key={title as string} className="rounded-xl border-[3px] border-ink bg-cream p-3">
              <p className="mb-2 font-pixel text-[8px]">{(title as string).toUpperCase()}</p>
              <div className="flex flex-wrap gap-1">
                {(list as [string, number][]).length ? (list as [string, number][]).map(([t, v]) => <span key={t} className="flex items-center gap-1"><TypeBadge type={t} size="xs" /><b className="text-xs">{v}×</b></span>) : <span className="text-sm text-ink/50">nothing</span>}
              </div>
            </div>
          ))}
        </div>
        <Code title="matchups.ts" code={`import { matchups, effectiveness } from '@hum2a/pokemon.js';\n\nmatchups(${JSON.stringify(def).replace(/"/g, "'")}).weaknesses;\n// ${JSON.stringify(m.weaknesses)}\neffectiveness('Electric', ${JSON.stringify(def).replace(/"/g, "'")}); // ${def.length ? effectiveness('Electric', def) : 1}`} />
      </div>
    </div>
  );
}

