import 'fake-indexeddb/auto';
import { describe, expect, it, vi, afterEach } from 'vitest';
import { openDB } from 'idb';
import { history, position, totals } from '../src/lib/calc';
import { migrateV1, makeBackup, parseBackup } from '../src/lib/backup';
import { parseEuro } from '../src/lib/format';
import { collectionCsv } from '../src/lib/csv';
import { guidePrice, parseFile, searchProducts } from '../src/lib/cardmarket';
import { matchVariant, priceFrom, toVariants } from '../src/lib/tcgdex';
import { refreshPrices, type PriceProvider } from '../src/lib/prices';
import type { Item, Purchase, Snapshot } from '../src/lib/types';

const item = (id: string, more: Partial<Item> = {}): Item => ({ id, kind: 'card', name: id, setName: '', number: '', language: 'Deutsch', condition: 'Near Mint', variant: '', productType: '', image: '', notes: '', createdAt: '2026-01-01T00:00:00Z', autoPrice: false, ...more });
const buy = (id: string, itemId: string, date: string, quantity: number, unitCents: number | null, shippingCents = 0, feeCents = 0): Purchase => ({ id, itemId, date, quantity, unitCents, shippingCents, feeCents, vendor: '', note: '' });
const price = (id: string, itemId: string, date: string, unitCents: number, more: Partial<Snapshot> = {}): Snapshot => ({ id, itemId, date, fetchedAt: `${date}T12:00:00Z`, unitCents, currency: 'EUR', source: 'manual', ref: '', ...more });

describe('Berechnungen', () => {
  const a = position(item('a'), [buy('1', 'a', '2026-01-01', 2, 1000, 500, 100), buy('2', 'a', '2026-03-01', 1, 2000)], [price('s', 'a', '2026-02-01', 1500), price('t', 'a', '2026-04-01', 3000)]);
  const b = position(item('b'), [buy('3', 'b', '2026-01-01', 1, 5000)], []);
  const c = position(item('c'), [buy('4', 'c', '2026-01-01', 1, null)], [price('u', 'c', '2026-02-01', 9999)]);
  it('rechnet Einstand, Wert und Gewinn mit Nebenkosten', () => {
    expect([a.quantity, a.investedCents, a.valueCents, a.profitCents, a.avgUnitCents]).toEqual([3, 4600, 9000, 4400, 1533]);
  });
  it('wertet fehlende Preise nie als 0', () => {
    expect(b.valueCents).toBeNull();
    expect(c.profitCents).toBeNull();
    const t = totals([a, b, c]);
    expect([t.investedCents, t.valueCents, t.profitCents, t.withoutValue, t.withoutCost]).toEqual([9600, 18999, 4400, 1, 1]);
    expect(totals([b]).valueCents).toBeNull();
    expect(totals([]).profitCents).toBeNull();
  });
  it('Verlauf nutzt den damaligen Bestand und führt Preise fort', () => {
    expect(history([a, b])).toEqual([
      { date: '2026-02-01', value: 3000, cost: 2600 },
      { date: '2026-03-01', value: 4500, cost: 4600 },
      { date: '2026-04-01', value: 9000, cost: 4600 },
    ]);
  });
});

describe('Eingaben', () => {
  it('versteht deutsche Beträge', () => {
    expect(['12,50', '1.234,56', '12.5', '1.200', '', '0'].map(parseEuro)).toEqual([1250, 123456, 1250, 120000, null, 0]);
    for (const bad of ['abc', '-3', '1,234', '1e5']) expect(parseEuro(bad)).toBeNaN();
  });
  it('CSV entschärft Formeln', () => {
    const csv = collectionCsv([position(item('=HYPERLINK("x")'), [buy('1', '=HYPERLINK("x")', '2026-01-01', 1, 100)], [])]);
    expect(csv).toContain(`"'=HYPERLINK(""x"")"`);
    expect(csv).toContain('1,00');
  });
});

const v1 = {
  format: 'pokeportfolio-backup', version: 1,
  items: [{ id: 'x', name: 'Glurak', kind: 'Karte', quantity: 3, language: 'Deutsch', createdAt: '2026-05-05T10:00:00Z' }],
  purchases: [{ id: 'p', itemId: 'x', date: '2026-05-01', quantity: 1, unitCost: 19.99, vendor: '' }],
  snapshots: [{ id: 's', itemId: 'x', date: '2026-05-02', unitValue: 25.5, source: 'Manuell' }],
};

describe('Backup', () => {
  it('übernimmt Version-1-Backups vollständig', () => {
    const d = parseBackup(JSON.stringify(v1));
    expect(d.purchases.reduce((n, p) => n + p.quantity, 0)).toBe(3);
    expect([d.purchases[0].unitCents, d.purchases[1].unitCents, d.snapshots[0].unitCents]).toEqual([1999, null, 2550]);
  });
  it('Export lässt sich wieder einlesen', () => {
    const d = migrateV1(v1);
    expect(parseBackup(JSON.stringify(makeBackup(d)))).toEqual(d);
  });
  it('lehnt kaputte Dateien verständlich ab', () => {
    expect(() => parseBackup('x')).toThrow(/JSON/);
    expect(() => parseBackup('{}')).toThrow(/keine PokéPortfolio/);
    expect(() => parseBackup(JSON.stringify({ ...v1, version: 9 }))).toThrow(/neueren/);
    const d = migrateV1(v1);
    d.purchases[0].quantity = -1;
    expect(() => parseBackup(JSON.stringify(makeBackup(d)))).toThrow(/Kauf 1/);
  });
});

describe('Datenbank-Migration', () => {
  it('hebt die Daten des Prototyps auf Version 2', async () => {
    const old = await openDB('pokeportfolio-v1', 1, { upgrade(db) { for (const s of ['items', 'purchases', 'snapshots']) db.createObjectStore(s, { keyPath: 'id' }); } });
    for (const s of ['items', 'purchases', 'snapshots'] as const) for (const row of v1[s]) await old.put(s, row);
    old.close();
    const { loadAll, removeItem } = await import('../src/lib/db');
    const d = await loadAll();
    expect(d.items[0].kind).toBe('card');
    expect(d.purchases).toHaveLength(2);
    expect(d.snapshots[0].unitCents).toBe(2550);
    await removeItem('x');
    expect(await loadAll()).toEqual({ items: [], purchases: [], snapshots: [], expenses: [] });
  });
});

describe('Preise', () => {
  const pricing = { updated: '2026-12-28T00:00:00Z', idProduct: 1, trend: 10, 'trend-holo': 3 };
  it('trennt Normal und Reverse Holo, ohne auszuweichen', () => {
    expect(priceFrom(pricing, { type: 'normal' }, 'trend')).toBe(1000);
    expect(priceFrom(pricing, { type: 'reverse' }, 'trend')).toBe(300);
    expect(priceFrom({ trend: 5, 'trend-holo': 0 }, { type: 'reverse' }, 'trend')).toBeNull();
  });
  it('übernimmt den Kartenpreis nur bei eindeutiger Ausführung', () => {
    expect(toVariants({ variants_detailed: [{ type: 'normal' }, { type: 'reverse' }], pricing: { cardmarket: pricing } }).map((v) => v.pricing)).toEqual([null, null]);
    expect(toVariants({ variants_detailed: [{ type: 'holo' }], pricing: { cardmarket: pricing } })[0].cardmarketId).toBe(1);
  });
  it('ordnet mehrdeutige Ausführungen nicht zu', () => {
    const card = { id: 'c', name: '', localId: '', image: '', setName: '', rarity: '', variants: toVariants({ variants_detailed: [{ type: 'normal' }, { type: 'normal', stamp: ['1st-edition'] }] }) };
    expect(matchVariant(card, { tcgdexId: 'c', lang: 'de', variantType: 'normal' })).toBeNull();
  });
  it('liest Cardmarket-Dateien und sucht mit deutschen Begriffen', () => {
    const g = parseFile(JSON.stringify({ version: 1, createdAt: '2026-12-28T02:00:00+0100', priceGuides: [{ idProduct: 7, trend: 199.9, low: 0 }] }));
    if (!('guide' in g)) throw new Error();
    expect(guidePrice(g.guide, 7, 'trend')).toBe(19990);
    expect(guidePrice(g.guide, 7, 'low')).toBeNull();
    const p = parseFile(JSON.stringify({ products: [{ idProduct: 7, name: '151 Elite Trainer Box' }] }));
    if (!('products' in p)) throw new Error();
    expect(searchProducts(p.products, '151 Top Trainer Box')).toHaveLength(1);
    expect(() => parseFile('{}')).toThrow(/Unbekanntes/);
  });

  afterEach(() => vi.restoreAllMocks());
  const data = { items: [item('a', { autoPrice: true }), item('b', { autoPrice: false })], purchases: [], expenses: [], snapshots: [price('s', 'a', '2026-12-01', 500, { source: 'tcgdex' })] };
  const provider = (get: PriceProvider['getPrice']): PriceProvider => ({ source: 'tcgdex', supports: () => true, getPrice: get });
  it('ergänzt Historie nur bei Änderung und nur mit Automatik', async () => {
    const up = await refreshPrices(data, provider(async () => ({ unitCents: 600, date: '2026-12-28', ref: '' })), 'trend');
    expect([up.updated, up.data.snapshots.length, up.data.items.length]).toEqual([1, 1, 1]);
    const same = await refreshPrices(data, provider(async () => ({ unitCents: 500, date: '2026-12-28', ref: '' })), 'trend');
    expect([same.unchanged, same.data.snapshots.length]).toEqual([1, 0]);
  });
  it('behält den letzten Preis bei Fehlern und meldet sie', async () => {
    const r = await refreshPrices(data, provider(async () => { throw new Error('offline'); }), 'trend');
    expect([r.failed, r.data.snapshots.length, r.data.items[0].lastCheck?.ok]).toEqual([1, 0, false]);
  });
});

import { guessProductType } from '../src/ui/Forms';
describe('Produktart', () => {
  it('wird aus dem Cardmarket-Namen abgeleitet', () => {
    expect(['151 Elite Trainer Box', 'Surging Sparks Booster Box', '151 Booster Bundle', 'Sleeved Booster'].map(guessProductType))
      .toEqual(['Elite Trainer Box', 'Display / Booster Box', 'Boosterbundle', 'Booster']);
  });
});
