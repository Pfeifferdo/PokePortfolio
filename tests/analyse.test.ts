import { describe, expect, it } from 'vitest';
import { monthly, select, sirPacks, terms, type Analyse, type Entry, type Filter } from '../src/lib/analyse';

const e = (id: number, name: string, extra: Partial<Entry> = {}): Entry => ({ id, set: 1, kind: 'Illustration Rare', sealed: false, name, number: '1/1', now: 1000,
  c1: 0, c3: 0, c12: null, drop: 0, months: 5, setName: 'SV: Test', lang: 3, ...extra });
const data = { rate: 1, entries: [e(1, 'Magikarp - 203/193', { c3: 20 }), e(2, 'Mew ex', { c3: 50, now: 9000 }), e(3, 'Mewtwo', { c3: null }), e(4, 'Pikachu', { lang: 85 })] } as unknown as Analyse;
const f: Filter = { query: '', lang: 3, group: '', set: 0, maxEuro: 0, signal: '', sort: 'c3' };

describe('Analyse', () => {
  it('findet englische Karten über deutsche Namen', () => {
    expect(terms('Karpador')[0]).toContain('magikarp');
    expect(select(data, { ...f, query: 'karpador' }, new Set()).map((x) => x.id)).toEqual([1]);
  });
  it('filtert Signal, Preis und Sprache; ohne Wert ans Ende', () => {
    expect(select(data, f, new Set()).map((x) => x.id)).toEqual([2, 1, 3]);
    expect(select(data, { ...f, signal: 'trend', maxEuro: 50 }, new Set()).map((x) => x.id)).toEqual([1]);
    expect(select(data, { ...f, signal: 'merk' }, new Set([4])).map((x) => x.id)).toEqual([4]);
  });
  it('rechnet Monatswerte relativ zu Monat 1', () => {
    const got = monthly([{ date: '2025-02-01', usd: 100 }, { date: '2025-02-19', usd: 200 }, { date: '2025-03-21', usd: 100 }], Date.parse('2025-01-15'));
    expect([...got]).toEqual([[1, 100], [2, 50]]);
  });
  it('kennt Ziehchancen nur für belegte Sets', () => {
    expect(sirPacks('SV08: Surging Sparks')).toBe(87);
    expect(sirPacks('SV06: Irgendwas')).toBeNull();
  });
});
