import { useEffect, useState } from 'react';
import { Trash2 } from 'lucide-react';
import { germanFactor, planBuy } from '../lib/buy';
import { getMeta, setMeta, write } from '../lib/db';
import { centsToInput, euro, parseEuro, today, uid } from '../lib/format';
import type { Data, Metric } from '../lib/types';
import { germanCard, judge, mainVariant, values, FEE } from '../lib/wishes';
import { searchCards, type CardDetail, type CardHit } from '../lib/tcgdex';
import { CardSearch } from './CardSearch';

/** asked/own als Eingabetext; own leer = Cardmarket-Trend. */
type Line = { key: string; id: string; name: string; setName: string; localId: string; variant: string; asked: string; own: string };

const cents = (s: string) => parseEuro(s) || 0;

function ScamHint() {
  return <p className="notice">Weit unter Marktwert ist das häufigste Zeichen für Fälschung oder Betrug. Verlange Fotos von Vorder- und Rückseite mit einem Zettel (Name, Datum) und zahle nur mit Käuferschutz, nie per „Freunde und Familie“ oder Überweisung.</p>;
}

function Entry({ line, onChange, onRemove, onValue }: { line: Line; onChange: (p: Partial<Line>) => void; onRemove: () => void; onValue: (v: number | null) => void }) {
  const [card, setCard] = useState<CardDetail | null>(null);
  const [error, setError] = useState('');
  const [others, setOthers] = useState<{ localId: string; trend: number }[]>([]);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let live = true;
    setError('');
    germanCard(line.id).then((c) => live && setCard(c), (e) => live && setError((e as Error).message));
    return () => { live = false; };
  }, [line.id, attempt]);
  // Gleicher Name im selben Set: Verwechslungsgefahr bei sehr unterschiedlichen Preisen.
  useEffect(() => {
    let live = true;
    searchCards(`${line.name} ${line.setName}`, 'de').then(async (hits) => {
      const same = hits.filter((h: CardHit) => h.id !== line.id && h.setName === line.setName && h.name === line.name).slice(0, 6);
      const found = await Promise.allSettled(same.map((h) => germanCard(h.id)));
      if (live) setOthers(found.flatMap((r) => {
        const t = r.status === 'fulfilled' ? values(mainVariant(r.value)).trend : null;
        return r.status === 'fulfilled' && t ? [{ localId: r.value.localId, trend: t }] : [];
      }));
    }).catch(() => {});
    return () => { live = false; };
  }, [line.id, line.name, line.setName]);

  const variant = card ? card.variants.find((v) => v.key === line.variant) ?? mainVariant(card) : null;
  const price = variant ? values(variant) : null;
  const value = line.own ? cents(line.own) || null : price?.trend ?? null;
  useEffect(() => { onValue(value); }, [value]);
  const asked = cents(line.asked);
  const result = value ? judge(value, asked) : null;

  return (
    <section className="panel offer-line">
      <div className="offer-head">
        <span><b>{line.name}</b><small>{line.setName} · Nr. {line.localId}</small></span>
        <button className="icon-button" aria-label={`${line.name} entfernen`} onClick={onRemove}><Trash2 size={17} /></button>
      </div>
      {error && <p className="error">{error} <button className="secondary" onClick={() => setAttempt(attempt + 1)}>Erneut</button></p>}
      {!card && !error && <p className="muted">Preis wird geladen…</p>}
      {card && card.variants.length > 1 && <select aria-label="Ausführung" value={variant!.key} onChange={(ev) => onChange({ variant: ev.target.value })}>
        {card.variants.map((v) => <option key={v.key} value={v.key}>{v.label}</option>)}
      </select>}
      {price && <p className="muted">Trend {price.trend ? euro(price.trend) : '–'} · 7 Tage {price.avg7 ? euro(price.avg7) : '–'} · 30 Tage {price.avg30 ? euro(price.avg30) : '–'}</p>}
      <div className="offer-inputs">
        <label><small>Verlangt (€)</small><input inputMode="decimal" value={line.asked} onChange={(ev) => onChange({ asked: ev.target.value })} /></label>
        <label><small>Eigener Wert (€)</small><input inputMode="decimal" value={line.own} placeholder={price?.trend ? (price.trend / 100).toFixed(2).replace('.', ',') : ''} onChange={(ev) => onChange({ own: ev.target.value })} /></label>
      </div>
      {result && <p>Gebot <b>{euro(result.bid)}</b> · höchstens <b>{euro(result.limit)}</b>{result.verdict && ` · ${result.verdict}`}</p>}
      {result?.suspect && <ScamHint />}
      {others.length > 0 && <p className="notice">Gleicher Name im Set: {others.map((o) => `Nr. ${o.localId} ≈ ${euro(o.trend)}`).join(', ')}. Lass dir die Nummer bestätigen.</p>}
    </section>
  );
}

export function Offer({ data, metric, onChanged }: { data: Data; metric: Metric; onChanged: () => Promise<void> }) {
  const [buy, setBuy] = useState<{ price: string; shipping: string } | null>(null);
  const [message, setMessage] = useState<{ text: string; error: boolean } | null>(null);
  const [saving, setSaving] = useState(false);
  const german = germanFactor(data.items);
  const [lines, setLines] = useState<Line[] | null>(null);
  const [worth, setWorth] = useState<Record<string, number | null>>({});
  const [total, setTotal] = useState('');
  const [copied, setCopied] = useState(false);
  useEffect(() => { getMeta<{ lines: Line[]; total: string }>('angebot').then((a) => { setLines(a?.lines ?? []); setTotal(a?.total ?? ''); }); }, []);
  const save = (next: Line[], sum = total) => { setLines(next); setTotal(sum); setCopied(false); setBuy(null); setMeta('angebot', { lines: next, total: sum }); };
  if (!lines) return <p className="muted">Lädt…</p>;

  const add = (c: CardHit) => save([...lines, { key: `${c.id}-${Date.now()}`, id: c.id, name: c.name, setName: c.setName, localId: c.localId, variant: '', asked: '', own: '' }]);
  const priced = lines.filter((l) => worth[l.key]);
  const value = priced.reduce((n, l) => n + worth[l.key]!, 0);
  // Gesamtpreis hat Vorrang; sonst die Summe der Einzelpreise, aber nur wenn alle eingetragen sind.
  const singles = priced.every((l) => cents(l.asked) > 0) ? priced.reduce((n, l) => n + cents(l.asked), 0) : 0;
  const asked = cents(total) || singles;
  const result = value ? judge(value, asked) : null;

  async function applyGerman() {
    const next = await Promise.all(lines!.map(async (l) => {
      try {
        const card = await germanCard(l.id);
        const trend = values(card.variants.find((v) => v.key === l.variant) ?? mainVariant(card)).trend;
        return trend ? { ...l, own: centsToInput(Math.round(trend * german!.factor)) } : l;
      } catch { return l; }
    }));
    save(next);
  }

  async function saveBuy() {
    const price = parseEuro(buy!.price), shipping = parseEuro(buy!.shipping) ?? 0;
    if (price === null || Number.isNaN(price) || Number.isNaN(shipping)) return setMessage({ text: 'Bitte Beträge wie 210 oder 4,50 eingeben.', error: true });
    if (lines!.some((l) => !worth[l.key])) return setMessage({ text: 'Mindestens eine Karte hat noch keinen Wert. Warte, bis die Preise geladen sind, oder trag einen „Eigenen Wert“ ein.', error: true });
    setSaving(true);
    try {
      const cards = await Promise.all(lines!.map(async (l) => {
        const card = await germanCard(l.id);
        return { card, variant: card.variants.find((v) => v.key === l.variant) ?? mainVariant(card), weight: worth[l.key] ?? 0 };
      }));
      await write(planBuy(data, cards, price, shipping, metric, today(), uid));
      save([], ''); setWorth({});
      setMessage({ text: `${cards.length} Karte(n) für ${euro(price + shipping)} in die Sammlung übernommen.`, error: false });
      await onChanged();
    } catch (e) { setMessage({ text: `Nichts gespeichert. ${(e as Error).message}`, error: true }); }
    setSaving(false);
  }

  return (
    <>
      <p className="muted">Karten eines Angebots hinzufügen und den verlangten Preis eintragen. Preise: Cardmarket über TCGdex, nicht nach Sprache oder Zustand getrennt.</p>
      {message && <p className={message.error ? 'error' : 'ok'} role="status">{message.text}</p>}
      <CardSearch action="Hinzufügen" onPick={(c) => { setMessage(null); add(c); }} />
      {german && lines.length > 0 && <button className="secondary full" onClick={applyGerman}>
        Deutschen Wert übernehmen ({german.factor >= 1 ? '+' : '−'}{Math.abs(Math.round((german.factor - 1) * 100))} %, aus {german.count} Anpassung{german.count > 1 ? 'en' : ''})
      </button>}
      {lines.map((l) => <Entry key={l.key} line={l} onChange={(p) => save(lines.map((x) => (x.key === l.key ? { ...x, ...p } : x)))}
        onRemove={() => save(lines.filter((x) => x.key !== l.key))} onValue={(v) => setWorth((w) => (w[l.key] === v ? w : { ...w, [l.key]: v }))} />)}
      {lines.length > 0 && <section className="panel">
        <h2>Zusammen</h2>
        <div className="offer-inputs"><label><small>Gesamtpreis verlangt (€, falls Paket)</small><input inputMode="decimal" value={total} placeholder={singles ? (singles / 100).toFixed(2).replace('.', ',') : ''} onChange={(ev) => save(lines, ev.target.value)} /></label></div>
        <div className="detail-grid">
          <div><small>Wert</small><b>{euro(value)}</b></div>
          <div><small>Gebot</small><b>{result ? euro(result.bid) : '–'}</b></div>
          <div><small>Höchstens</small><b>{result ? euro(result.limit) : '–'}</b></div>
        </div>
        {priced.length < lines.length && <p className="error">{lines.length - priced.length} Karte(n) ohne Wert sind nicht eingerechnet. Trag einen eigenen Wert ein.</p>}
        {result && asked > 0 && <p><b>{result.verdict}.</b> Verlangt {euro(asked)}. Beim Weiterverkauf zum Wert blieben nach {FEE * 100} % Gebühr {euro(result.profit)} (ohne Versand).</p>}
        {result?.suspect && <ScamHint />}
        {result && <button className="secondary full" onClick={async () => {
          await navigator.clipboard?.writeText(`Hallo, ich nehme ${lines.length === 1 ? 'die Karte' : `alle ${lines.length} Karten`} für ${euro(result.bid)}. Passt das? Schick mir bitte noch Fotos von Vorder- und Rückseite mit sichtbarer Kartennummer. Viele Grüße`).then(() => setCopied(true), () => {});
        }}>{copied ? 'Kopiert' : 'Nachricht mit Gebot kopieren'}</button>}
        {!buy && <button className="primary full" onClick={() => { setMessage(null); setBuy({ price: centsToInput(asked || result?.bid || null), shipping: '' }); }}>Gekauft – in die Sammlung</button>}
        {buy && <>
          <div className="offer-inputs">
            <label><small>Bezahlt für alle (€)</small><input inputMode="decimal" value={buy.price} onChange={(ev) => setBuy({ ...buy, price: ev.target.value })} /></label>
            <label><small>Versand (€)</small><input inputMode="decimal" value={buy.shipping} onChange={(ev) => setBuy({ ...buy, shipping: ev.target.value })} /></label>
          </div>
          <p className="muted">Als Deutsch, Near Mint, Kaufdatum heute. Der Preis wird nach Wert auf die Karten verteilt.</p>
          {priced.length < lines.length && <p className="error">Speichern geht erst, wenn jede Karte einen Wert hat – sonst würde sie mit 0 € gebucht.</p>}
          <button className="primary full" disabled={saving || priced.length < lines.length} onClick={saveBuy}>{saving ? 'Speichert…' : `${lines.length} Karte(n) speichern`}</button>
          <button className="secondary full" onClick={() => setBuy(null)}>Abbrechen</button>
        </>}
        <button className="secondary full" onClick={() => { if (confirm('Angebot leeren?')) { save([], ''); setWorth({}); } }}>Neues Angebot</button>
      </section>}
    </>
  );
}
