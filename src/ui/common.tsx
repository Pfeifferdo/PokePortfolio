import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ChevronLeft } from 'lucide-react';
import type { Position } from '../lib/calc';
import { euro, percent, signedEuro } from '../lib/format';

export const tone = (c: number | null) => (c === null || c === 0 ? '' : c > 0 ? 'positive' : 'negative');

export function Profit({ cents, pct }: { cents: number | null; pct: number | null }) {
  return <span className={tone(cents)}>{signedEuro(cents)}{pct !== null && ` (${percent(pct)})`}</span>;
}

/** Lädt bei Fehlern erneut, versucht dann das englische Bild und zeigt sonst einen Platzhalter. */
export function CardImg({ src, fallback, alt = '' }: { src: string; fallback: React.ReactNode; alt?: string }) {
  const [state, setState] = useState({ src, step: 0 });
  const step = state.src === src ? state.step : 0;
  const remote = src.startsWith('http');
  const urls = !src ? [] : remote ? [src, `${src}?r=1`, ...(src.includes('/de/') ? [src.replace('/de/', '/en/')] : [])] : [src];
  return step < urls.length
    ? <img key={urls[step]} src={urls[step]} alt={alt} loading="lazy" decoding="async" onError={() => setState({ src, step: step + 1 })} />
    : <>{fallback}</>;
}

export function Thumb({ src, sealed }: { src: string; sealed: boolean }) {
  return <div className="thumb"><CardImg src={src} fallback={<span aria-hidden>{sealed ? '▣' : '✦'}</span>} /></div>;
}

export function Row({ p, onOpen }: { p: Position; onOpen: (id: string) => void }) {
  const i = p.item;
  return (
    <button className="item-row" onClick={() => onOpen(i.id)}>
      <Thumb src={i.image} sealed={i.kind === 'sealed'} />
      <span className="item-info">
        <b>{i.name}</b>
        <small>{[i.setName || (i.kind === 'card' ? 'Karte' : i.productType), i.number, i.variant].filter(Boolean).join(' · ')}</small>
        <small>{p.quantity} Stück · {i.language}</small>
      </span>
      <span className="item-value">
        <b>{p.valueCents === null ? 'Kein Wert' : euro(p.valueCents)}</b>
        <small className={tone(p.profitCents)}>{p.profitCents === null ? `bezahlt ${euro(p.investedCents)}` : signedEuro(p.profitCents)}</small>
      </span>
    </button>
  );
}

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return <label className="field"><span>{label}</span>{children}{hint && <em>{hint}</em>}</label>;
}

export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  return (
    <div className="sheet" role="dialog" aria-modal="true" aria-label={title}>
      <div className="sheet-inner">
        <div className="sheet-head">
          <button className="icon-button" onClick={onClose} aria-label="Zurück"><ChevronLeft /></button>
          <b>{title}</b><span />
        </div>
        {children}
      </div>
    </div>
  );
}

/** Große Überschrift; ist sie weggescrollt, zeigt eine schmale Leiste den Namen des Tabs. */
export function Head({ eyebrow, title, action }: { eyebrow: string; title: string; action?: ReactNode }) {
  const big = useRef<HTMLHeadingElement>(null);
  const bar = useRef<HTMLDivElement>(null);
  const [small, setSmall] = useState(false);
  useEffect(() => {
    const check = () => {
      if (big.current && bar.current) setSmall(big.current.getBoundingClientRect().bottom < bar.current.offsetHeight);
    };
    check();
    addEventListener('scroll', check, { passive: true });
    return () => removeEventListener('scroll', check);
  }, []);
  return (
    <>
      <div ref={bar} className={small ? 'minibar show' : 'minibar'} aria-hidden><b>{title}</b></div>
      <div className="hello"><div><p className="eyebrow">{eyebrow}</p><h1 ref={big}>{title}</h1></div>{action}</div>
    </>
  );
}
