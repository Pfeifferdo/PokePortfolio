/** Preisanbieter sind austauschbar: neue Quellen implementieren nur PriceProvider. */
import type { Data, Item, Metric, PriceSource, Snapshot } from './types';
import { METRIC_LABEL } from './types';
import { bySnapshotTime } from './calc';
import { getCard, matchVariant, priceFrom } from './tcgdex';
import { itemPrice, type Guide } from './cardmarket';
import { today, uid } from './format';

export type Quote = { unitCents: number; date: string; ref: string };
export interface PriceProvider {
  source: PriceSource;
  supports(item: Item): boolean;
  /** null = Quelle erreichbar, aber kein verlässlicher Preis. Wirft bei Abruffehlern. */
  getPrice(item: Item, metric: Metric): Promise<Quote | null>;
}

export const tcgdexProvider: PriceProvider = {
  source: 'tcgdex',
  supports: (i) => i.kind === 'card' && !!i.link,
  async getPrice(item, metric) {
    const link = item.link!;
    const card = await getCard(link.tcgdexId, link.lang);
    const variant = matchVariant(card, link, item.cardmarketId);
    const cents = variant && priceFrom(variant.pricing, variant, metric);
    if (!variant || !cents) return null;
    const updated = typeof variant.pricing.updated === 'string' ? variant.pricing.updated.slice(0, 10) : '';
    return {
      unitCents: cents,
      date: /^\d{4}-\d{2}-\d{2}$/.test(updated) ? updated : today(),
      ref: `${METRIC_LABEL[metric]}${variant.cardmarketId ? ` · Produkt ${variant.cardmarketId}` : ''}`,
    };
  },
};

export const cardmarketFileProvider = (guide: Guide): PriceProvider => ({
  source: 'cardmarket',
  supports: (i) => !!i.cardmarketId,
  async getPrice(item, metric) {
    const cents = itemPrice(guide, item.cardmarketId!, metric, item.kind === 'sealed', item.link?.variantType === 'reverse' && !item.link.foil);
    return cents ? { unitCents: cents, date: guide.date, ref: `${METRIC_LABEL[metric]} · Produkt ${item.cardmarketId}` } : null;
  },
});

export type Report = { updated: number; unchanged: number; missing: number; failed: number; data: Pick<Data, 'items' | 'snapshots'> };

/**
 * Holt Preise für alle passenden Positionen mit eingeschalteter Automatik.
 * Fehler lassen den letzten Preis stehen. Historie wird nur ergänzt, nie überschrieben.
 */
export async function refreshPrices(data: Data, provider: PriceProvider, metric: Metric, onProgress?: (done: number, total: number) => void): Promise<Report> {
  const targets = data.items.filter((i) => i.autoPrice && provider.supports(i));
  const report: Report = { updated: 0, unchanged: 0, missing: 0, failed: 0, data: { items: [], snapshots: [] } };
  let next = 0, done = 0;
  const worker = async () => {
    while (next < targets.length) {
      const item = targets[next++];
      const at = new Date().toISOString();
      let check: Item['lastCheck'];
      try {
        const q = await provider.getPrice(item, metric);
        const last = data.snapshots.filter((s) => s.itemId === item.id).sort(bySnapshotTime).at(-1);
        if (!q) {
          report.missing++;
          check = { at, ok: false, message: 'Kein verlässlicher Preis für diese Ausführung verfügbar.' };
        } else if (last && (q.date < last.date || (last.source !== 'manual' && last.unitCents === q.unitCents))) {
          report.unchanged++;
          check = { at, ok: true, message: q.date < last.date ? 'Quelle ist älter als der gespeicherte Preis.' : 'Preis unverändert.' };
        } else {
          const snap: Snapshot = { id: uid(), itemId: item.id, date: q.date, fetchedAt: at, unitCents: q.unitCents, currency: 'EUR', source: provider.source, ref: q.ref };
          report.data.snapshots.push(snap);
          report.updated++;
          check = { at, ok: true, message: 'Preis aktualisiert.' };
        }
      } catch (e) {
        report.failed++;
        check = { at, ok: false, message: (e as Error).message };
      }
      report.data.items.push({ ...item, lastCheck: check });
      onProgress?.(++done, targets.length);
    }
  };
  await Promise.all(Array.from({ length: Math.min(3, targets.length) }, worker)); // höflich zur API
  return report;
}

export const reportText = (r: Report) =>
  `${r.updated} aktualisiert, ${r.unchanged} unverändert, ${r.missing} ohne Preis, ${r.failed} fehlgeschlagen.`;
