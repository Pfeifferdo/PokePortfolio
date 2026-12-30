import { useEffect, useState } from 'react';
import { buildRows, euroHistory, usHistory, type Point } from '../lib/history';
import type { Item, Snapshot } from '../lib/types';
import { MarketChart } from './Charts';

const RANGES = [['1 Monat', 31], ['3 Monate', 92], ['Alles', 0]] as const;

export function MarketHistory({ item, snapshots }: { item: Item; snapshots: Snapshot[] }) {
  const [cm, setCm] = useState<Point[]>([]);
  const [us, setUs] = useState<{ name: string; points: Point[] } | null>(null);
  const [loading, setLoading] = useState(true);
  const [days, setDays] = useState(0);

  useEffect(() => {
    let live = true;
    setCm([]); setUs(null); setLoading(true);
    Promise.allSettled([euroHistory(item), usHistory(item)]).then(([e, u]) => {
      if (!live) return;
      if (e.status === 'fulfilled') setCm(e.value);
      if (u.status === 'fulfilled') setUs(u.value);
      setLoading(false);
    });
    return () => { live = false; };
  }, [item.id, item.cardmarketId, item.link?.tcgdexId, item.link?.variantType]);

  const all = buildRows(us?.points ?? [], cm, snapshots, item.adjust);
  const from = days ? new Date(Date.now() - days * 86400000).toISOString().slice(0, 10) : '';
  const rows = all.filter((r) => r.date >= from);
  return (
    <section className="panel">
      <h2>Marktverlauf</h2>
      {loading && <p className="muted">Lädt…</p>}
      {all.length > 1 && <div className="filters">{RANGES.map(([label, d]) => <button key={d} className={days === d ? 'primary' : 'secondary'} aria-pressed={days === d} onClick={() => setDays(d)}>{label}</button>)}</div>}
      {rows.length > 0 && <MarketChart rows={rows} />}
      {rows.some((r) => r.us != null) && <p className="muted">US-Markt: {us!.name} (englisch, TCGplayer), in Euro umgerechnet. Ein Sprung zu Cardmarket ist normal.</p>}
      {!loading && !all.length && <p className="muted">Noch keine Verlaufsdaten.</p>}
    </section>
  );
}
