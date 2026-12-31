/** Vorab-Einschätzung fürs Grading: Entzerren, Zentrierung, Deckelung je Kriterium. Alles auf dem Gerät. */
export type Point = { x: number; y: number };
/** Entzerrte Karte, 63 × 88 mm. */
export const W = 630, H = 880;

/** Löst A·x = b (Gauß mit Zeilentausch). */
function solve(a: number[][], b: number[]): number[] {
  const n = b.length;
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(a[r][c]) > Math.abs(a[p][c])) p = r;
    [a[c], a[p]] = [a[p], a[c]]; [b[c], b[p]] = [b[p], b[c]];
    for (let r = c + 1; r < n; r++) {
      const f = a[r][c] / a[c][c];
      for (let k = c; k < n; k++) a[r][k] -= f * a[c][k];
      b[r] -= f * b[c];
    }
  }
  const x = Array(n).fill(0);
  for (let r = n - 1; r >= 0; r--) x[r] = (b[r] - a[r].slice(r + 1).reduce((s, v, i) => s + v * x[r + 1 + i], 0)) / a[r][r];
  return x;
}

/** Abbildung Ziel (u,v) → Foto. Ecken im Uhrzeigersinn ab links oben. */
export function homography(corners: Point[], w = W, h = H): (u: number, v: number) => Point {
  const dst = [[0, 0], [w, 0], [w, h], [0, h]];
  const a: number[][] = [], b: number[] = [];
  dst.forEach(([u, v], i) => {
    const { x, y } = corners[i];
    a.push([u, v, 1, 0, 0, 0, -u * x, -v * x]); b.push(x);
    a.push([0, 0, 0, u, v, 1, -u * y, -v * y]); b.push(y);
  });
  const [c0, c1, c2, c3, c4, c5, c6, c7] = solve(a, b);
  return (u, v) => { const d = c6 * u + c7 * v + 1; return { x: (c0 * u + c1 * v + c2) / d, y: (c3 * u + c4 * v + c5) / d }; };
}

export function rectify(src: { data: Uint8ClampedArray; width: number; height: number }, corners: Point[]): Uint8ClampedArray {
  const map = homography(corners);
  const out = new Uint8ClampedArray(W * H * 4);
  const { data, width, height } = src;
  for (let v = 0; v < H; v++) for (let u = 0; u < W; u++) {
    const p = map(u + 0.5, v + 0.5);
    const x = Math.max(0, Math.min(width - 1.001, p.x - 0.5)), y = Math.max(0, Math.min(height - 1.001, p.y - 0.5));
    const x0 = x | 0, y0 = y | 0, fx = x - x0, fy = y - y0;
    const i = (y0 * width + x0) * 4, o = (v * W + u) * 4;
    for (let c = 0; c < 3; c++) {
      out[o + c] = (data[i + c] * (1 - fx) + data[i + 4 + c] * fx) * (1 - fy) + (data[i + width * 4 + c] * (1 - fx) + data[i + width * 4 + 4 + c] * fx) * fy;
    }
    out[o + 3] = 255;
  }
  return out;
}

/** Randbreiten in Pixeln der entzerrten Karte. */
export type Borders = { left: number; right: number; top: number; bottom: number };

/** Vorschlag: stärkste Farbkante zwischen 2 % und 9 % vom jeweiligen Rand. Immer von Hand prüfen. */
export function guessBorders(px: Uint8ClampedArray, w = W, h = H): Borders {
  const at = (x: number, y: number, c: number) => px[(y * w + x) * 4 + c];
  const find = (size: number, along: number, get: (d: number, s: number, c: number) => number) => {
    let best = Math.round(size * 0.045), score = 0;
    for (let d = Math.round(size * 0.02); d <= Math.round(size * 0.09); d++) {
      let sum = 0;
      for (let s = Math.round(along * 0.2); s < along * 0.8; s += 3) for (let c = 0; c < 3; c++) sum += Math.abs(get(d + 1, s, c) - get(d - 1, s, c));
      if (sum > score) { score = sum; best = d; }
    }
    return best;
  };
  return {
    left: find(w, h, (d, s, c) => at(d, s, c)), right: find(w, h, (d, s, c) => at(w - 1 - d, s, c)),
    top: find(h, w, (d, s, c) => at(s, d, c)), bottom: find(h, w, (d, s, c) => at(s, h - 1 - d, c)),
  };
}

/** Größerer Anteil in Prozent, z. B. 55 für 55/45. */
export const share = (a: number, b: number) => (a + b > 0 ? Math.round((Math.max(a, b) / (a + b)) * 100) : 50);
export const centering = (b: Borders) => ({ lr: share(b.left, b.right), tb: share(b.top, b.bottom), worst: Math.max(share(b.left, b.right), share(b.top, b.bottom)) });

/** PSA-Grenzen für die Zentrierung (schlechtere Richtung). */
export function centeringCap(front: number, back: number): number {
  const f = front <= 55 ? 10 : front <= 60 ? 9 : front <= 65 ? 8 : front <= 70 ? 7 : 6;
  const r = back <= 75 ? 10 : back <= 90 ? 9 : 8;
  return Math.min(f, r);
}

export type Area = 'corners' | 'edges' | 'surface';
/** Antwort → höchstens erreichbare Note (eigene Näherung an die PSA-Beschreibungen). */
export const CHECKS: Record<Area, { label: string; hint: string; options: [cap: number, text: string][] }> = {
  corners: { label: 'Ecken', hint: 'Alle vier Ecken, vorn und hinten, stark vergrößert.', options: [
    [10, 'Alle spitz, kein Weiß'], [9, 'Eine winzige weiße Spitze'], [8, 'Mehrere leicht weiß oder etwas rund'], [6, 'Deutlich abgenutzt oder angestoßen']] },
  edges: { label: 'Kanten', hint: 'Besonders die Rückseite: helle Punkte im Blau.', options: [
    [10, 'Makellos'], [9, 'Ein bis zwei winzige helle Punkte'], [8, 'Mehrere Punkte oder leicht ausgefranst'], [6, 'Deutliche Abnutzung']] },
  surface: { label: 'Oberfläche', hint: 'Karte unter einer Lampe langsam kippen.', options: [
    [10, 'Nichts zu sehen'], [9, 'Ein winziger Punkt oder hauchfeiner Kratzer'], [8, 'Mehrere Kratzer oder sichtbare Drucklinie'], [6, 'Delle oder deutlicher Kratzer'], [4, 'Knick']] },
};

export function estimate(front: number, back: number, answers: Record<Area, number>) {
  const caps = { Zentrierung: centeringCap(front, back), Ecken: answers.corners, Kanten: answers.edges, Oberfläche: answers.surface };
  const grade = Math.min(...Object.values(caps));
  const limiting = Object.entries(caps).filter(([, v]) => v === grade && grade < 10).map(([k]) => k);
  // Messfehler rund ±1 Punkt: an der Grenze ist die nächsttiefere Note möglich.
  const border = [55, 60, 65, 70].includes(front) || front === 56 || front === 61;
  return { caps, grade, low: Math.max(1, grade - 1), limiting, border };
}
