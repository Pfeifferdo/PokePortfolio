/** Die Cardmarket-Liste ist englisch. Gängige Produktbegriffe und Setnamen werden übersetzt. */
export type SetPair = { en: string; de: string };

const TERMS: [RegExp, string][] = [
  [/\bElite Trainer Box\b/gi, 'Top-Trainer-Box'], [/\bBooster Box\b/gi, 'Display'], [/\bBooster Bundle\b/gi, 'Booster-Bundle'],
  [/\bSpecial Illustration Collection\b/gi, 'Spezial-Illustrations-Kollektion'], [/\bSpecial Collection\b/gi, 'Spezial-Kollektion'],
  [/\bPremium Collection\b/gi, 'Premium-Kollektion'], [/\bCollection Box\b/gi, 'Kollektions-Box'], [/\bCollection\b/gi, 'Kollektion'],
  [/\bSleeved Booster\b/gi, 'Sleeved Booster'], [/\bMini Tin\b/gi, 'Mini-Tin'], [/\bBuild (&|and) Battle\b/gi, 'Build & Battle'],
];
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export function germanName(name: string, sets: SetPair[]): string {
  // Längsten passenden Setnamen zuerst, nur als ganzes Wort.
  const set = [...sets].sort((a, b) => b.en.length - a.en.length)
    .find((s) => s.en && s.de && s.en !== s.de && new RegExp(`(^|[^\\p{L}\\p{N}])${escape(s.en)}(?![\\p{L}\\p{N}])`, 'iu').test(name));
  let out = set ? name.replace(new RegExp(escape(set.en), 'i'), () => set.de) : name;
  for (const [re, de] of TERMS) out = out.replace(re, de);
  return out;
}
