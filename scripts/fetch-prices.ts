// Holt für jede Karte in data/watchlist.json den aktuellen Preis und ergänzt data/preise.json.
import { readFileSync, writeFileSync } from 'node:fs';
import { getCard, matchVariant, priceFrom } from '../src/lib/tcgdex.ts';
import { downloadGuide, guidePrice, type Guide } from '../src/lib/cardmarket.ts';
import { METRICS, watchKey, type Day, type PriceHistory, type Watch } from '../src/lib/sync.ts';

const list: Watch[] = JSON.parse(readFileSync('data/watchlist.json', 'utf8'));
if (!Array.isArray(list)) throw new Error('data/watchlist.json ist keine Liste.');
const history: PriceHistory = JSON.parse(readFileSync('data/preise.json', 'utf8'));
const today = new Date().toISOString().slice(0, 10);
let ok = 0, failed = 0;

// Sealed: aus der öffentlichen Cardmarket-Preisdatei.
let guide: Guide | null = null;
try {
  guide = await downloadGuide(new Set());
  console.log(`Cardmarket-Preisdatei vom ${guide.date}: ${guide.prices.size} Einträge.`);
} catch (e) {
  console.log(`Cardmarket-Preisdatei nicht geladen: ${(e as Error).message}`);
}

function record(w: Watch, date: string, cents: Day[1]) {
  const days = (history.cards[watchKey(w)] ??= []);
  const i = days.findIndex((d) => d[0] === date);
  if (i >= 0) days[i] = [date, cents];
  else if (JSON.stringify(days.at(-1)?.[1]) !== JSON.stringify(cents)) days.push([date, cents]);
  days.sort((a, b) => a[0].localeCompare(b[0]));
  ok++;
}

for (const w of list) {
  try {
    if (w.sealed) {
      if (!guide) throw new Error('keine Preisdatei');
      const cents: Day[1] = {};
      for (const m of METRICS) {
        const c = guidePrice(guide, w.cardmarketId, m);
        if (c) cents[m] = c;
      }
      if (Object.keys(cents).length) record(w, guide.date, cents);
      else console.log(`ohne Preis: ${watchKey(w)}`);
      continue;
    }
    const card = await getCard(w.tcgdexId, w.lang);
    const variant = matchVariant(card, w, w.cardmarketId);
    const cents: Day[1] = {};
    for (const m of METRICS) {
      const c = variant && priceFrom(variant.pricing, variant, m);
      if (c) cents[m] = c;
    }
    if (!variant || !Object.keys(cents).length) { console.log(`ohne Preis: ${watchKey(w)}`); continue; }
    const updated = String(variant.pricing.updated ?? '').slice(0, 10);
    record(w, /^\d{4}-\d{2}-\d{2}$/.test(updated) ? updated : today, cents);
  } catch (e) {
    failed++;
    console.log(`Fehler bei ${watchKey(w)}: ${(e as Error).message}`);
  }
}

if (ok) history.updated = new Date().toISOString();
writeFileSync('data/preise.json', JSON.stringify(history) + '\n');
console.log(`${list.length} Positionen, ${ok} mit Preis, ${failed} fehlgeschlagen.`);
if (failed && !ok) process.exit(1);
