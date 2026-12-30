/** Verlaufsdaten aus verlauf/ (beim Veröffentlichen gebaut). Nur Lesen; gespeichert wird nichts. */
import type { Item } from './types';

export type Point = { date: string; value: number };
export type UsIndex = { dates: string[]; eur?: (number | null)[]; sets: [groupId: number, categoryId: number, name: string, publishedOn: string][] };
export type UsProduct = [productId: number, groupId: number, name: string, number: string];
type Card = { name: string; localId: string; setName: string };

const plain = (s: string) => s.toLowerCase().replace(/pok[eé]mon/g, '').replace(/[^a-z0-9]/g, '');
const num = (s: string) => s.split('/')[0].trim().toLowerCase().replace(/^0+/, '');

/** Zuordnung nur, wenn Set, Nummer und Name eindeutig passen – lieber keine Grafik als eine falsche. */
export function matchUs(card: Card, index: UsIndex, search: UsProduct[]): UsProduct | null {
  const wanted = plain(card.setName);
  const groups = new Set(index.sets.filter(([, cat, name]) => cat === 3 && plain(name.replace(/^[^:]{1,12}:\s*/, '')) === wanted).map(([id]) => id));
  const hits = search.filter(([, g, name, n]) => groups.has(g) && num(n) === num(card.localId) && plain(name).startsWith(plain(card.name)));
  return hits.length === 1 ? hits[0] : null;
}

export function pickPrinting(printings: Record<string, (number | null)[]>, variantType?: string): (number | null)[] | null {
  const want = { normal: 'Normal', holo: 'Holofoil', reverse: 'Reverse Holofoil' }[variantType?.toLowerCase() ?? ''];
  if (want && printings[want]) return printings[want];
  const all = Object.values(printings);
  return all.length === 1 && want !== 'Reverse Holofoil' ? all[0] : null;
}

const cache = new Map<string, Promise<any>>();
export function get(url: string): Promise<any> {
  let p = cache.get(url);
  if (!p) {
    p = fetch(url).then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))));
    p.catch(() => cache.delete(url));
    cache.set(url, p);
  }
  return p;
}

export async function euroHistory(item: Item): Promise<Point[]> {
  // Die Datei enthält nur die normalen Werte, nicht die für Reverse Holo.
  if (!item.cardmarketId || item.link?.variantType?.toLowerCase() === 'reverse') return [];
  const file = await get('./verlauf/cardmarket.json');
  const days: [string, ...(number | null)[]][] = file.cards[item.cardmarketId] ?? [];
  return days.flatMap(([date, trend]) => (trend ? [{ date, value: trend as number }] : []));
}

export async function usHistory(item: Item): Promise<{ name: string; points: Point[] } | null> {
  if (!item.link || item.link.lang === 'ja') return null;
  const card = await get(`https://api.tcgdex.net/v2/en/cards/${encodeURIComponent(item.link.tcgdexId)}`);
  const [index, search] = await Promise.all([get('./verlauf/tcg/index.json'), get('./verlauf/tcg/search.json')]);
  const hit = matchUs({ name: card.name, localId: String(card.localId), setName: card.set?.name ?? '' }, index, search);
  if (!hit) return null;
  const [productId, groupId, name, number] = hit;
  const prices = pickPrinting((await get(`./verlauf/tcg/${groupId}.json`))[productId] ?? {}, item.link.variantType);
  if (!prices) return null;
  // In Euro zum Kurs des jeweiligen Tages; ohne Kurs kein Punkt.
  const { dates, eur = [] } = index as UsIndex;
  const points = dates.flatMap((date, i) => (prices[i] && eur[i] ? [{ date, value: Math.round(prices[i]! * eur[i]!) }] : []));
  return { name: name.includes(number) ? name : `${name} · ${number}`, points };
}

export type Row = { date: string; us?: number; cm?: number; mine?: number };
type Snap = { date: string; fetchedAt: string; unitCents: number; source: string };

/** Eine Zeitachse: US-Markt bis zum ersten Cardmarket-Tag, danach Cardmarket; dazu der eigene (deutsche) Wert. */
export function buildRows(us: Point[], cm: Point[], snapshots: Snap[], adjust?: { on: boolean; refCents: number; baseCents: number }): Row[] {
  const sorted = [...snapshots].sort((a, b) => a.date.localeCompare(b.date) || a.fetchedAt.localeCompare(b.fetchedAt));
  const market = new Map(sorted.filter((s) => s.source !== 'manual').map((s) => [s.date, s.unitCents]));
  for (const p of cm) market.set(p.date, p.value);
  const start = [...market.keys()].sort()[0];
  const rows = new Map<string, Row>();
  const set = (date: string, key: 'us' | 'cm' | 'mine', value: number) => rows.set(date, { ...rows.get(date), date, [key]: value });
  for (const p of us) if (!start || p.date <= start) set(p.date, 'us', p.value);
  const factor = adjust?.on && adjust.baseCents > 0 ? adjust.refCents / adjust.baseCents : null;
  for (const [date, value] of market) {
    set(date, 'cm', value);
    if (factor) set(date, 'mine', Math.round(value * factor));
  }
  for (const s of sorted) if (s.source === 'manual') set(s.date, 'mine', s.unitCents);
  return [...rows.values()].sort((a, b) => a.date.localeCompare(b.date));
}
