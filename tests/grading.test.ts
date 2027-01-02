import { describe, expect, it } from 'vitest';
import { centering, centeringCap, gradeWorth, guessBorders, homography, rectify, H, W } from '../src/lib/grading';

describe('Grading', () => {
  it('bildet die Zielecken genau auf die Fotoecken ab, auch schief', () => {
    const c = [{ x: 10, y: 20 }, { x: 110, y: 25 }, { x: 120, y: 170 }, { x: 5, y: 160 }];
    const map = homography(c);
    [[0, 0], [W, 0], [W, H], [0, H]].forEach(([u, v], i) => { expect(map(u, v).x).toBeCloseTo(c[i].x, 6); expect(map(u, v).y).toBeCloseTo(c[i].y, 6); });
  });
  it('findet die Ränder einer künstlichen Karte', () => {
    const w = 700, h = 950, data = new Uint8ClampedArray(w * h * 4);
    // Karte bei (35,35) 630×880; Rand links 30, rechts 25, oben 40, unten 33.
    for (let y = 35; y < 915; y++) for (let x = 35; x < 665; x++) {
      const inner = x >= 65 && x < 640 && y >= 75 && y < 882;
      data.set(inner ? [30, 60, 200, 255] : [240, 210, 40, 255], (y * w + x) * 4);
    }
    const flat = rectify({ data, width: w, height: h }, [{ x: 35, y: 35 }, { x: 665, y: 35 }, { x: 665, y: 915 }, { x: 35, y: 915 }]);
    const b = guessBorders(flat);
    for (const [k, v] of Object.entries({ left: 30, right: 25, top: 40, bottom: 33 })) expect(Math.abs(b[k as keyof typeof b] - v)).toBeLessThanOrEqual(1);
  });
  it('deckelt nach dem schwächsten Kriterium', () => {
    expect(centering({ left: 30, right: 25, top: 40, bottom: 40 })).toEqual({ lr: 55, tb: 50, worst: 55 });
    expect([centeringCap(55, 75), centeringCap(58, 75), centeringCap(50, 80), centeringCap(72, 50)]).toEqual([10, 9, 9, 6]);
  });
});

describe('Lohnt Grading', () => {
  const i = { p10: 35, p9: 45, g10: 20000, g9: 6000, g8: 4000, raw: 6000, cost: 3100 };
  it('rechnet Durchschnitt und Verlustrisiko', () => {
    expect(gradeWorth(i)).toEqual({ expected: 10500, gain: 1400, loss: 65 });
  });
  it('liefert nichts bei fehlenden oder unmöglichen Angaben', () => {
    expect(gradeWorth({ ...i, p10: 80, p9: 40 })).toBeNull();
    expect(gradeWorth({ ...i, g8: 0 })).toBeNull();
    expect(gradeWorth({ ...i, p10: 0, p9: 0 })).toBeNull();
  });
});
