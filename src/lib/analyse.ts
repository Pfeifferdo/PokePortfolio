/** Daten und Auswahl für die Analyseseite (nur Lesen). */
import names from '../data/pokemon-namen.json';
import { SIR_PACKS } from '../data/pullraten';
import { get, type UsIndex } from './history';

export type Entry = { id: number; set: number; kind: string; sealed: boolean; name: string; number: string; now: number;
  c1: number | null; c3: number | null; c12: number | null; drop: number; months: number; thin?: number; setName: string; lang: number };
export type Stat = { n: number; median: number; plus: number };
export type Analyse = {
  stand: string; rate: number | null; entries: Entry[];
  curves: Record<string, [month: number, value: number, cards: number, sets: number][]>;
  backtest: { horizon: number; costs: number; von: string; bis: string; signals: Record<string, { karten?: Stat; sealed?: Stat }> };
  index: UsIndex;
};
export type SignalKey = '' | 'trend' | 'boden' | 'rutsch' | 'merk';
export type Filter = { query: string; lang: 3 | 85; group: string; set: number; maxEuro: number; signal: SignalKey; sort: string };

/** Dieselben Regeln wie im Rückvergleich (scripts/analyse.py). */
export const SIGNALS: Record<'trend' | 'boden' | 'rutsch', { label: string; text: string; test: (e: Entry) => boolean }> = {
  trend: { label: 'Aufwärtstrend', text: 'mindestens +10 % in 3 Monaten und im letzten Monat nicht gefallen', test: (e) => e.c3 !== null && e.c3 >= 10 && e.c1 !== null && e.c1 >= 0 },
  boden: { label: 'Nach Absturz stabil', text: 'mindestens 35 % unter dem Höchststand, im letzten Monat nicht gefallen, mindestens 3 Monate alt', test: (e) => e.drop <= -35 && e.c1 !== null && e.c1 >= 0 && e.months >= 3 },
  rutsch: { label: 'Im Rutsch', text: 'mindestens −20 % im letzten Monat', test: (e) => e.c1 !== null && e.c1 <= -20 },
};

export const CHASE = ['Special Illustration Rare', 'Illustration Rare', 'Ultra Rare', 'Hyper Rare', 'Secret Rare', 'Mega Hyper Rare', 'Mega Attack Rare'];

export const plain = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
export const shortSet = (name: string) => name.replace(/^[^:]{1,12}:\s*/, '');
export const sirPacks = (setName: string) => SIR_PACKS[plain(shortSet(setName)).replace(/ /g, '')] ?? null;

const german = (names as [string, string][]).map(([de, en]) => [plain(de), plain(en)]);

/** Je Suchwort alle Schreibweisen: das Wort selbst und englische Namen zu deutschen Pokémon-Namen. */
export function terms(query: string): string[][] {
  return plain(query).split(' ').filter(Boolean).map((word) => [word, ...(word.length >= 3 ? german.filter(([de]) => de.startsWith(word)).map(([, en]) => en) : [])]);
}

export function select(data: Analyse, f: Filter, merk: Set<number>): Entry[] {
  const wanted = terms(f.query);
  const rate = data.rate ?? 1;
  const found = data.entries.filter((e) => {
    if (f.signal === 'merk') { if (!merk.has(e.id)) return false; }
    else if (e.lang !== f.lang || (f.signal && (e.thin || !SIGNALS[f.signal].test(e)))) return false;
    if (f.set && e.set !== f.set) return false;
    if (f.group === 'karten' ? e.sealed : f.group === 'sealed' ? !e.sealed : f.group === 'chase' ? !CHASE.includes(e.kind) : f.group && e.kind !== f.group) return false;
    if (f.maxEuro && e.now * rate > f.maxEuro * 100) return false;
    if (!wanted.length) return true;
    const text = ` ${plain(`${e.name} ${e.setName} ${e.number} ${e.kind}`)} `;
    // Wortanfang, damit „mew“ nicht mitten in anderen Wörtern trifft.
    return wanted.every((alts) => alts.some((a) => text.includes(` ${a}`)));
  });
  const value: Record<string, (e: Entry) => number | null> = {
    c3: (e) => e.c3, c1: (e) => e.c1, c12: (e) => e.c12, drop: (e) => -e.drop, teuer: (e) => e.now, billig: (e) => -e.now,
  };
  const by = value[f.sort] ?? value.c3;
  // Ohne Wert ans Ende.
  return found.sort((a, b) => (by(b) ?? -Infinity) - (by(a) ?? -Infinity) || b.now - a.now);
}

let loaded: Promise<Analyse> | null = null;
export function loadAnalyse(): Promise<Analyse> {
  loaded ??= Promise.all([get('./verlauf/analyse.json'), get('./verlauf/tcg/index.json')]).then(([raw, index]) => {
    const sets = new Map((index as UsIndex).sets.map((s) => [s[0], s]));
    const entries: Entry[] = raw.rows.map((r: any[]) => {
      const [id, set, k, name, number, now, c1, c3, c12, drop, months, thin] = r;
      const [kind, sealed] = raw.kinds[k];
      return { id, set, kind, sealed, name, number: number ?? '', now, c1, c3, c12, drop, months, thin, setName: sets.get(set)?.[2] ?? '', lang: sets.get(set)?.[1] ?? 3 };
    });
    return { stand: raw.stand, rate: raw.eur, curves: raw.curves, backtest: raw.backtest, entries, index };
  });
  loaded.catch(() => { loaded = null; });
  return loaded;
}

/** Verlauf eines Produkts (US-Cent) und derselbe Verlauf im Monatsraster, Monat 1 = 100. */
export async function loadSeries(data: Analyse, entry: Entry) {
  const file = await get(`./verlauf/tcg/${entry.set}.json`);
  const printings: Record<string, (number | null)[]> = file[entry.id] ?? {};
  const prices = printings.Normal ?? printings.Holofoil ?? Object.values(printings)[0] ?? [];
  const points = data.index.dates.flatMap((date, i) => (prices[i] ? [{ date, usd: prices[i]!, rate: data.index.eur?.[i] ?? null }] : []));
  const published = Date.parse(data.index.sets.find((s) => s[0] === entry.set)?.[3] ?? '');
  return { points, months: monthly(points, published) };
}

export function monthly(points: { date: string; usd: number }[], published: number): Map<number, number> {
  const DAY = 86400000;
  const at = (t: number) => {
    const p = points.filter((x) => Date.parse(x.date) <= t).at(-1);
    return p && t - Date.parse(p.date) <= 12 * DAY ? p.usd : null;
  };
  const out = new Map<number, number>();
  const base = at(published + 35 * DAY);
  if (!base || !points.length || published < Date.parse(points[0].date) - 21 * DAY) return out;
  const last = Date.parse(points[points.length - 1].date);
  for (let m = 1; m <= 36 && published + (35 + (m - 1) * 30) * DAY <= last; m++) {
    const price = at(published + (35 + (m - 1) * 30) * DAY);
    if (price) out.set(m, Math.round((price / base) * 100));
  }
  return out;
}
