import { describe, expect, it } from 'vitest';
import { germanName } from '../src/lib/german';
import { searchProducts } from '../src/lib/cardmarket';
import { cardmarketUrl, validCardmarketUrl } from '../src/lib/links';
import { packBalance, position } from '../src/lib/calc';
import type { Item } from '../src/lib/types';

const sets = [{ en: 'Surging Sparks', de: 'Stürmische Funken' }, { en: '151', de: '151' }, { en: 'Base', de: 'Grundset' }];
describe('Deutsche Produktnamen', () => {
  it('übersetzt Begriffe und Setnamen nur als ganze Wörter', () => {
    expect(germanName('Surging Sparks Booster Box', sets)).toBe('Stürmische Funken Display');
    expect(germanName('151 Elite Trainer Box', sets)).toBe('151 Top-Trainer-Box');
    expect(germanName('Baseball Tin', sets)).toBe('Baseball Tin');
  });
  it('findet deutsch und englisch', () => {
    const list = [{ id: 1, name: 'Surging Sparks Booster Box', category: '' }, { id: 2, name: '151 Elite Trainer Box', category: '' }];
    const find = (q: string) => searchProducts(list, q, 25, (n) => germanName(n, sets)).map((p) => p.id);
    expect(find('Stürmische Funken Display')).toEqual([1]);
    expect(find('surging sparks')).toEqual([1]);
    expect(find('151 Top Trainer Box')).toEqual([2]);
    expect(find('TTB')).toEqual([2]);
    expect(find('')).toEqual([]);
  });
});
describe('Eigener Link', () => {
  it('erlaubt nur Cardmarket', () => {
    const ok = 'https://www.cardmarket.com/de/Pokemon/Products/Singles/151/Mew';
    expect(validCardmarketUrl(ok)).toBe(ok);
    expect(validCardmarketUrl('www.cardmarket.com/de/Pokemon')).toContain('https://');
    for (const bad of ['javascript:alert(1)', 'https://cardmarket.com.boese.de/x', 'https://evilcardmarket.com/x', 'abc']) expect(validCardmarketUrl(bad)).toBe('');
    expect(cardmarketUrl({ name: 'x', cardmarketId: 5, cardmarketUrl: ok })).toBe(ok);
    expect(cardmarketUrl({ name: 'x', cardmarketId: 5, cardmarketUrl: 'abc' })).toContain('idProduct=5');
  });
});
describe('Packs-Bilanz', () => {
  it('rechnet gezogene Karten gegen Ausgaben', () => {
    const item = { id: 'a', kind: 'card', name: 'Lugia' } as Item;
    const p = position(item, [
      { id: '1', itemId: 'a', date: '2026-01-01', quantity: 1, unitCents: 0, shippingCents: 0, feeCents: 0, vendor: '', note: '', pulled: true },
      { id: '2', itemId: 'a', date: '2026-01-01', quantity: 1, unitCents: 9000, shippingCents: 0, feeCents: 0, vendor: '', note: '' },
    ], [{ id: 's', itemId: 'a', date: '2026-01-02', fetchedAt: '', unitCents: 15000, currency: 'EUR', source: 'manual', ref: '' }]);
    const b = packBalance([p], [{ id: 'e', date: '2026-01-01', cents: 1000, note: '', kind: 'expense' }]);
    expect([b.pulled, b.pulledValueCents, b.balanceCents, b.cardValueCents]).toEqual([1, 15000, 14000, 30000]);
  });
});
