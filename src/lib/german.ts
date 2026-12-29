/** Die Cardmarket-Liste ist englisch. Gängige Produktbegriffe und Setnamen werden übersetzt. */
export type SetPair = { en: string; de: string };

const TERMS: [RegExp, string][] = [
  [/\bElite Trainer Box\b/gi, 'Top-Trainer-Box'], [/\bBooster Box\b/gi, 'Display'], [/\bBooster Bundle\b/gi, 'Booster-Bundle'],
  [/\bSpecial Illustration Collection\b/gi, 'Spezial-Illustrations-Kollektion'], [/\bSpecial Collection\b/gi, 'Spezial-Kollektion'],
  [/\bPremium Collection\b/gi, 'Premium-Kollektion'], [/\bCollection Box\b/gi, 'Kollektions-Box'], [/\bCollection\b/gi, 'Kollektion'],
  [/\bSleeved Booster\b/gi, 'Sleeved Booster'], [/\bMini Tin\b/gi, 'Mini-Tin'], [/\bBuild (&|and) Battle\b/gi, 'Build & Battle'],
];
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const caches = new WeakMap<SetPair[], { sets: (SetPair & { find: RegExp; cut: RegExp })[]; names: Map<string, string> }>();

export function germanName(name: string, pairs: SetPair[]): string {
  let cache = caches.get(pairs);
  if (!cache) {
    // Längsten passenden Setnamen zuerst, nur als ganzes Wort. Muster nur einmal bauen.
    cache = {
      names: new Map(),
      sets: pairs.filter((s) => s.en && s.de && s.en !== s.de).sort((a, b) => b.en.length - a.en.length)
        .map((s) => ({ ...s, find: new RegExp(`(^|[^\\p{L}\\p{N}])${escape(s.en)}(?![\\p{L}\\p{N}])`, 'iu'), cut: new RegExp(escape(s.en), 'i') })),
    };
    caches.set(pairs, cache);
  }
  let out = cache.names.get(name);
  if (out === undefined) {
    const lower = name.toLowerCase();
    const set = cache.sets.find((s) => lower.includes(s.en.toLowerCase()) && s.find.test(name));
    out = set ? name.replace(set.cut, () => set.de) : name;
    for (const [re, de] of TERMS) out = out.replace(re, de);
    cache.names.set(name, out);
  }
  return out;
}
