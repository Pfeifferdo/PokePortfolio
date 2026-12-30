import { describe, expect, it } from 'vitest';
import { buildRows, matchUs, pickPrinting, type UsIndex, type UsProduct } from '../src/lib/history';

const index: UsIndex = { dates: [], sets: [[1, 3, 'ME: 30th Celebration', ''], [2, 85, '30th Celebration', '']] };
const search: UsProduct[] = [[10, 1, 'Mew ex - 158/128', '158/128'], [11, 1, 'Mew ex - 066/128', '066/128'], [12, 2, 'Mew ex', '158/128']];

describe('US-Zuordnung', () => {
  it('passt über Set, Nummer und Name', () => {
    expect(matchUs({ name: 'Mew ex', localId: '66', setName: '30th Celebration' }, index, search)?.[0]).toBe(11);
  });
  it('liefert nichts bei anderem Namen oder Set', () => {
    expect(matchUs({ name: 'Lapras', localId: '158', setName: '30th Celebration' }, index, search)).toBeNull();
    expect(matchUs({ name: 'Mew ex', localId: '158', setName: 'Base Set' }, index, search)).toBeNull();
  });
  it('verwechselt Reverse Holo nicht mit Holo', () => {
    expect(pickPrinting({ Holofoil: [1] }, 'reverse')).toBeNull();
    expect(pickPrinting({ Holofoil: [1] }, 'Holo')).toEqual([1]);
  });
});

describe('Eine Zeitachse', () => {
  it('US bis zum ersten Cardmarket-Tag, eigener Wert folgt dem Verhältnis, Handwert gewinnt', () => {
    const rows = buildRows(
      [{ date: '2026-12-01', value: 50 }, { date: '2026-12-31', value: 60 }],
      [{ date: '2026-12-29', value: 100 }, { date: '2026-12-30', value: 200 }],
      [{ date: '2026-12-30', fetchedAt: 'a', unitCents: 150, source: 'manual' }],
      { on: true, refCents: 90, baseCents: 100 });
    expect(rows).toEqual([{ date: '2026-12-01', us: 50 }, { date: '2026-12-29', cm: 100, mine: 90 }, { date: '2026-12-30', cm: 200, mine: 150 }]);
  });
});
