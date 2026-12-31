import { useEffect, useRef, useState } from 'react';
import { Star } from 'lucide-react';
import type { Position } from '../lib/calc';
import { euro } from '../lib/format';
import { listSets, setCards as fetchSet, type CardHit } from '../lib/tcgdex';
import { germanCard, mainVariant, values, type Wishes } from '../lib/wishes';
import { Thumb } from './common';

const setOf = (id: string) => id.slice(0, id.lastIndexOf('-'));

export function Gaps({ list, wishes, onWishes }: { list: Position[]; wishes: Wishes; onWishes: (w: Wishes) => void }) {
  const owned = new Set(list.filter((p) => p.quantity > 0 && p.item.link && p.item.link.lang !== 'ja').map((p) => p.item.link!.tcgdexId));
  const [sets, setSets] = useState<{ id: string; name: string }[]>([]);
  const [setId, setSetId] = useState('');
  const [cards, setCards] = useState<CardHit[] | null>(null);
  const [prices, setPrices] = useState<Record<string, number | null>>({});
  const [progress, setProgress] = useState('');
  const [error, setError] = useState('');
  const [all, setAll] = useState(false);
  const run = useRef(0);
  useEffect(() => { listSets('de').then(setSets, (e) => setError((e as Error).message)); return () => { run.current++; }; }, []);
  useEffect(() => {
    if (!setId) return;
    let live = true;
    run.current++;
    setCards(null); setError(''); setProgress(''); setAll(false);
    setCards_(setId).then((c) => live && setCards(c), (e) => live && setError((e as Error).message));
    return () => { live = false; };
  }, [setId]);

  const mine = sets.filter((s) => [...owned].some((id) => setOf(id) === s.id));
  const missing = cards?.filter((c) => !owned.has(c.id)) ?? [];
  const known = missing.filter((c) => prices[c.id] != null);
  const sum = known.reduce((n, c) => n + prices[c.id]!, 0);
  const sorted = known.length ? [...missing].sort((a, b) => (prices[b.id] ?? -1) - (prices[a.id] ?? -1)) : missing;

  async function estimate() {
    const me = ++run.current;
    const todo = missing.filter((c) => prices[c.id] === undefined);
    let done = 0;
    const worker = async () => {
      for (let c = todo.shift(); c && run.current === me; c = todo.shift()) {
        try {
          const price = values(mainVariant(await germanCard(c.id))).trend;
          const id = c.id;
          setPrices((p) => ({ ...p, [id]: price }));
        } catch { /* beim nächsten Versuch erneut */ }
        setProgress(`${++done} Preise geladen…`);
      }
    };
    await Promise.all(Array.from({ length: 6 }, worker));
    if (run.current === me) setProgress('');
  }

  const toggle = (c: CardHit) => {
    const has = wishes.cards.some((w) => w.id === c.id);
    onWishes({ ...wishes, cards: has ? wishes.cards.filter((w) => w.id !== c.id) : [...wishes.cards, { id: c.id, name: c.name, setName: c.setName, localId: c.localId, image: c.image }] });
  };

  return (
    <>
      <select className="full" aria-label="Set wählen" value={setId} onChange={(ev) => setSetId(ev.target.value)}>
        <option value="">Set wählen…</option>
        {mine.length > 0 && <optgroup label="In deiner Sammlung">{mine.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</optgroup>}
        <optgroup label="Alle Sets">{[...sets].reverse().map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</optgroup>
      </select>
      {error && <p className="error" role="alert">{error}</p>}
      {setId && !cards && !error && <p className="muted">Lädt…</p>}
      {cards && <>
        <div className="detail-grid">
          <div><small>Vorhanden</small><b>{cards.length - missing.length} / {cards.length}</b></div>
          <div><small>Fehlen</small><b>{missing.length}</b></div>
          <div><small>Kosten (Trend)</small><b>{known.length ? euro(sum) : '–'}</b></div>
        </div>
        {known.length > 0 && known.length < missing.length && <p className="muted">Summe für {known.length} von {missing.length} fehlenden Karten; der Rest hat (noch) keinen Preis.</p>}
        {missing.length > 0 && <button className="secondary full" disabled={!!progress} onClick={estimate}>{progress || 'Kosten schätzen'}</button>}
        <p className="muted">Gezählt wird jede Kartennummer einmal (ohne Reverse-Varianten). Nur Karten, die du über die Kartensuche hinzugefügt hast, gelten als vorhanden.</p>
        {sorted.slice(0, all ? undefined : 40).map((c) => {
          const on = wishes.cards.some((w) => w.id === c.id);
          return (
            <button className="item-row" key={c.id} aria-pressed={on} onClick={() => toggle(c)}>
              <Thumb src={c.image} sealed={false} />
              <span className="item-info"><b>{c.name}</b><small>Nr. {c.localId}</small></span>
              <span className="item-value"><b>{prices[c.id] != null ? euro(prices[c.id]!) : ''}</b><small><Star size={14} fill={on ? 'currentColor' : 'none'} /> {on ? 'gemerkt' : 'merken'}</small></span>
            </button>
          );
        })}
        {!all && sorted.length > 40 && <button className="secondary full" onClick={() => setAll(true)}>Alle {sorted.length} anzeigen</button>}
      </>}
    </>
  );
}
const setCards_ = (id: string) => fetchSet(id, 'de');
