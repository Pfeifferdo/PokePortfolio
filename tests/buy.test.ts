import { describe, expect, it } from 'vitest';
import { germanFactor, planBuy, split } from '../src/lib/buy';
import type { CardDetail } from '../src/lib/tcgdex';
import type { Data, Item } from '../src/lib/types';

const variant = { key: '0', label: 'Holo', type: 'holo', cardmarketId: 7, pricing: { trend: 10, updated: '2026-12-31' } };
const card = (id: string): CardDetail => ({ id, name: 'X', localId: '1', image: '', setName: 'S', rarity: 'R', variants: [variant] });
let n = 0;
const id = () => `n${n++}`;
const empty: Data = { items: [], purchases: [], snapshots: [], expenses: [] };

describe('Kauf aus Angebot', () => {
  it('verteilt den Preis centgenau', () => {
    expect(split(100, [1, 1, 1])).toEqual([33, 34, 33]);
    expect(split(21000, [15912, 7608]).reduce((a, b) => a + b)).toBe(21000);
    expect(split(10, [0, 0])).toEqual([5, 5]);
  });
  it('legt neue Positionen an und hängt Käufe an vorhandene', () => {
    const first = planBuy(empty, [{ card: card('a-1'), variant, weight: 1000 }, { card: card('a-1'), variant, weight: 1000 }], 1500, 100, 'trend', '2026-12-31', id);
    expect(first.items).toHaveLength(1);
    expect(first.purchases.map((p) => [p.itemId === first.items[0].id, p.unitCents, p.shippingCents])).toEqual([[true, 750, 50], [true, 750, 50]]);
    expect(first.items[0].adjust).toBeUndefined();
    const again = planBuy({ ...empty, items: first.items }, [{ card: card('a-1'), variant, weight: 900 }], 900, 0, 'trend', '2026-12-31', id);
    expect([again.items.length, again.snapshots.length, again.purchases.length]).toEqual([0, 0, 1]);
  });
  it('behält einen abweichenden Wert als Anpassung und rechnet daraus den Faktor', () => {
    const { items } = planBuy(empty, [{ card: card('a-2'), variant, weight: 900 }], 900, 0, 'trend', '2026-12-31', id);
    expect(items[0].adjust).toEqual({ on: true, refCents: 900, baseCents: 1000 });
    expect(germanFactor(items as Item[])).toEqual({ factor: 0.9, count: 1 });
  });
});
