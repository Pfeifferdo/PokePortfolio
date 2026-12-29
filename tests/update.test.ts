import 'fake-indexeddb/auto';
import { describe, expect, it, vi, afterEach } from 'vitest';
import { openDB } from 'idb';
import { position, totals } from '../src/lib/calc';
import { mergeBackup, openUnits, undoOpen, type Change } from '../src/lib/inventory';
import { makeBackup, parseBackup, parseDeko } from '../src/lib/backup';
import { searchCards } from '../src/lib/tcgdex';
import { cardmarketUrl } from '../src/lib/links';
import type { Data, Item } from '../src/lib/types';

const item: Item = { id: 'b', kind: 'sealed', name: 'Box', setName: '', number: '', language: 'Deutsch', condition: 'Sealed', variant: '', productType: '', image: '', notes: '', createdAt: '2026-01-01T00:00:00Z', autoPrice: true };
const base: Data = {
  items: [item], expenses: [],
  purchases: [
    { id: 'p1', itemId: 'b', date: '2026-01-01', quantity: 2, unitCents: 5000, shippingCents: 501, feeCents: 0, vendor: '', note: '' },
    { id: 'p2', itemId: 'b', date: '2026-02-01', quantity: 1, unitCents: 6000, shippingCents: 0, feeCents: 100, vendor: '', note: '' },
  ],
  snapshots: [{ id: 's', itemId: 'b', date: '2026-03-01', fetchedAt: '2026-03-01T00:00:00Z', unitCents: 16314, currency: 'EUR', source: 'tcgdex', ref: '' }],
};
function run(d: Data, c: Change): Data {
  const out = {} as any;
  for (const k of ['items', 'purchases', 'snapshots', 'expenses'] as const) {
    const m = new Map<string, any>(d[k].map((x) => [x.id, x]));
    for (const id of c.del[k] ?? []) m.delete(id);
    for (const row of c.put[k] ?? []) m.set(row.id, row);
    out[k] = [...m.values()];
  }
  return out;
}
const spent = (d: Data) => totals(d.items.map((i) => position(i, d.purchases, d.snapshots)), d.expenses).spentCents;

describe('Öffnen', () => {
  it('verliert beim Öffnen und Rückgängigmachen keinen Cent', () => {
    const total = spent(base);
    const one = run(base, openUnits(base, item, 1, '2026-04-01'));
    expect([one.expenses[0].cents, spent(one)]).toEqual([5251, total]);
    const all = run(one, openUnits(one, item, 2, '2026-04-02'));
    expect([all.items.length, all.purchases.length, all.snapshots.length, spent(all)]).toEqual([0, 0, 0, total]);
    const back = run(all, undoOpen(all, all.expenses[1]));
    const back2 = run(back, undoOpen(back, back.expenses[0]));
    expect(back2.expenses).toHaveLength(0);
    expect(back2.purchases.sort((a, b) => a.id.localeCompare(b.id))).toEqual(base.purchases);
    expect(back2.items).toEqual(base.items);
    expect(back2.snapshots).toEqual(base.snapshots);
  });
  it('behält Preisstände, wenn in alter Reihenfolge rückgängig gemacht wird', () => {
    const one = run(base, openUnits(base, item, 1, '2026-04-01'));
    const withMore = { ...one, snapshots: [...one.snapshots, { ...base.snapshots[0], id: 'later' }] };
    const all = run(withMore, openUnits(withMore, item, 2, '2026-04-02'));
    const a = run(all, undoOpen(all, all.expenses[0]));
    const b = run(a, undoOpen(a, a.expenses[0]));
    expect(b.snapshots.map((s) => s.id).sort()).toEqual(['later', 's']);
    expect(b.purchases.reduce((n, p) => n + p.quantity, 0)).toBe(3);
  });
  it('zählt beim Zusammenführen eines Backups nichts doppelt', () => {
    for (const n of [1, 3]) {
      const after = run(base, openUnits(base, item, n, '2026-04-01'));
      const oldBackupIntoNew = run(after, mergeBackup(after, base));
      expect(spent(oldBackupIntoNew)).toBe(spent(base));
      expect(oldBackupIntoNew.items.length).toBe(n === 3 ? 0 : 1);
      const newBackupIntoOld = run(base, mergeBackup(base, after));
      expect(spent(newBackupIntoOld)).toBe(spent(base));
      expect(newBackupIntoOld.items.length).toBe(n === 3 ? 0 : 1);
    }
  });
  it('lehnt falsche Anzahl ab', () => {
    for (const n of [0, 4, 1.5, NaN]) expect(() => openUnits(base, item, n, '2026-04-01')).toThrow();
  });
});

describe('Bilanz und Anpassung', () => {
  it('rechnet Wert minus alle Ausgaben', () => {
    const pos = base.items.map((i) => position(i, base.purchases, base.snapshots));
    const t = totals(pos, [{ id: 'e', date: '2026-01-01', cents: 3000, note: '', kind: 'expense' }]);
    expect(t.balanceCents).toBe(3 * 16314 - (10501 + 6100) - 3000);
    expect(totals([], [{ id: 'e', date: '2026-01-01', cents: 3000, note: '', kind: 'expense' }]).balanceCents).toBe(-3000);
    expect(totals([]).balanceCents).toBeNull();
  });
  it('passt nur die Anzeige an und folgt dem Trend', () => {
    const adj = { ...item, adjust: { on: true, refCents: 13900, baseCents: 16314 } };
    const snaps = [...base.snapshots, { ...base.snapshots[0], id: 's2', date: '2026-03-02', unitCents: 17945 }, { ...base.snapshots[0], id: 'm', date: '2026-02-01', unitCents: 999, source: 'manual' as const }];
    const p = position(adj, base.purchases, snaps);
    expect(p.snapshots.map((s) => s.unitCents)).toEqual([999, 13900, 15290]);
    expect(snaps[0].unitCents).toBe(16314);
    expect(position({ ...adj, adjust: { ...adj.adjust, on: false } }, base.purchases, snaps).latest!.unitCents).toBe(17945);
  });
});

describe('Backup 3 und Update', () => {
  it('sichert Ausgaben, Anpassung und Deko', () => {
    const d = run(base, openUnits(base, item, 1, '2026-04-01'));
    d.items[0] = { ...d.items[0], adjust: { on: true, refCents: 1, baseCents: 2 } };
    const json = JSON.stringify(makeBackup(d, { itemIds: ['b'], photos: ['data:image/jpeg;base64,x', 'https://boese'] }));
    const read = parseBackup(json);
    expect(read.expenses).toEqual(d.expenses);
    expect(read.items[0].adjust).toEqual(d.items[0].adjust);
    expect(parseDeko(json)).toEqual({ itemIds: ['b'], photos: ['data:image/jpeg;base64,x'] });
  });
  it('liest Backups der veröffentlichten Version 2', () => {
    const d = parseBackup(JSON.stringify({ format: 'pokeportfolio-backup', version: 2, items: [{ ...item, condition: 'Versiegelt' }], purchases: base.purchases, snapshots: base.snapshots }));
    expect([d.items[0].condition, d.expenses.length, d.purchases.length]).toEqual(['Sealed', 0, 2]);
  });
  it('hebt die Datenbank von Version 2 auf 3, ohne etwas zu verlieren', async () => {
    const old = await openDB('pokeportfolio-v1', 2, { upgrade(db) { for (const s of ['items', 'purchases', 'snapshots']) db.createObjectStore(s, { keyPath: 'id' }); db.createObjectStore('meta'); } });
    await old.put('items', { ...item, condition: 'Versiegelt' });
    for (const p of base.purchases) await old.put('purchases', p);
    await old.put('snapshots', base.snapshots[0]);
    await old.put('meta', 'low', 'metric');
    old.close();
    const db = await import('../src/lib/db');
    expect(await db.loadAll()).toEqual(base);
    expect(await db.getMeta('metric')).toBe('low');
  });
});

describe('Suche', () => {
  afterEach(() => vi.unstubAllGlobals());
  const sets = [{ id: 'sv03.5', name: '151' }, { id: 'c30', name: '30 Jahre' }, { id: 'k30', name: '30 Jahre: Klassische Sammlung' }];
  const cards: Record<string, any[]> = {
    'sv03.5': [{ id: 'sv03.5-6', localId: '006', name: 'Glurak-ex' }],
    c30: [{ id: 'c30-4', localId: '004', name: 'Glurak' }, { id: 'c30-154', localId: '154', name: 'Gengar-ex' }],
    k30: [{ id: 'k30-4', localId: '004', name: 'Glurak' }],
  };
  const stub = () => vi.stubGlobal('fetch', async (url: string) => {
    const u = new URL(url);
    let body: any = sets;
    const set = u.pathname.match(/\/sets\/(.+)$/);
    if (set) body = { cards: cards[decodeURIComponent(set[1])] };
    else if (u.pathname.endsWith('/cards')) body = Object.values(cards).flat().filter((c) => c.name.toLowerCase().includes(u.searchParams.get('name')!));
    return { ok: true, json: async () => body };
  });
  const ids = async (q: string) => (await searchCards(q, 'de')).map((c) => c.id).sort();
  it('findet Name + Set, Name + Nummer und nur Sets', async () => {
    stub();
    expect(await ids('Glurak 30 Jahre')).toEqual(['c30-4', 'k30-4']);
    expect(await ids('30 Jahre Glurak')).toEqual(['c30-4', 'k30-4']);
    expect(await ids('Gengar 154')).toEqual(['c30-154']);
    expect(await ids('Glurak 151')).toEqual(['sv03.5-6']);
    expect(await ids('Glurak 30 Jahre 4')).toEqual(['c30-4', 'k30-4']);
    expect(await ids('30 Jahre')).toEqual(['c30-154', 'c30-4', 'k30-4']);
    expect(await ids('Glurak ex')).toEqual(['sv03.5-6']);
  });
});

it('baut den Cardmarket-Link', () => {
  expect(cardmarketUrl({ name: 'x', cardmarketId: 733794 })).toBe('https://www.cardmarket.com/de/Pokemon/Products?idProduct=733794');
  expect(cardmarketUrl({ name: 'Glurak & Co' })).toContain('Search?searchString=Glurak%20%26%20Co');
});
