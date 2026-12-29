import { useState } from 'react';
import { Search } from 'lucide-react';
import type { Position } from '../lib/calc';
import { Head, Row } from './common';

const SORTS: Record<string, [string, (a: Position, b: Position) => number]> = {
  recent: ['Neueste', (a, b) => b.lastPurchase.localeCompare(a.lastPurchase)],
  name: ['Name', (a, b) => a.item.name.localeCompare(b.item.name, 'de')],
  cost: ['Kaufpreis', (a, b) => b.investedCents - a.investedCents],
  value: ['Marktwert', (a, b) => (b.valueCents ?? -1) - (a.valueCents ?? -1)],
  profit: ['Gewinn/Verlust', (a, b) => (b.profitCents ?? -Infinity) - (a.profitCents ?? -Infinity)],
};
const uniq = (v: string[]) => [...new Set(v.filter(Boolean))].sort((a, b) => a.localeCompare(b, 'de'));

export type Filters = { q: string; kind: string; setName: string; language: string; condition: string; value: string; sort: string };
export const NO_FILTERS: Filters = { q: '', kind: '', setName: '', language: '', condition: '', value: '', sort: 'recent' };

export default function Collection({ list, onOpen, filters: f, setFilters }: { list: Position[]; onOpen: (id: string) => void; filters: Filters; setFilters: (f: Filters) => void }) {
  const [more, setMore] = useState(false);
  const set = (k: keyof Filters) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setFilters({ ...f, [k]: e.target.value });
  const q = f.q.trim().toLowerCase();
  const shown = list.filter((p) => {
    const i = p.item;
    return (!q || `${i.name} ${i.setName} ${i.number}`.toLowerCase().includes(q)) &&
      (!f.kind || i.kind === f.kind) && (!f.setName || i.setName === f.setName) &&
      (!f.language || i.language === f.language) && (!f.condition || i.condition === f.condition) &&
      (!f.value || (f.value === 'none' ? p.valueCents === null : (p.valueCents ?? -1) >= Number(f.value) * 100));
  }).sort(SORTS[f.sort][1]);
  const active = [f.setName, f.language, f.condition, f.value].filter(Boolean).length;
  const select = (label: string, k: keyof Filters, all: string, options: [string, string][]) => (
    <select aria-label={label} value={f[k]} onChange={set(k)}><option value="">{all}</option>{options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
  );
  const same = (v: string[]) => v.map((x): [string, string] => [x, x]);
  return (
    <main>
      <Head eyebrow="DEIN BESITZ" title="Sammlung" />
      <div className="searchbox"><Search /><input type="search" placeholder="Name, Set oder Nummer" value={f.q} onChange={set('q')} /></div>
      <div className="filters">
        {select('Produkttyp', 'kind', 'Alle Typen', [['card', 'Karten'], ['sealed', 'Sealed']])}
        <select aria-label="Sortierung" value={f.sort} onChange={set('sort')}>{Object.entries(SORTS).map(([k, [l]]) => <option key={k} value={k}>↓ {l}</option>)}</select>
        <button className="secondary" onClick={() => setMore(!more)}>Filter{active ? ` (${active})` : ''}</button>
      </div>
      {more && (
        <div className="filters">
          {select('Set', 'setName', 'Alle Sets', same(uniq(list.map((p) => p.item.setName))))}
          {select('Sprache', 'language', 'Alle Sprachen', same(uniq(list.map((p) => p.item.language))))}
          {select('Zustand', 'condition', 'Alle Zustände', same(uniq(list.map((p) => p.item.condition))))}
          {select('Wert', 'value', 'Jeder Wert', [['10', 'ab 10 €'], ['50', 'ab 50 €'], ['100', 'ab 100 €'], ['none', 'ohne Marktwert']])}
        </div>
      )}
      {shown.map((p) => <Row key={p.item.id} p={p} onOpen={onOpen} />)}
      {!shown.length && <div className="empty"><p>{list.length ? 'Kein Eintrag passt zu Suche und Filtern.' : 'Noch keine Einträge vorhanden.'}</p>{list.length > 0 && <button className="secondary" onClick={() => setFilters(NO_FILTERS)}>Zurücksetzen</button>}</div>}
    </main>
  );
}
