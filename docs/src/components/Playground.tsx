import { Calculator, Dices, Grid3x3, HelpCircle, Sparkles, Swords } from 'lucide-react';
import { useState } from 'react';
import { BattleTool } from '../playground/BattleTool';
import { DamageTool } from '../playground/DamageTool';
import { ShinyTool, WhosThatTool } from '../playground/FunTools';
import { StatCalcTool } from '../playground/StatCalcTool';
import { TypeChartTool } from '../playground/TypeChartTool';
import { SectionTitle } from './ui';

const TABS = [
  { id: 'battle', label: 'Battle sim', icon: Dices, el: <BattleTool /> },
  { id: 'types', label: 'Type chart', icon: Grid3x3, el: <TypeChartTool /> },
  { id: 'stats', label: 'Stat calc', icon: Calculator, el: <StatCalcTool /> },
  { id: 'damage', label: 'Damage calc', icon: Swords, el: <DamageTool /> },
  { id: 'whos', label: "Who's that?", icon: HelpCircle, el: <WhosThatTool /> },
  { id: 'shiny', label: 'Shiny odds', icon: Sparkles, el: <ShinyTool /> },
] as const;

export function Playground() {
  const [tab, setTab] = useState<(typeof TABS)[number]['id']>('battle');
  return (
    <section id="playground" className="scroll-mt-20 border-y-[3px] border-ink bg-[#ffe9a8]">
      <div className="mx-auto max-w-7xl px-5 py-20 md:px-8">
        <SectionTitle kicker="02 · Playground" title={<>Try it <span className="text-dex">live.</span></>}>
          Every tool below is a few lines of pokemon.js running in your browser, and each one shows you the code behind it.
        </SectionTitle>
        <div className="mb-6 flex flex-wrap gap-2">
          {TABS.map((t) => (
            <button key={t.id} onClick={() => setTab(t.id)} className={`btn px-3 py-1.5 text-sm ${tab === t.id ? 'bg-ink text-white' : 'bg-white'}`}>
              <t.icon size={16} /> {t.label}
            </button>
          ))}
        </div>
        <div className="card p-5 md:p-7">{TABS.find((t) => t.id === tab)!.el}</div>
      </div>
    </section>
  );
}
