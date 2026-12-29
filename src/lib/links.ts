/** Nur echte Cardmarket-Adressen; sonst ''. */
export function validCardmarketUrl(input: string): string {
  const text = input.trim();
  try {
    const u = new URL(/^https?:\/\//i.test(text) ? text : `https://${text}`);
    return /(^|\.)cardmarket\.com$/i.test(u.hostname) && u.pathname.length > 1 ? u.href.replace(/^http:/, 'https:') : '';
  } catch {
    return '';
  }
}

/** Eigener Link, sonst direkt zum Produkt, sonst die Cardmarket-Suche. */
export function cardmarketUrl(item: { cardmarketId?: number; cardmarketUrl?: string; name: string }): string {
  const own = item.cardmarketUrl && validCardmarketUrl(item.cardmarketUrl);
  if (own) return own;
  const base = 'https://www.cardmarket.com/de/Pokemon/Products';
  return item.cardmarketId ? `${base}?idProduct=${item.cardmarketId}` : `${base}/Search?searchString=${encodeURIComponent(item.name)}`;
}
