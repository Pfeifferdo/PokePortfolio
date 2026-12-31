import { expect, test } from 'vitest';
import { backfill, missingInHistory, parseHistory, watchKey, watchlist } from '../src/lib/sync';
import type { Item, Snapshot } from '../src/lib/types';

const card = (id: string, extra: Partial<Item> = {}) => ({
  id, kind: 'card', name: 'x', autoPrice: true, cardmarketId: 5, link: { tcgdexId: 'sv-1', lang: 'de', variantType: 'holo' }, ...extra,
}) as Item;
const key = watchKey({ tcgdexId: 'sv-1', lang: 'de', variantType: 'holo', cardmarketId: 5 });
const snap = (date: string, unitCents: number, source: Snapshot['source'] = 'tcgdex') =>
  ({ id: date + source, itemId: 'a', date, fetchedAt: `${date}T08:00:00Z`, unitCents, currency: 'EUR', source, ref: '' }) as Snapshot;
const history = parseHistory({ updated: '2027-01-05', cards: { [key]: [['2027-01-01', { trend: 100 }], ['2027-01-02', { trend: 100 }], ['2027-01-03', { trend: 120, low: -1 }], ['2027-01-04', { trend: 130 }]] } })!;

test('Kartenliste: nur automatische Karten, ohne Doppelte und ohne private Angaben', () => {
  const list = watchlist([card('a'), card('b', { notes: 'geheim' }), card('c', { autoPrice: false }), card('d', { kind: 'sealed', cardmarketId: undefined })]);
  expect(list).toEqual([{ tcgdexId: 'sv-1', lang: 'de', variantType: 'holo', cardmarketId: 5 }]);
});

test('fehlende Tage werden nachgetragen, Vorhandenes bleibt', () => {
  const data = { items: [card('a')], snapshots: [snap('2027-01-01', 100), snap('2027-01-04', 999, 'manual')] };
  const added = backfill(data, history, 'trend', 'Preistrend');
  // Der Handwert vom 04.01. wird bei eingeschalteter Automatik vom Marktpreis abgelöst.
  expect(added.map((s) => [s.date, s.unitCents])).toEqual([['2027-01-03', 120], ['2027-01-04', 130]]);
  expect(added[1].fetchedAt > '2027-01-04T12:00').toBe(true);
  expect(backfill({ ...data, snapshots: [...data.snapshots, ...added] }, history, 'trend', 'x')).toEqual([]);
});

test('kaputte Datei und fehlende Karten', () => {
  expect(parseHistory('<html>')).toBeNull();
  expect(history.cards[key][2][1]).toEqual({ trend: 120 });
  expect(missingInHistory([card('a', { cardmarketId: 9 })], history)).toBe(1);
});

test('Sealed mit Cardmarket-Nummer kommt in die Liste und wird nachgetragen', () => {
  const box = { id: 'b', kind: 'sealed', autoPrice: true, cardmarketId: 9 } as Item;
  expect(watchlist([box])).toEqual([{ sealed: true, cardmarketId: 9 }]);
  const h = parseHistory({ updated: 'x', cards: { 'cm|9': [['2027-01-01', { trend: 5000 }]] } })!;
  expect(backfill({ items: [box], snapshots: [] }, h, 'trend', 'x')).toMatchObject([{ unitCents: 5000, source: 'cardmarket' }]);
});

test('Handwert am selben Tag ohne neuen Listeneintrag; Sealed ohne 7-Tage-Schnitt nimmt den Trend', () => {
  const box = { id: 'a', kind: 'sealed', autoPrice: true, cardmarketId: 9 } as Item;
  const h = parseHistory({ updated: '2027-01-06T05:00:00Z', cards: { 'cm|9': [['2027-01-01', { trend: 5000 }]] } })!;
  const manual = { ...snap('2027-01-06', 1, 'manual'), fetchedAt: '2027-01-06T18:00:00.000Z' };
  const added = backfill({ items: [box], snapshots: [snap('2027-01-01', 5000, 'cardmarket'), manual] }, h, 'avg7', 'x');
  expect(added).toMatchObject([{ date: '2027-01-06', unitCents: 5000, fetchedAt: '2027-01-06T18:00:00.001Z' }]);
});
