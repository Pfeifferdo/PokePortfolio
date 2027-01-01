import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Analyse } from './ui/Analyse';
import { Archive, LayoutDashboard, Plus, TrendingUp, Settings as Gear, WifiOff } from 'lucide-react';
import { positions } from './lib/calc';
import { getMeta, loadAll, setMeta, write } from './lib/db';
import { cardmarketFileProvider, refreshPrices, reportText, tcgdexProvider } from './lib/prices';
import { downloadGuide, type Guide, type Product } from './lib/cardmarket';
import type { SetPair } from './lib/german';
import { setPairs as loadSetPairs } from './lib/tcgdex';
import { METRIC_LABEL, type Data, type Deko, type Metric } from './lib/types';
import { backfill, missingInHistory, parseHistory, type PriceHistory } from './lib/sync';
import { today } from './lib/format';
import Home from './ui/Home';
import Collection, { NO_FILTERS } from './ui/Collection';
import Add from './ui/Add';
import Settings from './ui/Settings';
import Detail from './ui/Detail';

type Tab = 'home' | 'collection' | 'add' | 'analyse' | 'settings';
const DAY = 86_400_000;

export default function App() {
  const [data, setData] = useState<Data | null>(null);
  const [fatal, setFatal] = useState('');
  const [tab, setTab] = useState<Tab>('home');
  const [openId, setOpenId] = useState('');
  const [filters, setFilters] = useState(NO_FILTERS);
  const [metric, setMetric] = useState<Metric>('trend');
  const [guide, setGuide] = useState<Guide | null>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const [lastBackup, setLastBackup] = useState('');
  const [online, setOnline] = useState(navigator.onLine);
  const [deko, setDeko] = useState<Deko>({ itemIds: [], photos: [] });
  const [pairs, setPairs] = useState<SetPair[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const [status, setStatus] = useState('');
  const running = useRef(false);

  const reload = useCallback(async () => setData(await loadAll()), []);

  const [daily, setDaily] = useState<PriceHistory | null>(null);

  /** Die auf GitHub gesammelten Tage nachtragen. Fehlt die Datei (offline, anderer Anbieter), passiert nichts. */
  const sync = useCallback(async (m: Metric) => {
    try {
      const r = await fetch('./preise.json', { cache: 'no-store' });
      const h = r.ok ? parseHistory(await r.json()) : null;
      if (!h) return;
      setDaily(h);
      const snapshots = backfill(await loadAll(), h, m, METRIC_LABEL[m]);
      if (!snapshots.length) return;
      await write({ snapshots });
      await reload();
    } catch { /* beim nächsten Öffnen erneut */ }
  }, [reload]);

  /** Sealed-Preise: Cardmarket-Preisdatei höchstens einmal am Tag holen und auf die Positionen anwenden. */
  const sealedBusy = useRef(false);
  const sealed = useCallback(async (m: Metric, forAdd = false) => {
    if (sealedBusy.current) return;
    sealedBusy.current = true;
    try {
      const all = await loadAll();
      const wanted = (i: Data['items'][number]) => i.autoPrice && !i.link && !!i.cardmarketId;
      if (!forAdd && !all.items.some(wanted)) return; // ohne Sealed keinen Download
      let g = (await getMeta<Guide>('guide')) ?? null;
      if (navigator.onLine && (Date.now() - Number(localStorage.getItem('guideAt') ?? 0) > DAY / 2)) {
        try {
          localStorage.setItem('guideAt', String(Date.now())); // auch ein Fehlschlag zählt, sonst neuer Versuch bei jedem Öffnen
          const products = (await getMeta<Product[]>('products')) ?? [];
          g = await downloadGuide(new Set(products.length ? [...products.map((p) => p.id), ...all.items.flatMap((i) => i.cardmarketId ?? [])] : []));
          await setMeta('guide', g);
          setGuide(g);
        } catch { /* gespeicherte Preisdatei weiter nutzen */ }
      }
      if (!g) return;
      const now = await loadAll();
      const report = await refreshPrices({ ...now, items: now.items.filter(wanted) }, cardmarketFileProvider(g), m);
      if (!report.data.items.length) return;
      await write(report.data);
      await reload();
    } finally { sealedBusy.current = false; }
  }, [reload]);

  const refresh = useCallback(async (onlyDue: boolean, m: Metric) => {
    if (running.current) return;
    if (!navigator.onLine) { if (!onlyDue) setStatus('Offline – es wurden keine Preise abgerufen.'); return; }
    running.current = true;
    try {
      const all = await loadAll();
      const due = onlyDue ? { ...all, items: all.items.filter((i) => !i.lastCheck || Date.now() - Date.parse(i.lastCheck.at) > DAY) } : all;
      if (!due.items.some((i) => i.autoPrice && tcgdexProvider.supports(i))) return;
      setRefreshing(true);
      const report = await refreshPrices(due, tcgdexProvider, m, (d, t) => setStatus(`Preise werden abgerufen… ${d}/${t}`));
      // Während des Abrufs gelöschte oder geänderte Positionen nicht zurückschreiben.
      const now = await loadAll();
      const current = new Map(now.items.map((i) => [i.id, i]));
      const stillAuto = (id: string) => current.get(id)?.autoPrice === true;
      await write({
        items: report.data.items.filter((i) => current.has(i.id)).map((i) => ({ ...current.get(i.id)!, lastCheck: i.lastCheck })),
        snapshots: report.data.snapshots.filter((s) => stillAuto(s.itemId)),
      });
      await reload();
      setStatus(`Preisabruf: ${reportText(report)}`);
    } catch (e) {
      setStatus(`Preisabruf fehlgeschlagen: ${(e as Error).message}`);
    } finally {
      running.current = false;
      setRefreshing(false);
    }
  }, [reload]);

  useEffect(() => {
    (async () => {
      try {
        await reload();
        const m = (await getMeta<Metric>('metric')) ?? 'trend';
        setMetric(m);
        setGuide((await getMeta<Guide>('guide')) ?? null);
        setProducts((await getMeta<Product[]>('products')) ?? []);
        setLastBackup((await getMeta<string>('lastBackup')) ?? '');
        setDeko((await getMeta<Deko>('deko')) ?? { itemIds: [], photos: [] });
        navigator.storage?.persist?.().catch(() => {});
        setPairs((await getMeta<SetPair[]>('setPairs')) ?? []);
        loadSetPairs().then((p) => { setPairs(p); setMeta('setPairs', p); }).catch(() => {});
        sync(m).then(() => sealed(m)).then(() => refresh(true, m));
      } catch (e) {
        setFatal(`Der lokale Speicher konnte nicht geöffnet werden (${(e as Error).message}). Privates Surfen beenden oder die App neu laden.`);
      }
    })();
    const update = () => setOnline(navigator.onLine);
    addEventListener('online', update);
    addEventListener('offline', update);
    const visible = () => { if (document.visibilityState === 'visible') getMeta<Metric>('metric').then((m) => sync(m ?? 'trend').then(() => sealed(m ?? 'trend'))); };
    document.addEventListener('visibilitychange', visible);
    return () => { document.removeEventListener('visibilitychange', visible); removeEventListener('online', update); removeEventListener('offline', update); };
  }, [reload, refresh, sync, sealed]);

  const list = useMemo(() => (data ? positions(data) : []), [data]);
  const open = list.find((p) => p.item.id === openId);
  const go = (t: Tab) => { setTab(t); setOpenId(''); scrollTo(0, 0); };
  const dekoImages = [...deko.photos, ...deko.itemIds.map((id) => data?.items.find((i) => i.id === id)?.image ?? '')].filter(Boolean).slice(0, 3);
  const backupDue = list.length > 0 && (!lastBackup || Date.now() - Date.parse(lastBackup) > 30 * DAY);
  const manualRefresh = () => refresh(false, metric);

  if (fatal) return <div className="app"><main><p className="error">{fatal}</p></main></div>;
  if (!data) return <div className="app"><main><p className="muted">Sammlung wird geladen…</p></main></div>;

  const nav: [Tab, string, typeof Plus][] = [['home', 'Übersicht', LayoutDashboard], ['collection', 'Sammlung', Archive], ['add', 'Hinzufügen', Plus], ['analyse', 'Analyse', TrendingUp], ['settings', 'Mehr', Gear]];
  return (
    <div className="app">
      <div className="ambience" aria-hidden><i /><i /><b /></div>
      <div className="statusbar" aria-hidden />
      {!online && <p className="offline" role="status"><WifiOff size={12} /> Offline</p>}
      {tab === 'home' && <Home list={list} expenses={data.expenses} deko={dekoImages} onOpen={setOpenId} onAdd={() => go('add')} onAll={() => go('collection')} onBackup={() => go('settings')} onRefresh={manualRefresh} refreshing={refreshing} status={status} backupDue={backupDue} unlisted={daily ? missingInHistory(data.items, daily) : 0} />}
      {tab === 'collection' && <Collection list={list} onOpen={setOpenId} filters={filters} setFilters={setFilters} />}
      {tab === 'add' && <Add data={data} setPairs={pairs} metric={metric} guide={guide} products={products} onProducts={setProducts} onSealed={() => sealed(metric, true)} onExpense={async () => { await reload(); go('home'); }} onSaved={async (id) => { await reload(); go('collection'); setOpenId(id); sealed(metric); }} />}
      {tab === 'analyse' && <Analyse list={list} data={data} metric={metric} onChanged={reload} />}
      {tab === 'settings' && <Settings data={data} list={list} metric={metric} guide={guide} products={products} lastBackup={lastBackup}
        onMetric={(m) => { setMetric(m); setMeta('metric', m); }} onGuide={setGuide} onProducts={setProducts}
        daily={daily} deko={deko} onDeko={(d) => { setDeko(d); setMeta('deko', d); }}
        onBackedUp={() => { setLastBackup(today()); setMeta('lastBackup', today()); }} onChanged={reload} />}
      <nav className="nav">
        {nav.map(([t, label, Icon]) => <button key={t} className={tab === t ? 'active' : ''} onClick={() => go(t)}><Icon /><small>{label}</small></button>)}
      </nav>
      {open && <Detail key={open.item.id} p={open} data={data} setPairs={pairs} onClose={() => setOpenId('')} onChanged={reload} onRefresh={manualRefresh} refreshing={refreshing} />}
    </div>
  );
}
