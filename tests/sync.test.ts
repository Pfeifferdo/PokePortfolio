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
  const list = watchlist([card('a'), card('b', { notes: 'geheim' }), card('c', { autoPrice: false }), card('d', { kind: 'sealed' })]);
  expect(list).toEqual([{ tcgdexId: 'sv-1', lang: 'de', variantType: 'holo', cardmarketId: 5 }]);
});

test('fehlende Tage werden nachgetragen, Vorhandenes bleibt', () => {
  const data = { items: [card('a')], snapshots: [snap('2027-01-01', 100), snap('2027-01-04', 999, 'manual')] };
  const added = backfill(data, history, 'trend', 'Preistrend');
  expect(added.map((s) => [s.date, s.unitCents])).toEqual([['2027-01-03', 120]]);
  expect(backfill({ ...data, snapshots: [...data.snapshots, ...added] }, history, 'trend', 'x')).toEqual([]);
});

test('kaputte Datei und fehlende Karten', () => {
  expect(parseHistory('<html>')).toBeNull();
  expect(history.cards[key][2][1]).toEqual({ trend: 120 });
  expect(missingInHistory([card('a', { cardmarketId: 9 })], history)).toBe(1);
});
