import { useEffect, useState } from 'react';
import { euroHistory, usHistory, type Point } from '../lib/history';
import { dateDe, euro } from '../lib/format';
import type { Item } from '../lib/types';
import { ValueChart } from './Charts';

const dollar = (cents: number) => (cents / 100).toLocaleString('de-DE', { style: 'currency', currency: 'USD' });

export function MarketHistory({ item }: { item: Item }) {
  const [eur, setEur] = useState<Point[]>([]);
  const [us, setUs] = useState<{ name: string; points: Point[] } | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let live = true;
    setEur([]); setUs(null); setLoading(true);
    Promise.allSettled([euroHistory(item), usHistory(item)]).then(([e, u]) => {
      if (!live) return;
      if (e.status === 'fulfilled') setEur(e.value);
      if (u.status === 'fulfilled') setUs(u.value);
      setLoading(false);
    });
    return () => { live = false; };
  }, [item.id, item.cardmarketId, item.link?.tcgdexId, item.link?.variantType]);

  const last = (points: Point[]) => points[points.length - 1];
  return (
    <section className="panel">
      <h2>Marktverlauf</h2>
      {loading && <p className="muted">Lädt…</p>}
      {eur.length > 0 && <>
        <p className="muted">Cardmarket-Trend: {euro(last(eur).value)} · Stand {dateDe(last(eur).date)}</p>
        {eur.length > 1 && <ValueChart valueLabel="Trend (€)" data={eur} />}
      </>}
      {us && us.points.length > 0 && <>
        <p className="muted">USA (TCGplayer, englisch): {dollar(last(us.points).value)} · {us.name}</p>
        {us.points.length > 1 && <ValueChart valueLabel="Marktpreis ($)" data={us.points} format={dollar} />}
      </>}
      {!loading && !eur.length && !us?.points.length && <p className="muted">Noch keine Verlaufsdaten. Neue Produkte erscheinen, nachdem die Kartenliste in GitHub hochgeladen wurde.</p>}
    </section>
  );
}
