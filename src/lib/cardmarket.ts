import type { Metric } from './types';

export type Guide = { date: string; prices: Map<number, any> };
export type Product = { id: number; name: string; category: string };

function json(text: string): any {
  try { return JSON.parse(text); } catch { throw new Error('Die Datei ist kein gültiges JSON.'); }
}

export function parseFile(text: string): { guide: Guide } | { products: Product[] } {
  const raw = json(text);
  if (Array.isArray(raw?.priceGuides)) {
    const prices = new Map<number, any>();
    for (const p of raw.priceGuides) if (Number.isInteger(p?.idProduct)) prices.set(p.idProduct, p);
    const t = Date.parse(raw.createdAt);
    if (!prices.size || Number.isNaN(t)) throw new Error('Die Preisdatei ist leer oder ohne Datum.');
    return { guide: { date: new Date(t).toISOString().slice(0, 10), prices } };
  }
  if (Array.isArray(raw?.products)) {
    const products = raw.products
      .filter((p: any) => Number.isInteger(p?.idProduct) && typeof p.name === 'string')
      .map((p: any) => ({ id: p.idProduct, name: p.name, category: String(p.categoryName ?? '') }));
    if (!products.length) throw new Error('Die Produktliste ist leer.');
    return { products };
  }
  throw new Error('Unbekanntes Format. Erwartet wird die Cardmarket-Preisdatei (price_guide) oder Produktliste (products).');
}

export function guidePrice(guide: Guide, id: number, metric: Metric, reverse = false): number | null {
  const v = guide.prices.get(id)?.[reverse ? `${metric}-holo` : metric];
  return typeof v === 'number' && v > 0 ? Math.round(v * 100) : null;
}

/** Sealed hat oft keinen 7-/30-Tage-Schnitt: dann gilt der Trend (nur bei Sealed). */
export function itemPrice(guide: Guide, id: number, metric: Metric, sealed: boolean, reverse = false): number | null {
  return guidePrice(guide, id, metric, reverse) ?? (sealed ? guidePrice(guide, id, 'trend') : null);
}

const GERMAN: [RegExp, string][] = [
  [/top[\s-]*trainer[\s-]*box/g, 'elite trainer box'], [/\bttb\b/g, 'elite trainer box'], [/\betb\b/g, 'elite trainer box'],
  [/\bdisplay\b/g, 'booster box'], [/boosterbundle|booster[\s-]bundle/g, 'booster bundle'], [/kollektion/g, 'collection'], [/30 jahre/g, '30th'], [/jubil[aä]um/g, 'anniversary'],
];
/** Die Cardmarket-Liste ist englisch; gängige deutsche Begriffe werden übersetzt. */
export function searchProducts(products: Product[], query: string, limit = 25, translate: (name: string) => string = (n) => n): Product[] {
  const plain = (s: string) => s.toLowerCase().replace(/pok[eé]mon|[-:.,'’()&]/g, ' ').replace(/\s+/g, ' ').trim();
  let english = query.toLowerCase();
  for (const [re, en] of GERMAN) english = english.replace(re, en);
  // Treffer, wenn alle Wörter im deutschen ODER im englischen Namen vorkommen.
  const wanted = [plain(query).split(' '), plain(english).split(' ')];
  if (!wanted[0][0]) return [];
  return [...products].sort((a, b) => b.id - a.id) // neue Produkte zuerst
    .filter((p) => {
      const names = `${plain(p.name)} | ${plain(translate(p.name))}`;
      return wanted.some((words) => words.every((w) => names.includes(w)));
    }).slice(0, limit);
}

const PRODUCT_URLS = ['https://downloads.s3.cardmarket.com/productCatalog/productList/products_nonsingles_6.json'];

/** Versucht den direkten Abruf bei Cardmarket; klappt das nicht, bleibt der Datei-Import. */
export async function downloadProducts(): Promise<Product[]> {
  for (const url of PRODUCT_URLS) {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 20000);
    try {
      const r = await fetch(url, { signal: ctl.signal });
      if (!r.ok) continue;
      const parsed = parseFile(await r.text());
      if ('products' in parsed) return parsed.products;
    } catch { /* nächste Adresse versuchen */ } finally { clearTimeout(timer); }
  }
  throw new Error('Die Produktliste konnte nicht automatisch geladen werden.');
}
export const GUIDE_URL = 'https://downloads.s3.cardmarket.com/productCatalog/priceGuide/price_guide_6.json';

/** Aktuelle Preisdatei holen. Behalten werden nur die Nummern aus `keep`, damit der Speicher klein bleibt. */
export async function downloadGuide(keep: Set<number>): Promise<Guide> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 60000);
  try {
    const r = await fetch(GUIDE_URL, { signal: ctl.signal });
    if (!r.ok) throw new Error(`Cardmarket antwortet mit Fehler ${r.status}.`);
    const parsed = parseFile(await r.text());
    if (!('guide' in parsed)) throw new Error('Keine Preisdatei erhalten.');
    if (!keep.size) return parsed.guide;
    return { date: parsed.guide.date, prices: new Map([...parsed.guide.prices].filter(([id]) => keep.has(id))) };
  } finally { clearTimeout(timer); }
}

export const PRODUCT_FILE_URL = PRODUCT_URLS[0];
