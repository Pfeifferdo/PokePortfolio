import { useEffect, useState } from 'react';
import { Trash2 } from 'lucide-react';
import { loadAnalyse, shortSet, type Analyse } from '../lib/analyse';
import { euro, parseEuro } from '../lib/format';
import { germanCard, mainVariant, values, type Wishes } from '../lib/wishes';
import { CardSearch } from './CardSearch';
import { Thumb } from './common';

type Row = { key: string; name: string; sub: string; image: string; price: number | null | undefined; remove: () => Wishes };

function Target({ cents, onSave }: { cents?: number; onSave: (c: number | null) => void }) {
  const show = (c?: number) => (c ? (c / 100).toFixed(2).replace('.', ',') : '');
  const [text, setText] = useState(show(cents));
  useEffect(() => { setText(show(cents)); }, [cents]);
  return <label><small>Wunschpreis (€)</small><input inputMode="decimal" value={text} onChange={(ev) => setText(ev.target.value)} onBlur={() => onSave(parseEuro(text) || null)} /></label>;
}

export function Wishlist({ wishes, onWishes }: { wishes: Wishes; onWishes: (w: Wishes) => void }) {
  const [german, setGerman] = useState<Record<string, number | null>>({});
  const [us, setUs] = useState<Analyse | null>(null);
  useEffect(() => { if (wishes.merkliste.length) loadAnalyse().then(setUs, () => {}); }, [wishes.merkliste.length]);
  useEffect(() => {
    let live = true;
    for (const c of wishes.cards) {
      germanCard(c.id).then((d) => live && setGerman((g) => ({ ...g, [c.id]: values(mainVariant(d)).trend })), () => live && setGerman((g) => ({ ...g, [c.id]: null })));
    }
    return () => { live = false; };
  }, [wishes.cards]);

  const rows: Row[] = [
    ...wishes.cards.map((c) => ({ key: `de:${c.id}`, name: c.name, sub: `${c.setName} · Nr. ${c.localId} · Cardmarket-Trend`, image: c.image, price: german[c.id],
      remove: () => ({ ...wishes, cards: wishes.cards.filter((x) => x.id !== c.id) }) })),
    ...wishes.merkliste.map((id) => {
      const e = us?.entries.find((x) => x.id === id);
      return { key: `tp:${id}`, name: e?.name ?? `Produkt ${id}`, sub: e ? `${shortSet(e.setName)} · US-Markt` : 'US-Markt', image: `https://tcgplayer-cdn.tcgplayer.com/product/${id}_200w.jpg`,
        price: e && us?.rate ? Math.round(e.now * us.rate) : us ? null : undefined,
        remove: () => ({ ...wishes, merkliste: wishes.merkliste.filter((x) => x !== id) }) };
    }),
  ];
  const reached = (r: Row) => !!r.price && !!wishes.targets[r.key] && r.price <= wishes.targets[r.key];
  const hits = rows.filter(reached).length;

  return (
    <>
      <CardSearch action="Merken" onPick={(c) => { if (!wishes.cards.some((w) => w.id === c.id)) onWishes({ ...wishes, cards: [...wishes.cards, { id: c.id, name: c.name, setName: c.setName, localId: c.localId, image: c.image }] }); }} />
      {hits > 0 && <p className="ok" role="status">{hits} Wunschpreis{hits > 1 ? 'e' : ''} erreicht.</p>}
      {!rows.length && <p className="muted">Noch nichts gemerkt. Suche oben eine Karte, oder merke sie in „Lücken“ bzw. in der Analyse-Suche.</p>}
      {[...rows].sort((a, b) => Number(reached(b)) - Number(reached(a))).map((r) => (
        <section className={`panel offer-line ${reached(r) ? 'reached' : ''}`} key={r.key}>
          <div className="offer-head">
            <Thumb src={r.image} sealed={false} />
            <span><b>{r.name}</b><small>{r.sub}</small></span>
            <button className="icon-button" aria-label={`${r.name} entfernen`} onClick={() => { const next = r.remove(); const { [r.key]: _, ...targets } = next.targets; onWishes({ ...next, targets }); }}><Trash2 size={17} /></button>
          </div>
          <div className="offer-inputs">
            <label><small>Aktuell</small><b>{r.price === undefined ? '…' : r.price === null ? 'kein Preis' : euro(r.price)}</b></label>
            <Target cents={wishes.targets[r.key]} onSave={(c) => {
              const targets = { ...wishes.targets };
              if (c) targets[r.key] = c; else delete targets[r.key];
              onWishes({ ...wishes, targets });
            }} />
          </div>
          {reached(r) && <p className="positive">✓ Wunschpreis erreicht</p>}
        </section>
      ))}
      <p className="muted">Geprüft wird, wenn du diese Seite öffnest. Es gibt keine Push-Nachricht.</p>
    </>
  );
}
