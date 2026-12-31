/** Angebot als Kauf übernehmen und das typische Verhältnis „dein Wert / Trend“. */
import { priceFrom, type CardDetail, type Variant } from './tcgdex';
import type { Data, Item, Metric, Purchase, Snapshot } from './types';

/** Gesamtpreis anteilig nach Wert verteilen; die Teile ergeben exakt die Summe. Ohne Werte: gleichmäßig. */
export function split(total: number, weights: number[]): number[] {
  const sum = weights.reduce((a, b) => a + b, 0);
  const w = sum > 0 ? weights : weights.map(() => 1);
  const all = sum > 0 ? sum : weights.length;
  let done = 0, used = 0;
  return w.map((x) => {
    done += x;
    const upTo = Math.round((total * done) / all);
    const part = upTo - used;
    used = upTo;
    return part;
  });
}

export type BuyLine = { card: CardDetail; variant: Variant; weight: number };

/** Gleiche Karte, Ausführung, Deutsch und Near Mint: Kauf kommt zur vorhandenen Position, sonst neue Position. */
export function planBuy(data: Data, lines: BuyLine[], total: number, shipping: number, metric: Metric, date: string, newId: () => string) {
  const items: Item[] = [], purchases: Purchase[] = [], snapshots: Snapshot[] = [];
  const prices = split(total, lines.map((l) => l.weight));
  const ships = split(shipping, lines.map((l) => l.weight));
  const now = new Date().toISOString();
  lines.forEach(({ card, variant, weight }, n) => {
    const same = [...data.items, ...items].find((x) => x.kind === 'card' && x.link?.tcgdexId === card.id && x.link.lang === 'de'
      && x.link.variantType === variant.type && x.link.foil === variant.foil && x.language === 'Deutsch' && x.condition === 'Near Mint');
    const id = same?.id ?? newId();
    if (!same) {
      const market = priceFrom(variant.pricing, variant, metric);
      items.push({
        id, kind: 'card', name: card.name, setName: card.setName, number: card.localId, language: 'Deutsch', condition: 'Near Mint',
        variant: [variant.label, card.rarity].filter(Boolean).join(' · '), productType: '', image: card.image, notes: '', createdAt: now,
        autoPrice: market !== null, cardmarketId: variant.cardmarketId,
        link: { tcgdexId: card.id, lang: 'de', variantType: variant.type, foil: variant.foil },
      });
      // Weicht dein Wert vom Trend ab, bleibt er als Anpassung erhalten.
      if (market !== null) {
        const item = items[items.length - 1];
        if (weight > 0 && weight !== priceFrom(variant.pricing, variant, 'trend')) item.adjust = { on: true, refCents: weight, baseCents: priceFrom(variant.pricing, variant, 'trend') ?? market };
        snapshots.push({ id: newId(), itemId: id, date: String(variant.pricing?.updated ?? date).slice(0, 10), fetchedAt: now, unitCents: market, currency: 'EUR', source: 'tcgdex', ref: variant.cardmarketId ? `Produkt ${variant.cardmarketId}` : '' });
      }
    }
    purchases.push({ id: newId(), itemId: id, date, quantity: 1, unitCents: prices[n], shippingCents: ships[n], feeCents: 0, vendor: '', note: 'Aus Angebots-Check' });
  });
  return { items, purchases, snapshots };
}

/** Median aus deinen Anpassungen deutscher Karten, z. B. 0,9 = 10 % unter Trend. */
export function germanFactor(items: Item[]): { factor: number; count: number } | null {
  const f = items.filter((i) => i.kind === 'card' && i.language === 'Deutsch' && i.adjust?.on && i.adjust.baseCents > 0)
    .map((i) => i.adjust!.refCents / i.adjust!.baseCents).sort((a, b) => a - b);
  if (!f.length) return null;
  const mid = Math.floor(f.length / 2);
  return { factor: f.length % 2 ? f[mid] : (f[mid - 1] + f[mid]) / 2, count: f.length };
}
