const eur = new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR' });
export const euro = (cents: number | null) => (cents === null ? '–' : eur.format(cents / 100));
export const signedEuro = (cents: number | null) => (cents === null ? '–' : (cents > 0 ? '+' : '') + euro(cents));
export const percent = (v: number | null) =>
  v === null ? '–' : (v > 0 ? '+' : '') + v.toLocaleString('de-DE', { maximumFractionDigits: 1, minimumFractionDigits: 1 }) + ' %';

/** Lokales Datum (nicht UTC, sonst wäre kurz nach Mitternacht noch "gestern"). */
export function today(d = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
export const dateDe = (iso: string) => {
  const [y, m, d] = iso.slice(0, 10).split('-');
  return `${d}.${m}.${y}`;
};

/** "12,50", "1.234,5", "12.50" → Cent. Leer → null. Ungültig oder negativ → NaN. */
export function parseEuro(input: string): number | null {
  let s = input.replace(/[€\s]/g, '');
  if (!s) return null;
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return NaN;
  return Math.round(Number(s) * 100);
}
export const centsToInput = (c: number | null) => (c === null ? '' : (c / 100).toFixed(2).replace('.', ','));
export const uid = (): string =>
  globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
