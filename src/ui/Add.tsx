import { useMemo, useState } from 'react';
import { ChevronLeft, Package, Search, Plus } from 'lucide-react';
import type { Data, Expense, Item, Metric, Snapshot } from '../lib/types';
import { getCard, priceFrom, searchCards, type CardDetail, type CardHit, type Lang, type Variant } from '../lib/tcgdex';
import { downloadProducts, itemPrice, PRODUCT_FILE_URL, searchProducts, type Guide, type Product } from '../lib/cardmarket';
import { germanName, type SetPair } from '../lib/german';
import { euro, parseEuro, today, uid } from '../lib/format';
import { setMeta, write } from '../lib/db';
import { draftOf, emptyItem, guessProductType, ItemFields, PurchaseFields, toPurchase } from './Forms';
import { CardImg, Field, Head } from './common';
import { useOnce } from './useOnce';

type Props = {
  data: Data; setPairs: SetPair[]; metric: Metric; guide: Guide | null; products: Product[]; onProducts: (p: Product[]) => void;
  onSaved: (id: string) => void; onExpense: () => void; onSealed: () => void;
};
const LANG_NAME: Record<Lang, string> = { de: 'Deutsch', en: 'Englisch', ja: 'Japanisch' };

export default function Add({ data, setPairs, metric, guide, products, onProducts, onSaved, onExpense, onSealed }: Props) {
  const [kind, setKind] = useState<Item['kind'] | 'expense'>('card');
  const [adjust, setAdjust] = useState(false);
  const once = useOnce();
  const [listState, setListState] = useState<'' | 'loading' | 'failed'>('');
  const [spent, setSpent] = useState({ amount: '', date: today(), note: '' });
  const [item, setItem] = useState<Item>(() => emptyItem('card'));
  const [draft, setDraft] = useState(() => draftOf());
  const [value, setValue] = useState('');
  const [query, setQuery] = useState('');
  const [sealedQuery, setSealedQuery] = useState(''); // erst beim Absenden gesucht
  const [lang, setLang] = useState<Lang>('de');
  const [hits, setHits] = useState<CardHit[] | null>(null);
  const [card, setCard] = useState<CardDetail | null>(null);
  const [variant, setVariant] = useState<Variant | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [searchError, setSearchError] = useState('');
  const [shown, setShown] = useState(30);

  /** Produktliste beim ersten Mal (und danach wöchentlich) holen. */
  async function loadProducts(force = false) {
    const last = Number(localStorage.getItem('productsAt') ?? 0);
    if (!navigator.onLine || listState === 'loading' || (!force && products.length && Date.now() - last < 7 * 86_400_000)) return;
    setListState('loading');
    try {
      const list = await downloadProducts();
      await setMeta('products', list);
      onProducts(list);
      localStorage.setItem('productsAt', String(Date.now()));
      setListState('');
    } catch { setListState('failed'); }
  }

  const reset = (k: Item['kind'] | 'expense' = kind) => {
    setKind(k); setItem(emptyItem(k === 'sealed' ? 'sealed' : 'card')); setCard(null); setVariant(null); setHits(null); setQuery(''); setSealedQuery('');
    setError(''); setSearchError(''); setDraft(draftOf()); setValue(''); setAdjust(false);
    if (k === 'sealed') loadProducts().then(onSealed);
    scrollTo(0, 0);
  };

  const de = (name: string) => germanName(name, setPairs);

  async function saveExpense() {
    const cents = parseEuro(spent.amount);
    if (cents === null || Number.isNaN(cents) || cents === 0) return setError('Bitte einen Betrag wie 10,00 eingeben.');
    if (!spent.date || spent.date > today()) return setError('Bitte ein gültiges Datum wählen.');
    const expense: Expense = { id: uid(), date: spent.date, cents, note: spent.note.trim() || 'Ausgabe', kind: 'expense' };
    try { await once(async () => { await write({ expenses: [expense] }); onExpense(); }); }
    catch (e) { setError(`Speichern fehlgeschlagen: ${(e as Error).message}`); }
  }

  async function run() {
    if (query.trim().length < 2) return setSearchError('Bitte mindestens 2 Zeichen eingeben.');
    setBusy(true); setSearchError(''); setHits(null); setShown(30);
    try { setHits(await searchCards(query, lang)); } catch (e) { setSearchError((e as Error).message); }
    setBusy(false);
  }

  function applyVariant(base: Item, c: CardDetail, v: Variant): Item {
    const has = priceFrom(v.pricing, v, metric) !== null;
    return {
      ...base, variant: [v.label, c.rarity].filter(Boolean).join(' · '), cardmarketId: v.cardmarketId, autoPrice: has,
      link: { tcgdexId: c.id, lang, variantType: v.type, foil: v.foil },
    };
  }

  async function choose(hit: CardHit) {
    setBusy(true); setSearchError('');
    try {
      const c = await getCard(hit.id, lang);
      c.image ||= hit.image;
      const v = c.variants[0];
      setCard(c); setVariant(v); setValue(''); setAdjust(false); setError('');
      setItem(applyVariant({ ...emptyItem('card'), name: c.name, setName: c.setName || hit.setName, number: c.localId, image: c.image, language: LANG_NAME[lang] }, c, v));
    } catch (e) { setSearchError((e as Error).message); }
    setBusy(false);
  }

  const reversed = item.link?.variantType === 'reverse' && !item.link.foil;
  const suggestion = variant
    ? priceFrom(variant.pricing, variant, metric)
    : guide && item.cardmarketId ? itemPrice(guide, item.cardmarketId, metric, item.kind === 'sealed', reversed) : null;

  const duplicate = data.items.find((x) => x.kind === item.kind && (item.link
    ? x.link?.tcgdexId === item.link.tcgdexId && x.link.variantType === item.link.variantType && x.link.foil === item.link.foil && x.language === item.language && x.condition === item.condition
    : !!item.name.trim() && x.name.toLowerCase() === item.name.trim().toLowerCase() && x.setName === item.setName && x.number === item.number && x.variant === item.variant && x.language === item.language && x.condition === item.condition));

  async function save(target?: Item) {
    setError('');
    if (!target && !item.name.trim()) return setError('Bitte einen Namen eingeben.');
    const id = target?.id ?? item.id;
    const purchase = toPurchase(draft, id);
    if (typeof purchase === 'string') return setError(purchase);
    let manual = parseEuro(value);
    if (Number.isNaN(manual)) return setError('Bitte den Preis wie 12,50 eingeben.');
    // Angepasster Preis: Trend bleibt gespeichert, angezeigt wird im selben Verhältnis.
    const adjusting = adjust && suggestion !== null;
    if (adjusting && !manual) return setError('Bitte deinen Preis eintragen oder den Haken entfernen.');
    const itemAdjust = adjusting ? { on: true, refCents: manual!, baseCents: suggestion! } : undefined;
    if (adjusting) manual = null;
    const snapshots: Snapshot[] = [];
    const base = { id: uid(), itemId: id, fetchedAt: new Date().toISOString(), currency: 'EUR' as const };
    if (manual !== null) snapshots.push({ ...base, date: today(), unitCents: manual, source: 'manual', ref: '' });
    else if ((adjusting || (!target && item.autoPrice)) && suggestion !== null) {
      const fromCard = !!variant;
      snapshots.push({
        ...base, unitCents: suggestion, source: fromCard ? 'tcgdex' : 'cardmarket',
        date: fromCard ? String(variant!.pricing?.updated ?? today()).slice(0, 10) : guide!.date,
        ref: item.cardmarketId ? `Produkt ${item.cardmarketId}` : '',
      });
    }
    try {
      await once(async () => { await write({
        items: target
          ? adjusting ? [{ ...target, autoPrice: true, adjust: itemAdjust }] : manual !== null ? [{ ...target, autoPrice: false }] : []
          : [{ ...item, name: item.name.trim(), autoPrice: manual === null && (item.autoPrice || adjusting), adjust: itemAdjust }],
        purchases: [purchase], snapshots,
      });
      onSaved(id); });
    } catch (e) { setError(`Speichern fehlgeschlagen: ${(e as Error).message}`); }
  }

  const productHits = useMemo(
    () => (kind === 'sealed' && !item.cardmarketId ? searchProducts(products, sealedQuery, 25, (n) => germanName(n, setPairs)) : []),
    [kind, item.cardmarketId, products, sealedQuery, setPairs],
  );
  const picked = kind === 'card' ? !!card : kind === 'sealed' ? !!item.cardmarketId : false;

  return (
    <main>
      <Head eyebrow="NEUE POSITION" title="Hinzufügen" />
      <div className="segmented three">
        {([['card', 'Einzelkarte'], ['sealed', 'Sealed'], ['expense', 'Ausgabe']] as const).map(([k, label]) => (
          <button key={k} className={kind === k ? 'active' : ''} onClick={() => reset(k)}>{label}</button>
        ))}
      </div>

      {kind === 'expense' ? (
        <section className="panel">
          <h2>Geld ohne Bestand</h2>
          <p className="muted">Für Packs, die du sofort öffnest, und alles, was nicht in der Sammlung landet. Zählt in deine Gesamtbilanz.</p>
          <div className="two">
            <Field label="Betrag (€)"><input inputMode="decimal" placeholder="0,00" value={spent.amount} onChange={(e) => setSpent({ ...spent, amount: e.target.value })} /></Field>
            <Field label="Datum"><input type="date" max={today()} value={spent.date} onChange={(e) => setSpent({ ...spent, date: e.target.value })} /></Field>
          </div>
          <Field label="Wofür?"><input placeholder="z. B. 3 Packs 30 Jahre" value={spent.note} onChange={(e) => setSpent({ ...spent, note: e.target.value })} /></Field>
          {error && <p className="error" role="alert">{error}</p>}
          <button className="primary full" onClick={saveExpense}>Ausgabe speichern</button>
        </section>
      ) : (
        <>
          {picked ? (
            <button className="secondary full back" onClick={() => {
              if (kind === 'sealed') { setItem({ ...item, cardmarketId: undefined, autoPrice: false, name: '' }); }
              else { setCard(null); setVariant(null); setItem(emptyItem('card')); }
              setValue(''); setAdjust(false); setError('');
            }}><ChevronLeft size={16} /> {kind === 'card' ? 'Andere Karte wählen' : 'Anderes Produkt wählen'}</button>
          ) : (
            <section className="panel">
              <h2>{kind === 'card' ? 'Karte suchen' : 'Produkt suchen'}</h2>
              <p className="muted">{kind === 'card' ? '„Gengar“, „Gengar 154“ oder „Glurak 30 Jahre“. Oder unten selbst eintragen.' : 'z. B. „151 Top-Trainer-Box“ oder „30 Jahre“. Deutsch oder Englisch.'}</p>
              <form className="searchbox" onSubmit={(e) => {
                e.preventDefault();
                (document.activeElement as HTMLElement | null)?.blur(); // Tastatur schließen, Treffer sichtbar
                if (kind === 'card') run(); else setSealedQuery(query);
              }}>
                <Search />
                <input type="search" enterKeyHint="search" placeholder={kind === 'sealed' ? 'Produktname' : lang === 'de' ? 'z. B. Glurak 30 Jahre' : lang === 'en' ? 'e.g. Charizard 151' : '例: リザードン'} value={query} onChange={(e) => setQuery(e.target.value)} />
                {kind === 'sealed' && <button>Suchen</button>}
                {kind === 'card' && (
                  <>
                    <select aria-label="Kartensprache" value={lang} onChange={(e) => { setLang(e.target.value as Lang); setHits(null); }}>
                      <option value="de">DE</option><option value="en">EN</option><option value="ja">JA</option>
                    </select>
                    <button disabled={busy}>{busy ? '…' : 'Suchen'}</button>
                  </>
                )}
              </form>
              {kind === 'card' ? (
                <>
                  {searchError && <p className="error">{searchError}</p>}
                  {hits && !hits.length && <p className="muted">Keine Treffer. Schreibweise prüfen, andere Sprache wählen oder manuell erfassen.</p>}
                  {hits?.slice(0, shown).map((h) => (
                    <button className="result" key={h.id} onClick={() => choose(h)} disabled={busy}>
                      <CardImg src={h.image} fallback={<i>kein Bild</i>} />
                      <span><b>{h.name}</b><small>{h.setName || 'Set unbekannt'} · Nr. {h.localId}</small></span>
                      <Plus size={16} />
                    </button>
                  ))}
                  {hits && hits.length > shown && <button className="secondary full" onClick={() => setShown(shown + 30)}>Mehr anzeigen ({hits.length - shown})</button>}
                </>
              ) : (
                <>
                  {listState === 'loading' && <p className="muted">Produktliste wird geladen…</p>}
                  {!products.length && listState !== 'loading' && (
                    <div className="notice">
                      <p>{listState === 'failed' ? 'Cardmarket lässt das automatische Laden nicht zu.' : 'Die Produktliste fehlt noch.'} Einmalig so geht es:</p>
                      <p>1. <a href={PRODUCT_FILE_URL} target="_blank" rel="noreferrer">Produktliste herunterladen</a> und in „Dateien“ sichern.<br />2. Unter „Mehr“ → „Cardmarket-Datei(en) importieren“ auswählen.</p>
                      <button className="secondary full" onClick={() => loadProducts(true)}>Erneut automatisch versuchen</button>
                    </div>
                  )}
                  {sealedQuery.trim() && products.length > 0 && !productHits.length && <p className="muted">Kein Produkt gefunden. Versuche den englischen Namen oder trage es unten selbst ein.</p>}
                  {productHits.map((p) => (
                    <button className="result" key={p.id} onClick={() => setItem({ ...item, name: de(p.name), productType: guessProductType(p.name), cardmarketId: p.id, autoPrice: true })}>
                      <Package size={22} /><span><b>{de(p.name)}</b><small>{de(p.name) === p.name ? p.category : p.name}</small></span><Plus size={16} />
                    </button>
                  ))}
                </>
              )}
            </section>
          )}

      <section className="panel">
        <h2>Eintrag</h2>
        {card && variant && card.variants.length > 1 && (
          <Field label="Ausführung – bitte prüfen!">
            <select value={variant.key} onChange={(e) => { const v = card.variants.find((x) => x.key === e.target.value)!; setVariant(v); setItem(applyVariant(item, card, v)); }}>
              {card.variants.map((v) => <option key={v.key} value={v.key}>{v.label}</option>)}
            </select>
          </Field>
        )}
        <ItemFields item={item} onChange={(next) => {
          if (next.cardmarketId !== item.cardmarketId) setVariant(null);
          setItem(next);
        }} />
      </section>

      <section className="panel">
        <h2>{draft.pulled ? 'Herkunft' : 'Kauf'}</h2>
        <PurchaseFields draft={draft} onChange={setDraft} card={kind === 'card'} />
      </section>

      <section className="panel">
        <h2>Marktwert</h2>
        {suggestion !== null ? (
          <>
            <p className="info">Cardmarket-Richtwert: <b>{euro(suggestion)}</b> pro Stück</p>
            <p className="muted">Gilt für alle Sprachen und Zustände zusammen.</p>
            <label className="check"><input type="checkbox" checked={item.autoPrice || adjust} disabled={adjust || !!value} onChange={(e) => setItem({ ...item, autoPrice: e.target.checked })} /> Preis automatisch übernehmen</label>
            <label className="check"><input type="checkbox" checked={adjust} onChange={(e) => setAdjust(e.target.checked)} /> Preis manuell anpassen</label>
          </>
        ) : <p className="muted">{kind === 'card' ? 'Für diese Ausführung gibt es keinen verlässlichen automatischen Preis.' : 'Noch kein Preis da. Lässt du das Feld leer, wird er automatisch nachgetragen, sobald Cardmarket einen liefert.'}</p>}
        {(suggestion === null || adjust || !item.autoPrice || value) && (
          <Field label={adjust ? 'Dein Preis pro Stück (€)' : 'Eigener Wert pro Stück (€)'} hint={adjust ? 'Folgt prozentual dem Cardmarket-Trend.' : undefined}>
            <input inputMode="decimal" placeholder="0,00" value={value} onChange={(e) => setValue(e.target.value)} />
          </Field>
        )}
      </section>

      {error && <p className="error" role="alert">{error}</p>}
      {duplicate && (
        <div className="notice">
          <p><b>{duplicate.name}</b> ist schon in deiner Sammlung.</p>
          <button className="primary full" onClick={() => save(duplicate)}>Als weiteren Kauf hinzufügen</button>
        </div>
      )}
      <button className={duplicate ? 'secondary full' : 'primary full'} onClick={() => save()}>{duplicate ? 'Trotzdem separate Position anlegen' : 'Eintrag speichern'}</button>
      <button className="text-button cancel" onClick={() => reset()}>Abbrechen</button>
        </>
      )}
    </main>
  );
}
