/** Genaue Prüfung: Ausschnitte von Ecken und Kanten, helle Stellen, Fehlerliste und Note je Kriterium. */
import { H, W, centeringCap, type Area } from './grading';

/** Auflösung der Prüfbilder: doppelt so fein wie die Messung (20 Pixel je mm). */
export const SCALE = 2;
export type Rect = { x: number; y: number; w: number; h: number };
export type Region = { id: string; kind: 'corners' | 'edges'; label: string; rects: Rect[] };
export type Spot = { x: number; y: number; r: number };
export type SideKey = 'front' | 'back';
export const SIDE = { front: 'Vorderseite', back: 'Rückseite' };

const BW = W * SCALE, BH = H * SCALE, C = 240; // Eckausschnitt: 12 mm
const half = (BH - 2 * C) / 2, mid = (BW - 2 * C) / 2;
export const REGIONS: Region[] = [
  ...([['tl', 'Ecke oben links', 0, 0], ['tr', 'Ecke oben rechts', BW - C, 0], ['bl', 'Ecke unten links', 0, BH - C], ['br', 'Ecke unten rechts', BW - C, BH - C]] as const)
    .map(([id, label, x, y]) => ({ id, label, kind: 'corners' as const, rects: [{ x, y, w: C, h: C }] })),
  // Kanten in zwei Hälften, damit genug vergrößert wird.
  { id: 'top', kind: 'edges', label: 'Obere Kante', rects: [{ x: C, y: 0, w: mid, h: 90 }, { x: C + mid, y: 0, w: mid, h: 90 }] },
  { id: 'bottom', kind: 'edges', label: 'Untere Kante', rects: [{ x: C, y: BH - 90, w: mid, h: 90 }, { x: C + mid, y: BH - 90, w: mid, h: 90 }] },
  { id: 'left', kind: 'edges', label: 'Linke Kante', rects: [{ x: 0, y: C, w: 90, h: half }, { x: 0, y: C + half, w: 90, h: half }] },
  { id: 'right', kind: 'edges', label: 'Rechte Kante', rects: [{ x: BW - 90, y: C, w: 90, h: half }, { x: BW - 90, y: C + half, w: 90, h: half }] },
];

/** Liegt der Punkt sicher auf der Karte? Runde Ecken (3 mm) und 3 Pixel Rand bleiben außen vor. */
function onCard(x: number, y: number, w: number, h: number, radius: number) {
  const inset = 4;
  if (x < inset || y < inset || x >= w - inset || y >= h - inset) return false;
  const dx = Math.max(radius - x, x - (w - radius), 0), dy = Math.max(radius - y, y - (h - radius), 0);
  return dx * dx + dy * dy <= (radius - inset) ** 2;
}

/**
 * Helle Stellen im dunklen Rand (Rückseite). Verglichen wird mit dem mittleren Farbton des Ausschnitts;
 * nur Punkte im äußeren 2,5-mm-Streifen zählen. Ein Vorschlag, kein Urteil: Glanz sieht ähnlich aus.
 */
export function findSpots(px: Uint8ClampedArray, rect: Rect, w = BW, h = BH, radius = 62, band = 50): Spot[] {
  const luma = (i: number) => 0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2];
  const inBand = (x: number, y: number) => onCard(x, y, w, h, radius) && Math.min(x, y, w - 1 - x, h - 1 - y, cornerDist(x, y)) < band;
  // Abstand zur runden Ecke, damit auch der Bogen geprüft wird.
  function cornerDist(x: number, y: number) {
    const cx = x < radius ? radius : x > w - radius ? w - radius : null;
    const cy = y < radius ? radius : y > h - radius ? h - radius : null;
    return cx === null || cy === null ? Infinity : radius - Math.hypot(x - cx, y - cy);
  }
  const values: number[] = [];
  for (let y = rect.y; y < rect.y + rect.h; y += 3) for (let x = rect.x; x < rect.x + rect.w; x += 3) if (inBand(x, y)) values.push(luma((y * w + x) * 4));
  if (!values.length) return [];
  const base = values.sort((a, b) => a - b)[values.length >> 1];
  const bright = new Uint8Array(rect.w * rect.h);
  for (let y = 0; y < rect.h; y++) for (let x = 0; x < rect.w; x++) {
    const gx = rect.x + x, gy = rect.y + y, i = (gy * w + gx) * 4;
    // Weißlich: deutlich heller als der Rand und wenig Farbe.
    if (inBand(gx, gy) && luma(i) > base + 50 && Math.max(px[i], px[i + 1], px[i + 2]) - Math.min(px[i], px[i + 1], px[i + 2]) < 90) bright[y * rect.w + x] = 1;
  }
  const spots: Spot[] = [];
  for (let s = 0; s < bright.length; s++) {
    if (!bright[s]) continue;
    const stack = [s]; bright[s] = 0;
    let n = 0, x0 = rect.w, x1 = 0, y0 = rect.h, y1 = 0;
    while (stack.length) {
      const p = stack.pop()!, x = p % rect.w, y = (p / rect.w) | 0;
      n++; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
      for (const q of [x > 0 ? p - 1 : -1, x < rect.w - 1 ? p + 1 : -1, p - rect.w, p + rect.w]) if (q >= 0 && q < bright.length && bright[q]) { bright[q] = 0; stack.push(q); }
    }
    // Einzelne Pixel sind Rauschen.
    if (n >= 6) spots.push({ x: rect.x + (x0 + x1) / 2, y: rect.y + (y0 + y1) / 2, r: Math.max(x1 - x0, y1 - y0) / 2 + 8 });
  }
  return spots.sort((a, b) => b.r - a.r).slice(0, 12);
}

export type Mark = 'ok' | 'small' | 'big';
/**
 * Vorauswahl für die Rückseite aus der Zahl der hellen Stellen je Ausschnitt. Eigene Bewertungen bleiben.
 * Vorn und bei der Oberfläche wird bewusst nichts gesetzt: Das kann die App nicht zuverlässig.
 */
export function autoMarks(spots: Record<string, number>, marks: Record<string, Mark>) {
  const next = { ...marks }, auto: string[] = [];
  for (const r of REGIONS) {
    const key = `back-${r.id}`;
    if (next[key]) continue;
    next[key] = spots[r.id] ? 'small' : 'ok';
    auto.push(key);
  }
  return { marks: next, auto };
}

export const DEFECTS = [
  ['dot', 'Winziger Druckpunkt oder hauchfeiner Kratzer', 9], ['scratches', 'Mehrere Kratzer', 8], ['line', 'Drucklinie', 8],
  ['dent', 'Delle oder tiefer Kratzer', 6], ['crease', 'Knick', 4],
] as const;
export type Finding = { text: string; cap: number; key?: string };
export type Input = {
  front?: { lr: number; tb: number; worst: number }; back?: { lr: number; tb: number; worst: number };
  marks: Record<string, Mark>; defects: Record<string, boolean>; surfaceDone: boolean;
};

/** Fehlerliste, Note je Kriterium und was noch fehlt. „10-Kandidat“ nur, wenn wirklich alles geprüft ist. */
export function report(i: Input) {
  const findings: Finding[] = [], open: string[] = [];
  const caps: Record<'Zentrierung' | 'Ecken' | 'Kanten' | 'Oberfläche', number> = { Zentrierung: 10, Ecken: 10, Kanten: 10, Oberfläche: 10 };
  for (const s of ['front', 'back'] as SideKey[]) {
    const c = i[s];
    if (!c) { open.push(`${SIDE[s]} messen`); continue; }
    const cap = s === 'front' ? centeringCap(c.worst, 50) : centeringCap(50, c.worst);
    caps.Zentrierung = Math.min(caps.Zentrierung, cap);
    if (cap < 10) findings.push({ cap, text: `Zentrierung ${SIDE[s]} ${c.worst}/${100 - c.worst} (für die 10 höchstens ${s === 'front' ? '55/45' : '75/25'})` });
  }
  const small: Record<Area, number> = { corners: 0, edges: 0, surface: 0 };
  let unchecked = 0;
  for (const s of ['front', 'back'] as SideKey[]) for (const r of REGIONS) {
    const key = `${s}-${r.id}`, m = i.marks[key];
    if (!m) { unchecked++; continue; }
    if (m === 'ok') continue;
    const name = r.kind === 'corners' ? 'Ecken' : 'Kanten';
    if (m === 'small') small[r.kind]++;
    else caps[name] = Math.min(caps[name], 6);
    findings.push({ key, cap: m === 'big' ? 6 : 9, text: `${SIDE[s]}, ${r.label}: ${m === 'big' ? 'deutlicher Schaden' : 'kleine Weißstelle oder Macke'}` });
  }
  if (small.corners) caps.Ecken = Math.min(caps.Ecken, small.corners > 1 ? 8 : 9);
  if (small.edges) caps.Kanten = Math.min(caps.Kanten, small.edges > 1 ? 8 : 9);
  if (unchecked) open.push(`${unchecked} Ecken/Kanten prüfen`);
  for (const s of ['front', 'back'] as SideKey[]) for (const [id, text, cap] of DEFECTS) if (i.defects[`${s}-${id}`]) {
    caps.Oberfläche = Math.min(caps.Oberfläche, cap);
    findings.push({ cap, text: `${SIDE[s]}, Oberfläche: ${text}` });
  }
  if (!i.surfaceDone) open.push('Oberfläche bestätigen');
  const grade = Math.min(...Object.values(caps));
  const borderline = !!i.front && i.front.worst >= 54 && i.front.worst <= 56;
  findings.sort((a, b) => a.cap - b.cap);
  return { findings, open, caps, grade, borderline, candidate: grade === 10 && !open.length };
}
