import { purchaseTotal, type Position } from './calc';
import { SOURCE_LABEL, type Expense } from './types';
import { dateDe } from './format';

/** Semikolon + Dezimalkomma + BOM: öffnet sich in deutschem Excel/Numbers korrekt. */
function cell(v: string | number): string {
  let s = String(v);
  if (/^[=+\-@\t\r]/.test(s) && !/^-?\d+(,\d+)?$/.test(s)) s = `'${s}`; // Formel-Injection verhindern
  return /[";\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
const table = (rows: (string | number)[][]) => '\uFEFF' + rows.map((r) => r.map(cell).join(';')).join('\r\n');
const num = (c: number | null) => (c === null ? '' : (c / 100).toFixed(2).replace('.', ','));
const kind = (p: Position) => (p.item.kind === 'card' ? 'Karte' : 'Sealed');

export function collectionCsv(list: Position[]) {
  return table([
    ['Name', 'Art', 'Produktart', 'Set', 'Nummer', 'Variante', 'Sprache', 'Zustand', 'Menge', 'Investiert EUR', 'Menge ohne Kaufpreis',
      'Wert pro Stück EUR', 'Gesamtwert EUR', 'Gewinn/Verlust EUR', 'Preisdatum', 'Preisquelle'],
    ...list.map((p) => [p.item.name, kind(p), p.item.productType, p.item.setName, p.item.number, p.item.variant, p.item.language,
      p.item.condition, p.quantity, num(p.investedCents), p.unknownCostQty, num(p.latest?.unitCents ?? null), num(p.valueCents),
      num(p.profitCents), p.latest ? dateDe(p.latest.date) : '', p.latest ? SOURCE_LABEL[p.latest.source] : '']),
  ]);
}

export function purchasesCsv(list: Position[]) {
  return table([
    ['Kaufdatum', 'Name', 'Art', 'Set', 'Nummer', 'Menge', 'Preis pro Stück EUR', 'Versand EUR', 'Gebühren EUR', 'Gesamt EUR', 'Händler', 'Notiz', 'Gezogen'],
    ...list.flatMap((p) => p.purchases.map((x) => [dateDe(x.date), p.item.name, kind(p), p.item.setName, p.item.number, x.quantity,
      num(x.unitCents), num(x.shippingCents), num(x.feeCents), num(purchaseTotal(x)), x.vendor, x.note, x.pulled ? 'ja' : ''])),
  ]);
}

export function expensesCsv(list: Expense[]) {
  return table([
    ['Datum', 'Art', 'Beschreibung', 'Menge', 'Betrag EUR'],
    ...[...list].sort((a, b) => a.date.localeCompare(b.date)).map((e) => [dateDe(e.date), e.kind === 'opened' ? 'Geöffnet' : 'Ausgabe', e.note, e.quantity ?? '', num(e.cents)]),
  ]);
}
