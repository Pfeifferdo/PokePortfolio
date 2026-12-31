import { useState } from 'react';
import { Search } from 'lucide-react';
import { searchCards, type CardHit } from '../lib/tcgdex';
import { Thumb } from './common';

/** Deutsche Kartensuche; ein Treffer wird mit onPick übernommen. */
export function CardSearch({ onPick, action }: { onPick: (c: CardHit) => void; action: string }) {
  const [query, setQuery] = useState('');
  const [hits, setHits] = useState<CardHit[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [shown, setShown] = useState(8);
  return (
    <>
      <form className="searchbox" onSubmit={async (ev) => {
        ev.preventDefault();
        if (!query.trim()) return;
        setBusy(true); setError(''); setShown(8);
        try { setHits(await searchCards(query, 'de')); } catch (e) { setError((e as Error).message); setHits(null); }
        setBusy(false);
      }}>
        <Search />
        <input type="search" value={query} placeholder="Karte, z. B. Mew 30 Jahre" aria-label="Karte suchen" onChange={(ev) => setQuery(ev.target.value)} />
        <button disabled={busy}>{busy ? '…' : 'Suchen'}</button>
      </form>
      {error && <p className="error" role="alert">{error}</p>}
      {hits && !hits.length && <p className="muted">Keine Treffer.</p>}
      {hits?.slice(0, shown).map((c) => (
        <button className="item-row" key={c.id} onClick={() => { onPick(c); setHits(null); setQuery(''); }}>
          <Thumb src={c.image} sealed={false} />
          <span className="item-info"><b>{c.name}</b><small>{c.setName} · Nr. {c.localId}</small></span>
          <span className="item-value"><small>{action}</small></span>
        </button>
      ))}
      {hits && hits.length > shown && <button className="secondary full" onClick={() => setShown(shown + 12)}>Weitere Treffer ({hits.length - shown})</button>}
      {hits && hits.length > 0 && <button className="secondary full" onClick={() => setHits(null)}>Suche schließen</button>}
    </>
  );
}
