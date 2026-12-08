import { TYPE_COLORS, type TypeName } from '@hum2a/pokemon.js';
import { Check, Copy } from 'lucide-react';
import { useState, type ReactNode } from 'react';

export function TypeBadge({ type, size = 'sm', onClick, active }: { type: TypeName | string; size?: 'xs' | 'sm' | 'md'; onClick?: () => void; active?: boolean }) {
  const color = TYPE_COLORS[type as TypeName] ?? '#999';
  const sz = size === 'xs' ? 'px-1.5 py-0.5 text-[10px]' : size === 'md' ? 'px-3 py-1 text-sm' : 'px-2 py-0.5 text-xs';
  const Tag = onClick ? 'button' : 'span';
  return (
    <Tag
      onClick={onClick}
      className={`inline-flex items-center rounded-md border-2 border-ink font-bold tracking-wide text-white uppercase ${sz} ${onClick ? 'cursor-pointer transition hover:-translate-y-0.5' : ''} ${active === false ? 'opacity-35 grayscale' : ''}`}
      style={{ background: color, textShadow: '1px 1px 0 rgba(0,0,0,.35)' }}
    >
      {type}
    </Tag>
  );
}

export function Sprite({ src, alt, className = '', fallback }: { src: string; alt: string; className?: string; fallback?: string }) {
  const [failed, setFailed] = useState(false);
  const url = failed && fallback ? fallback : src;
  return <img src={url} alt={alt} loading="lazy" decoding="async" className={`pixelated ${className}`} onError={() => !failed && setFailed(true)} />;
}

const KW = /\b(import|from|const|let|await|async|export|function|return|new|true|false|null|undefined|for|of|if)\b/g;
function highlight(code: string) {
  const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  return code
    .split('\n')
    .map((line) => {
      const ci = line.indexOf('//');
      const body = ci >= 0 ? line.slice(0, ci) : line;
      const comment = ci >= 0 ? line.slice(ci) : '';
      const parts = body.split(/('[^']*'|"[^"]*"|`[^`]*`)/g);
      const html = parts
        .map((p, i) =>
          i % 2
            ? `<span class="s">${esc(p)}</span>`
            : esc(p)
                .replace(KW, '<span class="k">$1</span>')
                .replace(/\b(\d+(?:\.\d+)?)\b/g, '<span class="n">$1</span>')
                .replace(/\b([a-zA-Z_]\w*)(?=\()/g, '<span class="f">$1</span>'),
        )
        .join('');
      return html + (comment ? `<span class="c">${esc(comment)}</span>` : '');
    })
    .join('\n');
}

export function Code({ code, title, className = '' }: { code: string; title?: string; className?: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className={`code-block overflow-hidden rounded-2xl border-[3px] border-ink bg-[#1d1d2b] shadow-pop ${className}`}>
      <div className="flex items-center justify-between border-b-[3px] border-ink bg-[#2a2a3d] px-3 py-1.5">
        <div className="flex items-center gap-1.5">
          <span className="size-2.5 rounded-full bg-dex" />
          <span className="size-2.5 rounded-full bg-gold" />
          <span className="size-2.5 rounded-full bg-[#4ade80]" />
          {title && <span className="ml-2 font-mono text-xs text-white/60">{title}</span>}
        </div>
        <button
          className="flex cursor-pointer items-center gap-1 rounded px-1.5 py-0.5 text-xs text-white/70 hover:bg-white/10 hover:text-white"
          onClick={() => {
            navigator.clipboard.writeText(code);
            setCopied(true);
            setTimeout(() => setCopied(false), 1200);
          }}
        >
          {copied ? <Check size={14} /> : <Copy size={14} />} {copied ? 'Copied' : 'Copy'}
        </button>
      </div>
      <pre className="overflow-x-auto p-4 font-mono text-[13px] leading-relaxed text-[#e8e8f0]">
        <code dangerouslySetInnerHTML={{ __html: highlight(code) }} />
      </pre>
    </div>
  );
}

export function SectionTitle({ kicker, title, children }: { kicker: string; title: ReactNode; children?: ReactNode }) {
  return (
    <div className="mb-8 max-w-3xl">
      <p className="mb-3 font-pixel text-[10px] tracking-widest text-dex uppercase">{kicker}</p>
      <h2 className="text-4xl font-black tracking-tight md:text-5xl">{title}</h2>
      {children && <p className="mt-3 text-lg text-ink/70">{children}</p>}
    </div>
  );
}

const STAT_COLORS: Record<string, string> = { hp: '#ff5959', atk: '#f5ac78', def: '#fae078', spa: '#9db7f5', spd: '#a7db8d', spe: '#fa92b2' };
export function StatBar({ label, value, max = 255, stat, extra }: { label: string; value: number; max?: number; stat: string; extra?: ReactNode }) {
  return (
    <div className="flex items-center gap-3 text-sm">
      <span className="w-16 shrink-0 font-bold text-ink/70">{label}</span>
      <span className="w-9 shrink-0 text-right font-mono font-bold">{value}</span>
      <div className="h-3.5 flex-1 overflow-hidden rounded-full border-2 border-ink bg-ink/5">
        <div className="h-full rounded-full transition-all duration-500" style={{ width: `${Math.min(100, (value / max) * 100)}%`, background: STAT_COLORS[stat] }} />
      </div>
      {extra}
    </div>
  );
}

export function useLocalState<T>(key: string, initial: T) {
  const [v, setV] = useState<T>(() => {
    try {
      const s = localStorage.getItem(key);
      return s ? (JSON.parse(s) as T) : initial;
    } catch {
      return initial;
    }
  });
  return [v, (n: T) => { setV(n); try { localStorage.setItem(key, JSON.stringify(n)); } catch { /* ignore */ } }] as const;
}
