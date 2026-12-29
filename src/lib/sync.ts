/** Täglich auf GitHub gesammelte Preise. Ohne Laufzeit-Importe: auch scripts/fetch-prices.ts nutzt diese Datei. */
import type { CardLink, Data, Item, Metric, Snapshot } from './types';

export const METRICS: Metric[] = ['trend', 'avg7', 'avg30', 'avg', 'low'];
/** Nur was zum Abrufen nötig ist – die Datei ist öffentlich. */
export type Watch = (CardLink & { cardmarketId?: number; sealed?: undefined }) | { sealed: true; cardmarketId: number };
export type Day = [date: string, cents: Partial<Record<Metric, number>>];
export type PriceHistory = { updated: string; cards: Record<string, Day[]> };

export const watchKey = (w: Watch) => w.sealed ? `cm|${w.cardmarketId}` : [w.lang, w.tcgdexId, w.variantType ?? '', w.foil ?? '', w.cardmarketId ?? ''].join('|');
const watchOf = (i: Item): Watch => i.kind === 'sealed' ? { sealed: true, cardmarketId: i.cardmarketId! } : { ...i.link!, cardmarketId: i.cardmarketId };
const tracked = (i: Item) => i.autoPrice && (i.kind === 'card' ? !!i.link : !!i.cardmarketId);

export function watchlist(items: Item[]): Watch[] {
  const map = new Map(items.filter(tracked).map((i) => [watchKey(watchOf(i)), watchOf(i)]));
  return [...map.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([, w]) => w);
}

export const missingInHistory = (items: Item[], h: PriceHistory) => watchlist(items).filter((w) => !h.cards[watchKey(w)]).length;

/** Fehlende Tage nachtragen. Vorhandene Einträge bleiben unangetastet; nur Preisänderungen werden gespeichert. */
export function backfill(data: Pick<Data, 'items' | 'snapshots'>, h: PriceHistory, metric: Metric, label: string): Snapshot[] {
  const added: Snapshot[] = [];
  for (const item of data.items.filter(tracked)) {
    const days = h.cards[watchKey(watchOf(item))];
    if (!days) continue;
    const known = data.snapshots.filter((s) => s.itemId === item.id).sort((a, b) => a.date.localeCompare(b.date) || a.fetchedAt.localeCompare(b.fetchedAt));
    const taken = new Set(known.map((s) => s.date));
    for (const [date, cents] of days) {
      const unitCents = cents[metric];
      if (!unitCents || taken.has(date)) continue;
      let at = known.length;
      while (at > 0 && known[at - 1].date > date) at--;
      const before = known[at - 1];
      if (before && before.source !== 'manual' && before.unitCents === unitCents) continue;
      const snap: Snapshot = {
        id: `tag-${item.id}-${date}`, itemId: item.id, date, fetchedAt: `${date}T12:00:00.000Z`, unitCents, currency: 'EUR', source: item.kind === 'sealed' ? 'cardmarket' : 'tcgdex',
        ref: `${label}${item.cardmarketId ? ` · Produkt ${item.cardmarketId}` : ''}`,
      };
      known.splice(at, 0, snap);
      taken.add(date);
      added.push(snap);
    }
  }
  return added;
}

export function parseHistory(x: any): PriceHistory | null {
  if (!x || typeof x.updated !== 'string' || !x.cards || typeof x.cards !== 'object') return null;
  const cards: PriceHistory['cards'] = {};
  for (const [key, days] of Object.entries(x.cards)) {
    if (!Array.isArray(days)) continue;
    cards[key] = days.filter((d): d is Day => Array.isArray(d) && /^\d{4}-\d{2}-\d{2}$/.test(d[0]) && !!d[1] && typeof d[1] === 'object')
      .map(([date, c]) => [date, Object.fromEntries(METRICS.filter((m) => Number.isInteger(c[m]) && c[m]! > 0).map((m) => [m, c[m]]))] as Day)
      .sort((a, b) => a[0].localeCompare(b[0]));
  }
  return { updated: x.updated, cards };
}
