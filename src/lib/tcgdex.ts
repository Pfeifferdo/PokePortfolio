import type { CardLink, Metric } from './types';

const API = 'https://api.tcgdex.net/v2';
export type Lang = CardLink['lang'];

export type CardHit = { id: string; name: string; localId: string; image: string; setName: string };
export type Variant = { key: string; label: string; type?: string; foil?: string; cardmarketId?: number; pricing: any };
export type CardDetail = { id: string; name: string; localId: string; image: string; setName: string; rarity: string; variants: Variant[] };

async function getJson(url: string): Promise<any> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 15000);
  try {
    const r = await fetch(url, { signal: ctl.signal });
    if (!r.ok) throw new Error(r.status === 404 ? 'Karte nicht gefunden.' : `TCGdex antwortet mit Fehler ${r.status}.`);
    return await r.json();
  } catch (e) {
    if (e instanceof TypeError || (e as Error).name === 'AbortError') throw new Error('TCGdex ist nicht erreichbar. Internetverbindung prüfen.');
    throw e;
  } finally {
    clearTimeout(timer);
  }
}

const img = (base: unknown) => (typeof base === 'string' && base ? `${base}/low.webp` : '');
type SetInfo = { id: string; name: string };
const setCache = new Map<Lang, Promise<SetInfo[]>>();
function allSets(lang: Lang) {
  let p = setCache.get(lang);
  if (!p) {
    p = getJson(`${API}/${lang}/sets`).then((l: any[]) => l.map((s) => ({ id: String(s.id), name: String(s.name) })));
    p.catch(() => setCache.delete(lang));
    setCache.set(lang, p);
  }
  return p;
}

export const normalize = (s: string) => s.toLowerCase().replace(/ᵉ/g, '').replace(/[-–:.,'’()]+/g, ' ').replace(/\s+/g, ' ').trim();
const NUMBER = /^#?([a-z]{0,3}\d{1,3})(\/[a-z]{0,3}\d+)?$/;
const bare = (n: string) => n.toLowerCase().replace(/^0+/, '');
const hasWords = (text: string, words: string[]) => words.every((w) => normalize(text).includes(w));

/** Passt der Text zu einem Setnamen? Reine Zahlen ("151") nur bei exakter Übereinstimmung. */
export function matchSets(sets: SetInfo[], part: string): SetInfo[] {
  if (part.length < 2) return [];
  return sets.filter((s) => (/^\d+$/.test(part) ? normalize(s.name) === part : ` ${normalize(s.name)}`.includes(` ${part}`))).slice(-8);
}

function hit(c: any, setName: string): CardHit {
  return { id: c.id, name: c.name, localId: String(c.localId), image: img(c.image), setName };
}

/** Sucht Karten eines Sets; `words` leer = alle Karten. */
async function inSets(lang: Lang, sets: SetInfo[], words: string[], wanted?: string): Promise<CardHit[]> {
  const loaded = await Promise.allSettled(sets.map((s) => getJson(`${API}/${lang}/sets/${encodeURIComponent(s.id)}`)));
  if (loaded.length && loaded.every((r) => r.status === 'rejected')) throw (loaded[0] as PromiseRejectedResult).reason;
  return loaded.flatMap((r, i) => (r.status === 'fulfilled' ? (r.value.cards ?? []) : [])
    .filter((c: any) => hasWords(c.name, words) && (!wanted || bare(String(c.localId)) === wanted))
    .map((c: any) => hit(c, sets[i].name))).reverse();
}

async function byName(lang: Lang, words: string[], wanted: string | undefined, sets: SetInfo[]): Promise<CardHit[]> {
  if (!words.length) return [];
  const longest = [...words].sort((a, b) => b.length - a.length)[0]; // "Mega Gengar" findet so auch "Mega-Gengar-ex"
  const list = (await getJson(`${API}/${lang}/cards?name=${encodeURIComponent(longest)}`)) as any[];
  const names = new Map(sets.map((s) => [s.id, s.name]));
  return list
    .filter((c) => hasWords(c.name, words) && (!wanted || bare(String(c.localId)) === wanted))
    .map((c) => hit(c, names.get(String(c.id).slice(0, String(c.id).lastIndexOf('-'))) ?? ''))
    .reverse(); // neuere Sets zuerst
}

/** Versteht "Gengar", "Gengar 154", "Glurak 30 Jahre", "Glurak 151" und nur "30 Jahre". */
export async function searchCards(query: string, lang: Lang): Promise<CardHit[]> {
  const tokens = normalize(query).split(' ').filter(Boolean);
  const sets = await allSets(lang).catch(() => [] as SetInfo[]);
  const num = tokens.length > 1 ? tokens[tokens.length - 1].match(NUMBER) : null;
  const wanted = num ? bare(num[1]) : undefined;

  // 1) Name + Set (Set hinten oder vorne)
  let fromSet: CardHit[] = [];
  const variants: [string[], string | undefined][] = [[tokens, undefined], ...(num ? [[tokens.slice(0, -1), wanted] as [string[], string]] : [])];
  search: for (const [t, n] of variants) {
    for (let len = t.length - 1; len >= 1; len--) {
      for (const [setPart, nameWords] of [[t.slice(t.length - len), t.slice(0, t.length - len)], [t.slice(0, len), t.slice(len)]]) {
        const matched = matchSets(sets, setPart.join(' '));
        if (!matched.length) continue;
        fromSet = await inSets(lang, matched, nameWords, n);
        if (fromSet.length) break search;
      }
    }
  }

  // 2) Name (+ Nummer)
  let plain = await byName(lang, num ? tokens.slice(0, -1) : tokens, wanted, sets);

  // 3) Nur ein Setname
  if (!fromSet.length && !plain.length) fromSet = await inSets(lang, matchSets(sets, tokens.join(' ')), []);

  const seen = new Set<string>();
  const hits = [...fromSet, ...plain].filter((c) => !seen.has(c.id) && !!seen.add(c.id));
  await fillImages(hits, lang);
  return hits;
}

/** Fehlt das Bild in der gewählten Sprache, wird das englische genommen (falls vorhanden). */
async function fillImages(hits: CardHit[], lang: Lang) {
  if (lang !== 'de') return;
  const missing = hits.filter((h) => !h.image);
  const setIds = [...new Set(missing.map((h) => h.id.slice(0, h.id.lastIndexOf('-'))))].slice(0, 6);
  await Promise.all(setIds.map(async (id) => {
    try {
      const set = await getJson(`${API}/en/sets/${encodeURIComponent(id)}`);
      const images = new Map<string, string>((set.cards ?? []).map((c: any) => [c.id, img(c.image)]));
      for (const h of missing) if (images.has(h.id)) h.image = images.get(h.id)!;
    } catch { /* ohne Bild anzeigen */ }
  }));
}

const TYPE_LABEL: Record<string, string> = { normal: 'Normal', holo: 'Holo', reverse: 'Reverse Holo' };

export function toVariants(card: any): Variant[] {
  const detailed: any[] = Array.isArray(card.variants_detailed) ? card.variants_detailed : [];
  const out = detailed.map((v, n): Variant => {
    const pricing = v.pricing?.cardmarket ?? null;
    // Preis der Karte nur übernehmen, wenn es genau eine Ausführung gibt – sonst wäre die Zuordnung geraten.
    const fallback = !pricing && detailed.length === 1 ? card.pricing?.cardmarket ?? null : null;
    const id = v.thirdParty?.cardmarket ?? pricing?.idProduct ?? fallback?.idProduct;
    const extra = [v.foil, ...(v.stamp ?? []), v.subtype, v.size && !/standard/i.test(v.size) ? v.size : ''].filter(Boolean).join(', ');
    return {
      key: `${n}`, type: v.type, foil: v.foil,
      label: (TYPE_LABEL[v.type] ?? v.type ?? 'Standard') + (extra ? ` (${extra})` : ''),
      cardmarketId: Number.isInteger(id) ? id : undefined, pricing: pricing ?? fallback,
    };
  });
  if (out.length) return out;
  const p = card.pricing?.cardmarket ?? null;
  return [{ key: '0', label: 'Standard', cardmarketId: p?.idProduct, pricing: p }];
}

export async function getCard(id: string, lang: Lang): Promise<CardDetail> {
  const c = await getJson(`${API}/${lang}/cards/${encodeURIComponent(id)}`);
  return {
    id: c.id, name: c.name, localId: String(c.localId), image: img(c.image), setName: c.set?.name ?? '',
    rarity: c.rarity ?? '', variants: toVariants(c),
  };
}

/**
 * Cardmarket führt Reverse Holo meist im selben Produkt in den "-holo"-Feldern.
 * Fehlt der passende Wert, gibt es KEINEN Preis (kein Ausweichen auf die normale Karte). 0 zählt als "kein Preis".
 */
export function priceFrom(pricing: any, variant: { type?: string; foil?: string }, metric: Metric): number | null {
  if (!pricing) return null;
  const key = variant.type === 'reverse' && !variant.foil ? `${metric}-holo` : metric;
  const v = pricing[key];
  return typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.round(v * 100) : null;
}

/** Ausführung beim erneuten Abruf wiederfinden – nur bei eindeutiger Zuordnung. */
export function matchVariant(card: CardDetail, link: CardLink, cardmarketId?: number): Variant | null {
  const sameType = card.variants.filter((v) => v.type === link.variantType && v.foil === link.foil);
  const byId = cardmarketId ? sameType.filter((v) => v.cardmarketId === cardmarketId) : [];
  if (byId.length) return byId[0];
  return sameType.length === 1 ? sameType[0] : null;
}

/** Setnamen Englisch ↔ Deutsch (gleiche Set-ID). */
export async function setPairs(): Promise<{ en: string; de: string }[]> {
  const [en, de] = await Promise.all([allSets('en'), allSets('de')]);
  const german = new Map(de.map((s) => [s.id, s.name]));
  return en.flatMap((s) => (german.has(s.id) ? [{ en: s.name, de: german.get(s.id)! }] : []));
}

export const listSets = (lang: Lang) => allSets(lang);
/** Alle Karten eines Sets in Nummernreihenfolge. */
export async function setCards(setId: string, lang: Lang): Promise<CardHit[]> {
  const set = await getJson(`${API}/${lang}/sets/${encodeURIComponent(setId)}`);
  const hits = (set.cards ?? []).map((c: any) => hit(c, set.name));
  await fillImages(hits, lang);
  return hits;
}
