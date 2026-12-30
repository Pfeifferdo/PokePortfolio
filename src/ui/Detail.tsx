import { useState } from 'react';
import { ExternalLink, PackageOpen, Pencil, Plus, RefreshCw, Trash2, X } from 'lucide-react';
import { bySnapshotTime, purchaseTotal, type Position } from '../lib/calc';
import { SOURCE_LABEL, type Data, type Item, type Purchase } from '../lib/types';
import { centsToInput, dateDe, euro, parseEuro, today, uid } from '../lib/format';
import { apply, loadAll, removeItem, removeRow, write } from '../lib/db';
import { openUnits } from '../lib/inventory';
import { cardmarketUrl } from '../lib/links';
import { germanName, type SetPair } from '../lib/german';
import { draftOf, ItemFields, PurchaseFields, toPurchase, type PurchaseDraft } from './Forms';
import { Profit, Sheet, Thumb, Field } from './common';
import { ValueChart } from './Charts';
import { useOnce } from './useOnce';
import { MarketHistory } from './MarketHistory';

type Props = { p: Position; data: Data; setPairs: SetPair[]; onClose: () => void; onChanged: () => Promise<void>; onRefresh: () => Promise<void>; refreshing: boolean };

export default function Detail({ p, data, setPairs, onClose, onChanged, onRefresh, refreshing }: Props) {
  const { item } = p;
  const once = useOnce();
  const [edit, setEdit] = useState<Item | null>(null);
  const [buy, setBuy] = useState<{ id?: string; draft: PurchaseDraft } | null>(null);
  const [value, setValue] = useState('');
  const [date, setDate] = useState(today());
  const [error, setError] = useState('');
  const canAuto = !!item.link || !!item.cardmarketId;
  const [opening, setOpening] = useState<{ count: string; date: string } | null>(null);
  const [adjustValue, setAdjustValue] = useState('');
  // Eigener Schalter: das Feld bleibt sichtbar, auch wenn es kurz leer ist.
  const [adjustOpen, setAdjustOpen] = useState(false);
  // Letzter automatisch geholter Originalpreis (unangepasst).
  const raw = data.snapshots.filter((s) => s.itemId === item.id && s.source !== 'manual').sort(bySnapshotTime).at(-1);

  const run = async (job: () => Promise<unknown>) => !!(await once(async () => {
    try { await job(); await onChanged(); setError(''); return true; }
    catch (e) { setError(`Das hat nicht geklappt: ${(e as Error).message}`); return false; }
  }));

  if (edit) {
    return (
      <Sheet title="Bearbeiten" onClose={() => { setEdit(null); setError(''); }}>
        <ItemFields item={edit} onChange={setEdit} />
        {error && <p className="error">{error}</p>}
        <button className="primary full" onClick={async () => {
          if (!edit.name.trim()) return setError('Bitte einen Namen eingeben.');
          // Andere Produkt-ID = die alte Kartenverknüpfung passt nicht mehr.
          const same = edit.cardmarketId === item.cardmarketId;
          const link = same ? edit.link : undefined;
          const adjust = same ? edit.adjust : undefined;
          if (await run(() => write({ items: [{ ...edit, link, adjust, name: edit.name.trim() }] }))) setEdit(null);
        }}>Änderungen speichern</button>
      </Sheet>
    );
  }

  if (buy) {
    return (
      <Sheet title={buy.id ? 'Kauf bearbeiten' : 'Kauf hinzufügen'} onClose={() => { setBuy(null); setError(''); }}>
        <PurchaseFields draft={buy.draft} onChange={(draft) => setBuy({ ...buy, draft })} card={item.kind === 'card'} />
        {error && <p className="error">{error}</p>}
        <button className="primary full" onClick={async () => {
          const result = toPurchase(buy.draft, item.id, buy.id);
          if (typeof result === 'string') return setError(result);
          if (await run(() => write({ purchases: [result] }))) setBuy(null);
        }}>Kauf speichern</button>
      </Sheet>
    );
  }

  if (opening) {
    return (
      <Sheet title="Öffnen" onClose={() => { setOpening(null); setError(''); }}>
        <p className="muted"><b>{item.name}</b> verlässt die Sammlung. Der bezahlte Betrag bleibt in deinen Ausgaben. Rückgängig geht unter „Mehr → Ausgaben & Geöffnetes“.</p>
        <div className="two">
          {p.quantity > 1 && <Field label={`Anzahl (von ${p.quantity})`}><input inputMode="numeric" value={opening.count} onChange={(e) => setOpening({ ...opening, count: e.target.value })} /></Field>}
          <Field label="Geöffnet am"><input type="date" max={today()} value={opening.date} onChange={(e) => setOpening({ ...opening, date: e.target.value })} /></Field>
        </div>
        {p.unknownCostQty > 0 && <p className="notice">Für manche Stücke fehlt der Kaufpreis. Sie zählen mit 0 € in den Ausgaben – trage ihn vorher nach, wenn du ihn kennst.</p>}
        {error && <p className="error">{error}</p>}
        <button className="primary full" onClick={async () => {
          if (!opening.date || opening.date > today()) return setError('Bitte ein gültiges Datum wählen.');
          const all = Number(opening.count) === p.quantity;
          if (await run(async () => apply(openUnits(await loadAll(), item, Number(opening.count), opening.date)))) { setOpening(null); if (all) onClose(); }
        }}><PackageOpen size={17} /> Jetzt öffnen</button>
      </Sheet>
    );
  }

  const german = item.kind === 'sealed' && item.cardmarketId ? germanName(item.name, setPairs) : item.name;

  const deletePurchase = (x: Purchase) => {
    if (p.purchases.length === 1) return setError('Das ist der einzige Kauf. Lösche stattdessen die ganze Position.');
    if (confirm(`Kauf vom ${dateDe(x.date)} löschen?`)) run(() => removeRow('purchases', x.id));
  };

  return (
    <Sheet title={item.kind === 'card' ? 'Karte' : 'Sealed'} onClose={onClose}>
      <div className="detail-top">
        <Thumb src={item.image} sealed={item.kind === 'sealed'} />
        <div>
          <h2>{item.name}</h2>
          <p className="muted">{[item.setName, item.number && `Nr. ${item.number}`, item.productType, item.variant].filter(Boolean).join(' · ')}</p>
          <p className="muted">{item.language} · {item.condition}</p>
        </div>
      </div>

      <a className="secondary full" href={cardmarketUrl(item)} target="_blank" rel="noreferrer"><ExternalLink size={16} /> Bei Cardmarket ansehen</a>
      {item.kind === 'sealed' && p.quantity > 0 && <button className="primary full" onClick={() => setOpening({ count: '1', date: today() })}><PackageOpen size={17} /> Öffnen</button>}

      <div className="detail-grid">
        <div><small>Bestand</small><b>{p.quantity}</b></div>
        <div><small>Ø Einstand / Stück</small><b>{euro(p.avgUnitCents)}</b></div>
        <div><small>Investiert</small><b>{euro(p.investedCents)}</b></div>
        <div><small>Wert / Stück</small><b>{euro(p.latest?.unitCents ?? null)}</b></div>
        <div><small>Aktueller Wert</small><b>{euro(p.valueCents)}</b></div>
        <div><small>Gewinn/Verlust</small><b><Profit cents={p.profitCents} pct={p.profitPct} /></b></div>
      </div>
      {p.unknownCostQty > 0 && <p className="notice">{p.unknownCostQty} Stück ohne Kaufpreis – Gewinn/Verlust wird erst berechnet, wenn alle Preise eingetragen sind.</p>}
      <p className="muted">
        {p.latest ? <>Preisquelle: {SOURCE_LABEL[p.latest.source]} · Stand {dateDe(p.latest.date)}{p.latest.ref && ` · ${p.latest.ref}`}{item.adjust?.on && p.latest.source !== 'manual' && raw && ` · angepasst (Trend ${euro(raw.unitCents)})`}</> : 'Noch kein Marktwert gespeichert.'}
      </p>
      {error && <p className="error" role="alert">{error}</p>}

      {p.snapshots.length > 1 && <ValueChart valueLabel="Wert / Stück" data={p.snapshots.map((s) => ({ date: s.date, value: s.unitCents }))} />}

      <MarketHistory item={item} />

      <section className="panel">
        {canAuto && raw && (
          <>
            <h2>Preis anpassen</h2>
            <label className="check"><input type="checkbox" checked={!!item.adjust?.on || adjustOpen} onChange={(e) => {
              setAdjustOpen(e.target.checked && !item.adjust);
              setAdjustValue(e.target.checked && !item.adjust ? centsToInput(raw.unitCents) : '');
              if (item.adjust) run(() => write({ items: [{ ...item, adjust: { ...item.adjust!, on: e.target.checked } }] }));
            }} /> Preis manuell anpassen</label>
            {(item.adjust?.on || adjustOpen) && (
              <>
                <Field label="Dein Preis pro Stück (€)" hint={item.adjust?.on ? `Aktuell ${Math.round((item.adjust.refCents / item.adjust.baseCents) * 100)} % vom Cardmarket-Trend (${euro(raw.unitCents)}).` : `Cardmarket-Trend: ${euro(raw.unitCents)}`}>
                  <input inputMode="decimal" placeholder={centsToInput(item.adjust?.on ? p.latest?.unitCents ?? null : null)} value={adjustValue} onChange={(e) => setAdjustValue(e.target.value)} />
                </Field>
                <button className="primary full" onClick={async () => {
                  const cents = parseEuro(adjustValue);
                  if (!cents) return setError('Bitte deinen Preis wie 139,00 eingeben.');
                  // Automatik wieder einschalten, sonst folgt der Preis dem Trend nicht. Alte manuelle Stände würden sonst vorgehen.
                  const at = new Date().toISOString();
                  const fresh = p.latest?.source === 'manual' ? [{ ...raw, id: uid(), date: today(), fetchedAt: at }] : [];
                  if (await run(() => write({ items: [{ ...item, autoPrice: true, adjust: { on: true, refCents: cents, baseCents: raw.unitCents } }], snapshots: fresh }))) { setAdjustValue(''); setAdjustOpen(false); }
                }}>Preis übernehmen</button>
              </>
            )}
          </>
        )}
        <h2 className={canAuto && raw ? 'spaced' : ''}>Eigenen Wert erfassen</h2>
        <div className="two">
          <Field label="Wert pro Stück (€)"><input inputMode="decimal" placeholder="0,00" value={value} onChange={(e) => setValue(e.target.value)} /></Field>
          <Field label="Preisdatum"><input type="date" max={today()} value={date} onChange={(e) => setDate(e.target.value)} /></Field>
        </div>
        <button className="secondary full" onClick={async () => {
          const cents = parseEuro(value);
          if (cents === null || Number.isNaN(cents)) return setError('Bitte einen Wert wie 12,50 eingeben.');
          if (!date || date > today()) return setError('Bitte ein gültiges Preisdatum wählen.');
          const ok = await run(() => write({
            // Ein nachgetragener älterer Preis lässt die Automatik an.
            items: !p.latest || date >= p.latest.date ? [{ ...item, autoPrice: false }] : [],
            snapshots: [{ id: uid(), itemId: item.id, date, fetchedAt: new Date().toISOString(), unitCents: cents, currency: 'EUR', source: 'manual', ref: '' }],
          }));
          if (ok) setValue('');
        }}>Manuellen Wert speichern</button>
        {canAuto && (
          <>
            <label className="check"><input type="checkbox" checked={item.autoPrice} onChange={(e) => run(() => write({ items: [{ ...item, autoPrice: e.target.checked }] }))} /> Automatisch aktualisieren</label>
            {item.autoPrice && item.link && <button className="secondary full" disabled={refreshing} onClick={onRefresh}><RefreshCw size={16} /> {refreshing ? 'Läuft…' : 'Preise jetzt abrufen'}</button>}
            {item.autoPrice && !item.link && <p className="muted">Neue Preise holt die App beim Öffnen selbst von Cardmarket.</p>}
            {item.lastCheck && <p className={item.lastCheck.ok ? 'muted' : 'error'}>Letzte Prüfung {dateDe(today(new Date(item.lastCheck.at)))}: {item.lastCheck.message}</p>}
          </>
        )}
      </section>

      <section className="panel">
        <div className="section-title"><h2>Käufe</h2><button className="text-button" onClick={() => setBuy({ draft: draftOf() })}><Plus size={14} /> Kauf hinzufügen</button></div>
        {p.purchases.map((x) => (
          <div className="line" key={x.id}>
            <span>
              <b>{dateDe(x.date)} · {x.quantity} × {x.pulled ? 'gezogen' : x.unitCents === null ? 'Preis unbekannt' : euro(x.unitCents)}</b>
              <small>{[x.shippingCents ? `Versand ${euro(x.shippingCents)}` : '', x.feeCents ? `Gebühren ${euro(x.feeCents)}` : '', x.vendor, x.note].filter(Boolean).join(' · ')}</small>
              <small>Gesamt {euro(purchaseTotal(x))}</small>
            </span>
            <button className="icon-button" aria-label="Kauf bearbeiten" onClick={() => setBuy({ id: x.id, draft: draftOf(x) })}><Pencil size={16} /></button>
            <button className="icon-button" aria-label="Kauf löschen" onClick={() => deletePurchase(x)}><Trash2 size={16} /></button>
          </div>
        ))}
      </section>

      {p.snapshots.length > 0 && (
        <details className="panel">
          <summary>Alle Preisstände ({p.snapshots.length})</summary>
          {[...p.snapshots].reverse().map((s) => (
            <div className="line" key={s.id}>
              <span><b>{dateDe(s.date)} · {euro(s.unitCents)}</b><small>{SOURCE_LABEL[s.source]}</small></span>
              <button className="icon-button" aria-label="Fehleintrag löschen" onClick={() => confirm('Diesen Preisstand als Fehleintrag löschen?') && run(() => removeRow('snapshots', s.id))}><X size={16} /></button>
            </div>
          ))}
        </details>
      )}
      {item.notes && <p className="panel pre">{item.notes}</p>}

      {german !== item.name && <button className="secondary full" onClick={() => run(() => write({ items: [{ ...item, name: german }] }))}>Umbenennen in „{german}“</button>}
      <button className="secondary full" onClick={() => setEdit(item)}><Pencil size={16} /> Eintrag bearbeiten</button>
      <button className="danger full" onClick={async () => {
        if (!confirm(`„${item.name}“ mit allen Käufen und Preisen löschen?`)) return;
        await removeItem(item.id); await onChanged(); onClose();
      }}><Trash2 size={16} /> Eintrag löschen</button>
    </Sheet>
  );
}
