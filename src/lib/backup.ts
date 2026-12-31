import { validCardmarketUrl } from './links';
import type { Data, Deko, Item, Purchase, Snapshot } from './types';

export const BACKUP_VERSION = 3;

export const makeBackup = (d: Data, deko?: Deko, wishes?: object) => ({
  format: 'pokeportfolio-backup', version: BACKUP_VERSION, exportedAt: new Date().toISOString(), ...d, ...(deko ? { deko } : {}), ...(wishes ? { wishes } : {}),
});

export function parseDeko(text: string): Deko | null {
  const d = JSON.parse(text)?.deko;
  const strings = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string').slice(0, 3) : []);
  return d ? { itemIds: strings(d.itemIds), photos: strings(d.photos).filter((p) => p.startsWith('data:image/')) } : null;
}

const str = (v: unknown, fallback = '') => (typeof v === 'string' ? v : fallback);
const isDate = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v));
const isCents = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= 0;
const euroToCents = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.round(v * 100) : null);

/** Daten des Prototyps (Euro, Menge an der Position) in das neue Modell überführen. */
export function migrateV1(old: any): Data {
  const items: Item[] = [];
  const purchases: Purchase[] = [];
  const rawPurchases: any[] = old.purchases ?? [];
  for (const i of old.items ?? []) {
    const sealed = i.kind === 'Versiegeltes Produkt' || i.kind === 'sealed';
    const created = str(i.createdAt, new Date().toISOString());
    items.push({
      id: i.id, kind: sealed ? 'sealed' : 'card', name: str(i.name), setName: str(i.setName), number: str(i.number),
      language: str(i.language, 'Deutsch'), condition: sealed ? 'Sealed' : str(i.condition, 'Near Mint'),
      variant: '', productType: sealed ? 'Anderes' : '', image: str(i.image), notes: str(i.notes),
      createdAt: created, autoPrice: false,
    });
    const own = rawPurchases.filter((p) => p.itemId === i.id);
    let bought = 0;
    for (const p of own) {
      const quantity = Math.max(1, Math.floor(Number(p.quantity) || 1));
      bought += quantity;
      purchases.push({
        id: p.id, itemId: i.id, date: isDate(p.date) ? p.date : created.slice(0, 10), quantity,
        unitCents: euroToCents(p.unitCost), shippingCents: 0, feeCents: 0, vendor: str(p.vendor), note: '',
      });
    }
    const missing = Math.floor(Number(i.quantity) || 0) - bought;
    if (missing > 0) {
      purchases.push({
        id: `${i.id}-bestand`, itemId: i.id, date: created.slice(0, 10), quantity: missing,
        unitCents: null, shippingCents: 0, feeCents: 0, vendor: '', note: 'Aus Version 1 übernommen (ohne Kaufpreis)',
      });
    }
  }
  const ids = new Set(items.map((i) => i.id));
  const snapshots: Snapshot[] = [];
  for (const s of old.snapshots ?? []) {
    const unitCents = euroToCents(s.unitValue);
    if (!ids.has(s.itemId) || unitCents === null || !isDate(s.date)) continue;
    snapshots.push({ id: s.id, itemId: s.itemId, date: s.date, fetchedAt: `${s.date}T12:00:00.000Z`, unitCents, currency: 'EUR', source: 'manual', ref: '' });
  }
  return { items, purchases, snapshots, expenses: [] };
}

function fail(msg: string): never {
  throw new Error(msg);
}

/** Prüft die komplette Datei, BEVOR irgendetwas gespeichert wird. */
export function parseBackup(text: string): Data {
  let raw: any;
  try { raw = JSON.parse(text); } catch { fail('Die Datei ist kein gültiges JSON.'); }
  if (raw?.format !== 'pokeportfolio-backup') fail('Das ist keine PokéPortfolio-Backup-Datei.');
  if (!Number.isInteger(raw.version) || raw.version < 1) fail('Unbekannte Backup-Version.');
  if (raw.version > BACKUP_VERSION) fail('Das Backup stammt aus einer neueren App-Version. Bitte zuerst die App aktualisieren.');
  for (const k of ['items', 'purchases', 'snapshots']) {
    if (!Array.isArray(raw[k]) || raw[k].some((x: any) => !x || typeof x.id !== 'string' || !x.id)) fail(`Abschnitt „${k}“ fehlt oder ist beschädigt.`);
  }
  if (raw.version === 1) raw = migrateV1(raw);
  if (raw.version >= 3 && (!Array.isArray(raw.expenses) || raw.expenses.some((x: any) => !x || typeof x.id !== 'string' || !x.id))) fail('Abschnitt „expenses“ fehlt oder ist beschädigt.');
  const data: Data = { items: raw.items, purchases: raw.purchases, snapshots: raw.snapshots, expenses: raw.expenses ?? [] };
  data.expenses.forEach((e, n) => {
    if (!isDate(e.date) || !isCents(e.cents) || !['expense', 'opened'].includes(e.kind)) fail(`Ausgabe ${n + 1} ist fehlerhaft.`);
    e.note = str(e.note);
    const r = e.removed;
    if (r && (!r.item?.id || !Array.isArray(r.purchases) || !Array.isArray(r.snapshots))) fail(`Ausgabe ${n + 1} ist beschädigt.`);
  });

  const ids = new Set<string>();
  data.items = data.items.map((i: any, n) => {
    if (!str(i.name).trim() || (i.kind !== 'card' && i.kind !== 'sealed')) fail(`Position ${n + 1}: Name oder Art fehlt.`);
    ids.add(i.id);
    return {
      id: i.id, kind: i.kind, name: i.name, setName: str(i.setName), number: str(i.number), language: str(i.language),
      condition: str(i.condition).replace('Versiegelt', 'Sealed'), variant: str(i.variant), productType: str(i.productType), image: str(i.image),
      notes: str(i.notes), createdAt: str(i.createdAt, new Date().toISOString()), autoPrice: i.autoPrice === true,
      link: typeof i.link?.tcgdexId === 'string' ? i.link : undefined,
      cardmarketId: Number.isInteger(i.cardmarketId) ? i.cardmarketId : undefined,
      cardmarketUrl: validCardmarketUrl(str(i.cardmarketUrl)) || undefined,
      lastCheck: typeof i.lastCheck?.at === 'string' ? i.lastCheck : undefined,
      adjust: isCents(i.adjust?.refCents) && isCents(i.adjust?.baseCents) && i.adjust.baseCents > 0
        ? { on: i.adjust.on === true, refCents: i.adjust.refCents, baseCents: i.adjust.baseCents } : undefined,
    };
  });
  data.purchases.forEach((p, n) => {
    const ok = ids.has(p.itemId) && isDate(p.date) && Number.isInteger(p.quantity) && p.quantity >= 1 &&
      (p.unitCents === null || isCents(p.unitCents)) && isCents(p.shippingCents) && isCents(p.feeCents);
    if (!ok) fail(`Kauf ${n + 1} ist fehlerhaft oder gehört zu keiner Position.`);
    p.vendor = str(p.vendor); p.note = str(p.note);
  });
  data.snapshots.forEach((s, n) => {
    const ok = ids.has(s.itemId) && isDate(s.date) && isCents(s.unitCents) && ['manual', 'tcgdex', 'cardmarket'].includes(s.source);
    if (!ok) fail(`Preisstand ${n + 1} ist fehlerhaft oder gehört zu keiner Position.`);
    s.fetchedAt = str(s.fetchedAt, `${s.date}T12:00:00.000Z`); s.ref = str(s.ref); s.currency = 'EUR';
  });
  return data;
}
