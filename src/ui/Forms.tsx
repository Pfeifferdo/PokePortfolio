import { useState } from 'react';
import { ImagePlus } from 'lucide-react';
import type { Item, Purchase } from '../lib/types';
import { centsToInput, parseEuro, today, uid } from '../lib/format';
import { Field } from './common';
import { validCardmarketUrl } from '../lib/links';

export const LANGUAGES = ['Deutsch', 'Englisch', 'Japanisch', 'Französisch', 'Italienisch', 'Spanisch', 'Koreanisch', 'Chinesisch', 'Andere'];
export const CONDITIONS = ['Mint', 'Near Mint', 'Excellent', 'Good', 'Light Played', 'Played', 'Poor', 'Damaged', 'Graded'];
export const SEALED_CONDITIONS = ['Sealed', 'Sealed (Verpackung beschädigt)'];
export const PRODUCT_TYPES = ['Booster', 'Boosterbundle', 'Display / Booster Box', 'Elite Trainer Box', 'Tin', 'Collection Box', 'Special Collection', 'Anderes'];

export function guessProductType(text: string): string {
  const t = text.toLowerCase();
  const rules: [RegExp, string][] = [
    [/elite trainer/, 'Elite Trainer Box'], [/booster bundle/, 'Boosterbundle'], [/booster box|display/, 'Display / Booster Box'],
    [/\btin\b/, 'Tin'], [/special .*collection/, 'Special Collection'], [/collection/, 'Collection Box'], [/booster/, 'Booster'],
  ];
  return rules.find(([re]) => re.test(t))?.[1] ?? 'Anderes';
}

export const emptyItem = (kind: Item['kind']): Item => ({
  id: uid(), kind, name: '', setName: '', number: '', language: 'Deutsch', condition: kind === 'card' ? 'Near Mint' : 'Sealed',
  variant: '', productType: kind === 'sealed' ? 'Display / Booster Box' : '', image: '', notes: '', createdAt: new Date().toISOString(), autoPrice: false,
});

/** Eigene Fotos verkleinern, damit Speicher und Backups klein bleiben. */
export async function shrink(file: File): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const scale = Math.min(1, 600 / Math.max(img.width, img.height));
    const c = document.createElement('canvas');
    c.width = Math.round(img.width * scale);
    c.height = Math.round(img.height * scale);
    c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', 0.8);
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function ItemFields({ item, onChange }: { item: Item; onChange: (i: Item) => void }) {
  const [imageError, setImageError] = useState('');
  const set = (patch: Partial<Item>) => onChange({ ...item, ...patch });
  const card = item.kind === 'card';
  const options = (list: string[], current: string) => (list.includes(current) || !current ? list : [current, ...list]).map((o) => <option key={o}>{o}</option>);
  return (
    <>
      <Field label={card ? 'Kartenname *' : 'Produktname *'}><input value={item.name} onChange={(e) => set({ name: e.target.value })} /></Field>
      {!card && <Field label="Produktart"><select value={item.productType} onChange={(e) => set({ productType: e.target.value })}>{options(PRODUCT_TYPES, item.productType)}</select></Field>}
      <div className="two">
        <Field label="Set / Serie"><input value={item.setName} onChange={(e) => set({ setName: e.target.value })} /></Field>
        {card
          ? <Field label="Kartennummer"><input value={item.number} onChange={(e) => set({ number: e.target.value })} /></Field>
          : <Field label="Cardmarket-Produkt-ID"><input inputMode="numeric" value={item.cardmarketId ?? ''} placeholder="optional"
              onChange={(e) => { const n = Number(e.target.value.replace(/\D/g, '')); set({ cardmarketId: n || undefined, autoPrice: !!n }); }} /></Field>}
      </div>
      {card && <Field label="Variante / Rarität"><input value={item.variant} onChange={(e) => set({ variant: e.target.value })} /></Field>}
      <div className="two">
        <Field label="Sprache"><select value={item.language} onChange={(e) => set({ language: e.target.value })}>{options(LANGUAGES, item.language)}</select></Field>
        <Field label="Zustand"><select value={item.condition} onChange={(e) => set({ condition: e.target.value })}>{options(card ? CONDITIONS : SEALED_CONDITIONS, item.condition)}</select></Field>
      </div>
      <Field label="Cardmarket-Link (optional)" hint={item.cardmarketUrl && !validCardmarketUrl(item.cardmarketUrl) ? 'Das ist kein Cardmarket-Link und wird nicht verwendet.' : 'Adresse der Seite bei Cardmarket hier einfügen.'}>
        <input type="url" inputMode="url" autoCapitalize="off" autoCorrect="off" placeholder="https://www.cardmarket.com/…" value={item.cardmarketUrl ?? ''} onChange={(e) => set({ cardmarketUrl: e.target.value || undefined })} />
      </Field>
      <label className="file-button"><ImagePlus size={17} /> {item.image ? 'Anderes Foto wählen' : 'Eigenes Foto wählen'}
        <input type="file" accept="image/*" onChange={async (e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (!f) return;
          try { set({ image: await shrink(f) }); setImageError(''); } catch { setImageError('Dieses Bild konnte nicht gelesen werden.'); }
        }} />
      </label>
      {item.image && <div className="image-preview"><img src={item.image} alt="Vorschau" /><button type="button" className="text-button" onClick={() => set({ image: '' })}>Bild entfernen</button></div>}
      {imageError && <p className="error">{imageError}</p>}
      <Field label="Notizen"><textarea value={item.notes} onChange={(e) => set({ notes: e.target.value })} /></Field>
    </>
  );
}

export type PurchaseDraft = { date: string; quantity: string; unit: string; shipping: string; fee: string; vendor: string; note: string; pulled: boolean };

export const draftOf = (p?: Purchase): PurchaseDraft => ({
  date: p?.date ?? today(), quantity: String(p?.quantity ?? 1), unit: centsToInput(p?.unitCents ?? null),
  shipping: p?.shippingCents ? centsToInput(p.shippingCents) : '', fee: p?.feeCents ? centsToInput(p.feeCents) : '',
  vendor: p?.vendor ?? '', note: p?.note ?? '', pulled: p?.pulled ?? false,
});

/** Gibt den Kauf zurück oder eine verständliche Fehlermeldung. */
export function toPurchase(d: PurchaseDraft, itemId: string, id = uid()): Purchase | string {
  const quantity = Number(d.quantity);
  const unit = d.pulled ? 0 : parseEuro(d.unit), shipping = d.pulled ? 0 : parseEuro(d.shipping), fee = d.pulled ? 0 : parseEuro(d.fee);
  if (!d.date) return 'Bitte ein Kaufdatum wählen.';
  if (d.date > today()) return 'Das Kaufdatum liegt in der Zukunft.';
  if (!Number.isInteger(quantity) || quantity < 1) return 'Die Anzahl muss eine ganze Zahl ab 1 sein.';
  if ([unit, shipping, fee].some(Number.isNaN)) return 'Bitte Beträge wie 12,50 eingeben.';
  if (unit === null && (shipping || fee)) return 'Bitte auch den Preis pro Stück eintragen (0 bei Geschenk).';
  return { id, itemId, date: d.date, quantity, unitCents: unit, shippingCents: shipping ?? 0, feeCents: fee ?? 0, vendor: d.pulled ? '' : d.vendor.trim(), note: d.note.trim(), ...(d.pulled ? { pulled: true } : {}) };
}

export function PurchaseFields({ draft, onChange, card }: { draft: PurchaseDraft; onChange: (d: PurchaseDraft) => void; card: boolean }) {
  const bind = (k: Exclude<keyof PurchaseDraft, 'pulled'>) => ({ value: draft[k], onChange: (e: React.ChangeEvent<HTMLInputElement>) => onChange({ ...draft, [k]: e.target.value }) });
  return (
    <>
      {card && (
        <label className="check"><input type="checkbox" checked={draft.pulled} onChange={(e) => onChange({ ...draft, pulled: e.target.checked })} /> Gezogen (kein Kaufpreis)</label>
      )}
      <div className="two">
        <Field label="Anzahl"><input inputMode="numeric" {...bind('quantity')} /></Field>
        <Field label={draft.pulled ? 'Gezogen am' : 'Kaufdatum'}><input type="date" max={today()} {...bind('date')} /></Field>
      </div>
      {draft.pulled ? <p className="muted">Das Geld für das Pack trägst du als „Ausgabe“ ein oder über „Öffnen“ beim Produkt.</p> : (
        <>
          <Field label="Preis pro Stück (€)" hint="Leer lassen, wenn unbekannt. 0 = geschenkt."><input inputMode="decimal" placeholder="0,00" {...bind('unit')} /></Field>
          <div className="two">
            <Field label="Versand gesamt (€)"><input inputMode="decimal" placeholder="0,00" {...bind('shipping')} /></Field>
            <Field label="Gebühren gesamt (€)"><input inputMode="decimal" placeholder="0,00" {...bind('fee')} /></Field>
          </div>
          <Field label="Verkäufer / Händler"><input {...bind('vendor')} /></Field>
        </>
      )}
      <Field label="Notiz / Bestellnummer"><input {...bind('note')} /></Field>
    </>
  );
}
