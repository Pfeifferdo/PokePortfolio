import { describe, expect, it } from 'vitest';
import { REGIONS, autoMarks, findSpots, report, type Mark } from '../src/lib/inspect';

const all = (extra: Record<string, Mark> = {}) => ({ ...Object.fromEntries(['front', 'back'].flatMap((s) => REGIONS.map((r) => [`${s}-${r.id}`, 'ok' as Mark]))), ...extra });
const good = { front: { lr: 52, tb: 51, worst: 52 }, back: { lr: 60, tb: 55, worst: 60 }, marks: all(), defects: {}, surfaceDone: true };

describe('Genaue Prüfung', () => {
  it('findet eine Weißstelle am Rand, aber nicht in der Mitte und nicht in der runden Ecke', () => {
    const w = 400, h = 500, px = new Uint8ClampedArray(w * h * 4);
    for (let i = 0; i < w * h; i++) px.set([30, 50, 150, 255], i * 4);
    const dot = (x: number, y: number) => { for (let dy = 0; dy < 5; dy++) for (let dx = 0; dx < 5; dx++) px.set([230, 235, 240, 255], ((y + dy) * w + x + dx) * 4); };
    dot(10, 200); dot(200, 200); dot(0, 0);
    const spots = findSpots(px, { x: 0, y: 0, w, h }, w, h);
    expect(spots).toHaveLength(1);
    expect([spots[0].x, spots[0].y]).toEqual([12, 202]);
  });
  it('nennt nur bei vollständiger Prüfung ohne Fehler einen 10-Kandidaten', () => {
    expect(report(good)).toMatchObject({ candidate: true, grade: 10, findings: [] });
    expect(report({ ...good, marks: {} })).toMatchObject({ candidate: false, open: ['16 Ecken/Kanten prüfen'] });
    expect(report({ ...good, surfaceDone: false }).candidate).toBe(false);
  });
  it('listet Fehler und deckelt die Note', () => {
    const r = report({ ...good, front: { lr: 58, tb: 50, worst: 58 }, marks: all({ 'back-bl': 'small', 'back-left': 'small', 'back-right': 'small' }), defects: { 'front-dent': true } });
    expect(r.caps).toEqual({ Zentrierung: 9, Ecken: 9, Kanten: 8, Oberfläche: 6 });
    expect(r.grade).toBe(6);
    expect(r.findings).toHaveLength(5);
  });
  it('wählt nur die Rückseite vor und lässt eigene Bewertungen stehen', () => {
    const r = autoMarks({ tl: 2 }, { 'back-tr': 'big' });
    expect(r.marks).toMatchObject({ 'back-tl': 'small', 'back-tr': 'big', 'back-bl': 'ok' });
    expect(r.auto).toHaveLength(REGIONS.length - 1);
    expect(Object.keys(r.marks).some((k) => k.startsWith('front'))).toBe(false);
  });
});
