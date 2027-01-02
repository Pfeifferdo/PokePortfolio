/** Wunschliste (meta-Speicher) und die Rechnung des Angebots-Checks. */
import { getMeta, setMeta } from './db';
import { getCard, priceFrom, type CardDetail, type Variant } from './tcgdex';

/** merkliste: TCGplayer-Produktnummern aus der Analyse; cards: deutsche Karten; targets: Wunschpreis in Cent je Schlüssel. */
export type WishCard = { id: string; name: string; setName: string; localId: string; image: string };
export type Wishes = { merkliste: number[]; cards: WishCard[]; targets: Record<string, number> };
export const EMPTY: Wishes = { merkliste: [], cards: [], targets: {} };

export async function loadWishes(): Promise<Wishes> {
  const [merkliste, cards, targets] = await Promise.all([getMeta<number[]>('merkliste'), getMeta<WishCard[]>('wunschkarten'), getMeta<Record<string, number>>('wunschpreise')]);
  return { merkliste: merkliste ?? [], cards: cards ?? [], targets: targets ?? {} };
}
export async function saveWishes(w: Wishes) {
  await Promise.all([setMeta('merkliste', w.merkliste), setMeta('wunschkarten', w.cards), setMeta('wunschpreise', w.targets)]);
}

/** Wunschliste aus einer Sicherung; alte Sicherungen haben keine (dann null). Kaputte Einträge fallen weg. */
export function parseWishes(text: string): Wishes | null {
  const w = JSON.parse(text)?.wishes;
  if (!w) return null;
  return {
    merkliste: Array.isArray(w.merkliste) ? w.merkliste.filter(Number.isInteger) : [],
    cards: Array.isArray(w.cards) ? w.cards.filter((c: any) => typeof c?.id === 'string' && typeof c?.name === 'string')
      .map((c: any) => ({ id: c.id, name: c.name, setName: String(c.setName ?? ''), localId: String(c.localId ?? ''), image: String(c.image ?? '') })) : [],
    targets: Object.fromEntries(Object.entries(w.targets ?? {}).filter(([, v]) => Number.isInteger(v) && (v as number) > 0)) as Record<string, number>,
  };
}

export function mergeWishes(old: Wishes, next: Wishes): Wishes {
  const ids = new Set(next.cards.map((c) => c.id));
  return {
    merkliste: [...new Set([...old.merkliste, ...next.merkliste])],
    cards: [...old.cards.filter((c) => !ids.has(c.id)), ...next.cards],
    targets: { ...old.targets, ...next.targets },
  };
}

const cache = new Map<string, Promise<CardDetail>>();
export function germanCard(id: string): Promise<CardDetail> {
  let p = cache.get(id);
  if (!p) {
    p = getCard(id, 'de');
    p.catch(() => cache.delete(id));
    cache.set(id, p);
  }
  return p;
}

export const values = (v: Variant) => ({ trend: priceFrom(v.pricing, v, 'trend'), avg7: priceFrom(v.pricing, v, 'avg7'), avg30: priceFrom(v.pricing, v, 'avg30') });
/** Die gewöhnliche Ausführung: erste mit Preis, die nicht Reverse Holo ist. */
export function mainVariant(card: CardDetail): Variant {
  const priced = card.variants.filter((v) => values(v).trend !== null);
  return priced.find((v) => v.type !== 'reverse') ?? priced[0] ?? card.variants[0];
}

export const BID = 0.8;
export const LIMIT = 0.87;
export const FEE = 0.05;
/** Gebote auf 50 Cent abgerundet, nie über der Forderung. */
const half = (cents: number) => Math.floor(cents / 50) * 50;
/** Weit unter Marktwert ist ein Warnzeichen. Bei Kleinstbeträgen ist das normal, deshalb erst ab 10 € Wert. */
export function suspicion(valueCents: number, askedCents: number): '' | 'hoch' | 'mittel' {
  if (!askedCents || valueCents < 1000) return '';
  const r = askedCents / valueCents;
  return r < 0.5 ? 'hoch' : r < 0.7 ? 'mittel' : '';
}

export function judge(valueCents: number, askedCents: number) {
  const bid = Math.min(askedCents || Infinity, half(valueCents * BID));
  const limit = half(valueCents * LIMIT);
  const ratio = askedCents && valueCents ? askedCents / valueCents : null;
  const suspect = suspicion(valueCents, askedCents);
  const verdict = ratio === null ? '' : suspect === 'hoch' ? 'Verdächtig günstig – erst Echtheit prüfen' : suspect === 'mittel' ? 'Auffällig günstig – Fotos und Verkäufer prüfen' : ratio <= BID ? 'Sehr gut – zusagen' : ratio <= LIMIT ? 'Gut – annehmen ist in Ordnung' : ratio <= 1 ? 'Verhandeln' : 'Zu teuer';
  /** Was beim Weiterverkauf zum Trend nach Gebühr gegenüber dem Gebot bliebe (ohne Versand). */
  const profit = Math.round(valueCents * (1 - FEE)) - (askedCents || bid);
  return { bid, limit, verdict, profit, suspect };
}
