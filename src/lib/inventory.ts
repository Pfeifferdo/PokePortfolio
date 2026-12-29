import type { Data, Expense, Item, Purchase } from './types';
import { uid } from './format';

export type Change = { put: Partial<Data>; del: { items?: string[]; purchases?: string[]; snapshots?: string[]; expenses?: string[] } };

/** Öffnet `count` Stück: älteste Käufe zuerst. Der bezahlte Betrag wandert in die Ausgaben. */
export function openUnits(data: Data, item: Item, count: number, date: string): Change {
  const purchases = data.purchases.filter((p) => p.itemId === item.id).sort((a, b) => a.date.localeCompare(b.date));
  const total = purchases.reduce((n, p) => n + p.quantity, 0);
  if (!Number.isInteger(count) || count < 1 || count > total) throw new Error(`Bitte eine Anzahl von 1 bis ${total} wählen.`);
  const snapshots = data.snapshots.filter((s) => s.itemId === item.id);
  const taken: Purchase[] = [], keep: Purchase[] = [], gone: string[] = [];
  let left = count, cents = 0;
  for (const p of purchases) {
    if (!left) break;
    const q = Math.min(left, p.quantity);
    left -= q;
    const shippingCents = Math.round((p.shippingCents * q) / p.quantity);
    const feeCents = Math.round((p.feeCents * q) / p.quantity);
    taken.push({ ...p, quantity: q, shippingCents, feeCents });
    if (p.unitCents !== null) cents += q * p.unitCents + shippingCents + feeCents;
    if (q === p.quantity) gone.push(p.id);
    else keep.push({ ...p, quantity: p.quantity - q, shippingCents: p.shippingCents - shippingCents, feeCents: p.feeCents - feeCents });
  }
  const all = count === total;
  const expense: Expense = { id: uid(), date, cents, note: item.name, kind: 'opened', quantity: count, removed: { item, purchases: taken, snapshots, all } };
  return {
    put: { expenses: [expense], purchases: keep },
    del: { purchases: gone, items: all ? [item.id] : [], snapshots: all ? snapshots.map((s) => s.id) : [] },
  };
}

export function undoOpen(data: Data, expense: Expense): Change {
  const r = expense.removed;
  if (!r) return { put: {}, del: { expenses: [expense.id] } };
  const exists = data.items.some((i) => i.id === r.item.id);
  const purchases = r.purchases.map((p) => {
    const now = data.purchases.find((x) => x.id === p.id);
    return now ? { ...now, quantity: now.quantity + p.quantity, shippingCents: now.shippingCents + p.shippingCents, feeCents: now.feeCents + p.feeCents } : p;
  });
  return {
    put: {
      items: exists ? [] : [r.item],
      purchases,
      // Preisstände, die mit diesem Öffnen entfernt wurden, immer zurückholen.
      snapshots: r.all || !exists ? r.snapshots.filter((s) => !data.snapshots.some((x) => x.id === s.id)) : [],
    },
    del: { expenses: [expense.id] },
  };
}

/**
 * "Backup hinzufügen": Was seit dem Backup geöffnet wurde, darf nicht zurückkehren,
 * und was laut Backup geöffnet ist, darf nicht zusätzlich im Bestand bleiben.
 */
export function mergeBackup(local: Data, incoming: Data): Change {
  const known = new Set(incoming.expenses.map((e) => e.id));
  const mine = new Set(local.expenses.map((e) => e.id));
  const purchases = new Map(incoming.purchases.map((p) => [p.id, { ...p }]));
  const touched = new Set<string>();
  for (const e of local.expenses) {
    if (known.has(e.id) || !e.removed) continue;
    for (const taken of e.removed.purchases) {
      const p = purchases.get(taken.id);
      if (!p) continue;
      touched.add(p.itemId);
      p.quantity -= taken.quantity;
      p.shippingCents = Math.max(0, p.shippingCents - taken.shippingCents);
      p.feeCents = Math.max(0, p.feeCents - taken.feeCents);
      if (p.quantity <= 0) purchases.delete(p.id);
    }
  }
  const dropPurchases: string[] = [];
  for (const e of incoming.expenses) {
    if (mine.has(e.id) || !e.removed) continue;
    for (const taken of e.removed.purchases) {
      if (!purchases.has(taken.id) && local.purchases.some((p) => p.id === taken.id)) { dropPurchases.push(taken.id); touched.add(taken.itemId); }
    }
  }
  const left = [...local.purchases.filter((p) => !dropPurchases.includes(p.id)), ...purchases.values()];
  const empty = new Set([...touched].filter((id) => !left.some((p) => p.itemId === id)));
  return {
    put: {
      items: incoming.items.filter((i) => !empty.has(i.id)),
      purchases: [...purchases.values()],
      snapshots: incoming.snapshots.filter((s) => !empty.has(s.itemId)),
      expenses: incoming.expenses,
    },
    del: {
      purchases: dropPurchases,
      items: [...empty],
      snapshots: local.snapshots.filter((s) => empty.has(s.itemId)).map((s) => s.id),
    },
  };
}
