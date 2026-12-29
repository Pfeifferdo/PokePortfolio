export type Kind = 'card' | 'sealed';

/** Verknüpfung zu einer Karte in TCGdex (für automatische Preise). */
export type CardLink = {
  tcgdexId: string;
  lang: 'de' | 'en' | 'ja';
  variantType?: string; // normal | holo | reverse | …
  foil?: string;
};

export type Item = {
  id: string;
  kind: Kind;
  name: string;
  setName: string;
  number: string;
  language: string;
  condition: string;
  variant: string;
  productType: string;
  image: string;
  notes: string;
  createdAt: string;
  link?: CardLink;
  cardmarketId?: number;
  cardmarketUrl?: string;
  autoPrice: boolean;
  /** Eigener Preis im Verhältnis zum Trend: angezeigt = Trend × refCents / baseCents. */
  adjust?: { on: boolean; refCents: number; baseCents: number };
  lastCheck?: { at: string; ok: boolean; message: string };
};

/** Alle Geldbeträge sind ganze Cent. unitCents = null: Kaufpreis unbekannt. */
export type Purchase = {
  id: string;
  itemId: string;
  date: string; // YYYY-MM-DD
  quantity: number;
  unitCents: number | null;
  shippingCents: number;
  feeCents: number;
  vendor: string;
  note: string;
  pulled?: boolean; // aus einem Pack gezogen: das Geld steckt in den Ausgaben
};

export type PriceSource = 'manual' | 'tcgdex' | 'cardmarket';

export type Snapshot = {
  id: string;
  itemId: string;
  date: string; // Preisdatum
  fetchedAt: string; // Erfassungs-/Abrufzeit
  unitCents: number;
  currency: 'EUR';
  source: PriceSource;
  ref: string; // z. B. "trend · Produkt 733794"
};

/** Geld ohne Bestand: Packs/Sonstiges ('expense') oder geöffnete Produkte ('opened'). */
export type Expense = {
  id: string;
  date: string;
  cents: number;
  note: string;
  kind: 'expense' | 'opened';
  quantity?: number;
  /** Nur bei 'opened': alles, was zum Rückgängigmachen nötig ist. */
  removed?: { item: Item; purchases: Purchase[]; snapshots: Snapshot[]; all?: boolean };
};

export type Data = { items: Item[]; purchases: Purchase[]; snapshots: Snapshot[]; expenses: Expense[] };
export type Deko = { itemIds: string[]; photos: string[] };

export type Metric = 'trend' | 'avg7' | 'avg30' | 'avg' | 'low';
export const METRIC_LABEL: Record<Metric, string> = {
  trend: 'Preistrend', avg7: '7-Tage-Schnitt', avg30: '30-Tage-Schnitt', avg: 'Durchschnitt', low: 'Niedrigster Preis',
};
export const SOURCE_LABEL: Record<PriceSource, string> = {
  manual: 'Manuell', tcgdex: 'Automatisch · Cardmarket via TCGdex', cardmarket: 'Cardmarket-Preisdatei',
};
