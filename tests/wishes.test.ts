import { describe, expect, it } from 'vitest';
import { makeBackup, parseBackup } from '../src/lib/backup';
import { judge, mergeWishes, parseWishes, EMPTY } from '../src/lib/wishes';

const empty = { items: [], purchases: [], snapshots: [], expenses: [] };

describe('Angebot', () => {
  it('rechnet Gebot, Obergrenze und Urteil', () => {
    expect(judge(10000, 9500)).toMatchObject({ bid: 8000, limit: 8700, verdict: 'Verhandeln', profit: 0 });
    expect(judge(10000, 7000)).toMatchObject({ bid: 7000, verdict: 'Sehr gut – zusagen' });
    expect(judge(10000, 12000).verdict).toBe('Zu teuer');
  });
});
describe('Wunschliste in der Sicherung', () => {
  const w = { merkliste: [1], cards: [{ id: 'a-1', name: 'X', setName: 'S', localId: '1', image: '' }], targets: { 'de:a-1': 500 } };
  it('geht mit und zurück; alte Sicherungen bleiben gültig', () => {
    const text = JSON.stringify(makeBackup(empty, undefined, w));
    expect(parseBackup(text).items).toEqual([]);
    expect(parseWishes(text)).toEqual(w);
    expect(parseWishes(JSON.stringify(makeBackup(empty)))).toBeNull();
  });
  it('führt zusammen, ohne etwas zu verlieren', () => {
    expect(mergeWishes(w, { ...EMPTY, merkliste: [2] })).toEqual({ ...w, merkliste: [1, 2] });
  });
});
