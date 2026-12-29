import type { Data, Expense, Item, Purchase, Snapshot } from './types';

/** Preisanpassung nur für die Anzeige. Gespeichert bleibt immer der Originalpreis. */
export function adjusted(item: Item, s: Snapshot): number {
  const a = item.adjust;
  return a?.on && a.baseCents > 0 && s.source !== 'manual' ? Math.round((s.unitCents * a.refCents) / a.baseCents) : s.unitCents;
}

export type Position = {
  item: Item;
  purchases: Purchase[];
  snapshots: Snapshot[]; // älteste zuerst
  quantity: number;
  investedCents: number; // nur Käufe mit bekanntem Preis
  unknownCostQty: number;
  avgUnitCents: number | null; // Einstand je Stück inkl. Versand und Gebühren
  latest: Snapshot | null;
  valueCents: number | null;
  profitCents: number | null; // nur wenn Wert UND alle Kaufpreise bekannt
  profitPct: number | null;
  lastPurchase: string;
};

export const purchaseTotal = (p: Purchase): number | null =>
  p.unitCents === null ? null : p.quantity * p.unitCents + p.shippingCents + p.feeCents;

export const bySnapshotTime = (a: Snapshot, b: Snapshot) =>
  a.date.localeCompare(b.date) || a.fetchedAt.localeCompare(b.fetchedAt);

export function position(item: Item, purchases: Purchase[], snapshots: Snapshot[]): Position {
  const ps = purchases.filter((p) => p.itemId === item.id).sort((a, b) => a.date.localeCompare(b.date));
  const ss = snapshots.filter((s) => s.itemId === item.id).sort(bySnapshotTime).map((s) => ({ ...s, unitCents: adjusted(item, s) }));
  const quantity = ps.reduce((n, p) => n + p.quantity, 0);
  const investedCents = ps.reduce((n, p) => n + (purchaseTotal(p) ?? 0), 0);
  const unknownCostQty = ps.reduce((n, p) => n + (p.unitCents === null ? p.quantity : 0), 0);
  const knownQty = quantity - unknownCostQty;
  const latest = ss.at(-1) ?? null;
  const valueCents = latest ? latest.unitCents * quantity : null;
  const profitCents = valueCents !== null && unknownCostQty === 0 && quantity > 0 ? valueCents - investedCents : null;
  return {
    item, purchases: ps, snapshots: ss, quantity, investedCents, unknownCostQty,
    avgUnitCents: knownQty ? Math.round(investedCents / knownQty) : null,
    latest, valueCents, profitCents,
    profitPct: profitCents !== null && investedCents > 0 ? (profitCents / investedCents) * 100 : null,
    lastPurchase: ps.at(-1)?.date ?? '',
  };
}

export const positions = (d: Data) => d.items.map((i) => position(i, d.purchases, d.snapshots));

export function totals(list: Position[], expenses: Expense[] = []) {
  const sum = (f: (p: Position) => number) => list.reduce((n, p) => n + f(p), 0);
  const comparable = list.filter((p) => p.profitCents !== null);
  const basis = comparable.reduce((n, p) => n + p.investedCents, 0);
  const valued = list.filter((p) => p.valueCents !== null);
  const profitCents = comparable.length ? comparable.reduce((n, p) => n + p.profitCents!, 0) : null;
  const investedCents = sum((p) => p.investedCents);
  const expenseCents = expenses.reduce((n, e) => n + e.cents, 0);
  const valueCents = valued.length ? valued.reduce((n, p) => n + p.valueCents!, 0) : null;
  // Gesamtbilanz: alles, was du besitzt, minus alles, was du je ausgegeben hast.
  const balanceCents = valueCents === null && (list.length > 0 || !expenses.length) ? null : (valueCents ?? 0) - investedCents - expenseCents;
  return {
    expenseCents,
    spentCents: investedCents + expenseCents,
    balanceCents,
    positions: list.length,
    units: sum((p) => p.quantity),
    investedCents,
    valueCents,
    profitCents,
    profitPct: profitCents !== null && basis > 0 ? (profitCents / basis) * 100 : null,
    withoutValue: list.length - valued.length,
    withoutCost: list.filter((p) => p.unknownCostQty > 0).length,
  };
}

export type HistoryPoint = { date: string; value: number; cost: number | null };

/**
 * Wertverlauf: Je Stichtag zählt der damalige Bestand mal dem zuletzt bis dahin bekannten Preis.
 * "cost" ist der Einstand genau derselben Positionen (nur bei vollständig bekannten Kaufpreisen),
 * damit beide Linien vergleichbar sind.
 */
export function history(list: Position[]): HistoryPoint[] {
  const dates = [...new Set(list.flatMap((p) => [...p.snapshots.map((s) => s.date), ...p.purchases.map((x) => x.date)]))].sort();
  const out: HistoryPoint[] = [];
  for (const date of dates) {
    let value = 0, cost = 0, any = false, costComplete = true;
    for (const p of list) {
      const held = p.purchases.filter((x) => x.date <= date);
      const qty = held.reduce((n, x) => n + x.quantity, 0);
      const price = p.snapshots.filter((s) => s.date <= date).at(-1);
      if (!qty || !price) continue;
      any = true;
      value += qty * price.unitCents;
      for (const x of held) {
        const t = purchaseTotal(x);
        if (t === null) costComplete = false; else cost += t;
      }
    }
    if (any) out.push({ date, value, cost: costComplete ? cost : null });
  }
  return out;
}

/** Gezogene Karten (heutiger Wert) gegen Packs, Geöffnetes und sonstige Ausgaben. */
export function packBalance(list: Position[], expenses: Expense[]) {
  let pulledValueCents = 0, pulled = 0, unvalued = 0, cardValueCents = 0, sealedValueCents = 0;
  for (const p of list) {
    if (p.item.kind === 'card') cardValueCents += p.valueCents ?? 0;
    else sealedValueCents += p.valueCents ?? 0;
    const n = p.purchases.reduce((s, x) => s + (x.pulled ? x.quantity : 0), 0);
    pulled += n;
    if (p.latest) pulledValueCents += n * p.latest.unitCents;
    else unvalued += n;
  }
  const spentCents = expenses.reduce((s, e) => s + e.cents, 0);
  return { pulled, unvalued, pulledValueCents, spentCents, balanceCents: pulledValueCents - spentCents, cardValueCents, sealedValueCents };
}
