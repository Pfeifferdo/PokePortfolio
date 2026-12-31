import { useDeferredValue, useEffect, useMemo, useState } from 'react';
import { ExternalLink, Search, Star } from 'lucide-react';
import { CHASE, SIGNALS, loadAnalyse, loadSeries, monthly, select, shortSet, sirPacks, type Analyse as Data, type Entry, type Filter, type SignalKey } from '../lib/analyse';
import { PULL_SOURCE } from '../data/pullraten';
import type { Position } from '../lib/calc';
import type { Data as Data_, Metric } from '../lib/types';
import { EMPTY, loadWishes, saveWishes, type Wishes } from '../lib/wishes';
import { dateDe, euro } from '../lib/format';
import { CurveChart, MarketChart } from './Charts';
import { Gaps } from './Gaps';
import { Grading } from './Grading';
import { Offer } from './Offer';
import { Wishlist } from './Wishlist';
import { CardImg, Head, Sheet, tone } from './common';

const image = (id: number) => `https://tcgplayer-cdn.tcgplayer.com/product/${id}_200w.jpg`;
const pct = (v: number | null) => (v === null ? '–' : `${v > 0 ? '+' : ''}${v.toLocaleString('de-DE')} %`);
const money = (usd: number, rate: number | null) => (rate ? euro(Math.round(usd * rate)) : `${(usd / 100).toLocaleString('de-DE', { minimumFractionDigits: 2 })} $`);
const START: Filter = { query: '', lang: 3, group: 'chase', set: 0, maxEuro: 0, signal: 'trend', sort: 'c3' };
// Bleibt beim Tabwechsel erhalten.
let remembered = START;
type Mode = 'search' | 'offer' | 'gaps' | 'wishes' | 'grading';
let lastMode: Mode = 'search';
const MODES: [Mode, string][] = [['search', 'Suche'], ['offer', 'Angebot'], ['gaps', 'Lücken'], ['wishes', 'Wünsche'], ['grading', 'Grading']];

function Item({ e, rate, onOpen }: { e: Entry; rate: number | null; onOpen: () => void }) {
  return (
    <button className="item-row" onClick={onOpen}>
      <div className="thumb"><CardImg src={image(e.id)} fallback={<span aria-hidden>{e.sealed ? '▣' : '✦'}</span>} /></div>
      <span className="item-info">
        <b>{e.name}</b>
        <small>{shortSet(e.setName)}</small>
        <small>{e.sealed ? 'Sealed' : e.kind}{e.thin ? ' · selten gehandelt' : ''}</small>
      </span>
      <span className="item-value">
        <b>{money(e.now, rate)}</b>
        <small className={tone(e.c3)}>3 M: {pct(e.c3)}</small>
        <small>Hoch: {pct(e.drop)}</small>
      </span>
    </button>
  );
}

function Product({ data, e, onClose, onOpen, marked, onMark }: { data: Data; e: Entry; onClose: () => void; onOpen: (e: Entry) => void; marked: boolean; onMark: () => void }) {
  const [series, setSeries] = useState<Awaited<ReturnType<typeof loadSeries>> | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let live = true;
    setSeries(null); setFailed(false);
    loadSeries(data, e).then((s) => { if (live) setSeries(s); }, () => { if (live) setFailed(true); });
    return () => { live = false; };
  }, [data, e]);

  // Nur vergleichen, wenn dieses Produkt selbst einen Monat-1-Preis hat – sonst vergliche man alte mit neuen Sets.
  const curve = series?.months.size && e.lang === 3 ? data.curves[e.kind] : undefined;
  const curveRows = curve?.map(([month, value]) => ({ month, typical: value, own: series?.months.get(month) })) ?? [];
  const age = Math.max(1, ...(series?.months.keys() ?? []));
  const now = curve?.find(([m]) => m === age) ?? curve?.at(-1);
  const later = curve?.find(([m]) => m === age + 6);
  const peers = data.entries.filter((x) => x.set === e.set && x.kind === e.kind && x.id !== e.id).sort((a, b) => b.now - a.now);
  const pokemon = e.name.split(/ - | \(/)[0];
  const others = e.sealed ? [] : data.entries.filter((x) => !x.sealed && x.set !== e.set && x.lang === e.lang && x.name.split(/ - | \(/)[0] === pokemon).sort((a, b) => b.now - a.now).slice(0, 5);
  const packs = e.kind === 'Special Illustration Rare' && e.lang === 3 ? sirPacks(e.setName) : null;
  const sirs = data.entries.filter((x) => x.set === e.set && x.kind === e.kind).length;
  const query = `${pokemon} ${e.number.split('/')[0]}`.trim();
  const us = series?.points.flatMap((p) => (p.rate ? [{ date: p.date, us: Math.round(p.usd * p.rate) }] : [])) ?? [];

  return (
    <Sheet title={e.name} onClose={onClose}>
      <div className="analyse-hero"><CardImg src={image(e.id)} fallback={<span aria-hidden>✦</span>} /></div>
      <p className="muted">{shortSet(e.setName)} · {e.sealed ? 'Sealed' : e.kind}{e.number && ` · Nr. ${e.number}`} · {e.lang === 85 ? 'japanisch' : 'englisch'}</p>
      <div className="detail-grid">
        <div><small>US-Markt</small><b>{money(e.now, data.rate)}</b></div>
        <div><small>Zum Höchststand</small><b>{pct(e.drop)}</b></div>
        <div><small>Alter</small><b>{e.months} Mon.</b></div>
        <div><small>1 Monat</small><b className={tone(e.c1)}>{pct(e.c1)}</b></div>
        <div><small>3 Monate</small><b className={tone(e.c3)}>{pct(e.c3)}</b></div>
        <div><small>12 Monate</small><b className={tone(e.c12)}>{pct(e.c12)}</b></div>
      </div>
      {!!e.thin && <p className="notice">Wird selten gehandelt: Preise und Veränderungen sind wenig verlässlich, Signale werden nicht angewendet.</p>}
      <button className={`${marked ? 'primary' : 'secondary'} full`} aria-pressed={marked} onClick={onMark}><Star size={16} /> {marked ? 'Auf der Merkliste' : 'Merken'}</button>

      <section className="panel">
        <h2>Preisverlauf</h2>
        {failed ? <p className="error">Verlauf konnte nicht geladen werden.</p> : !series ? <p className="muted">Lädt…</p> : us.length ? <MarketChart rows={us} /> : <p className="muted">Kein Verlauf in Euro verfügbar.</p>}
      </section>

      {curve && <section className="panel">
        <h2>Vergleich mit anderen Sets</h2>
        <CurveChart rows={curveRows} />
        {now && <p className="muted">{e.sealed ? `${e.kind}` : `Karten der Art „${e.kind}“`} lagen in Monat {now[0]} im Median bei <b>{now[1]} %</b> ihres Preises aus Monat 1 ({now[2]} Produkte, {now[3]} Sets).
          {later && ` Sechs Monate später: ${later[1]} % (${later[3]} Sets).`}{series?.months.get(now[0]) !== undefined && ` Dieses Produkt: ${series.months.get(now[0])} %.`}</p>}
        <p className="muted">Spätere Monate stammen nur von älteren Sets und sind deshalb unsicherer.</p>
      </section>}

      {series && !curve && <p className="muted">Kein Setvergleich: Dafür braucht es ein englisches Produkt, dessen erste Wochen in den Daten liegen (Erscheinen ab 2024).</p>}

      {packs && <section className="panel">
        <h2>Ziehchance</h2>
        <p className="muted">Irgendeine Special Illustration Rare: etwa 1 in {packs} Boostern. Diese Karte bei {sirs} erfassten: grob 1 in {(packs * sirs).toLocaleString('de-DE')} (falls alle gleich häufig sind). <a href={PULL_SOURCE} target="_blank" rel="noreferrer">Quelle (Stichproben, nicht offiziell)</a></p>
      </section>}

      <section className="panel">
        <h2>Angebote suchen</h2>
        <a className="secondary full" href={`https://www.cardmarket.com/de/Pokemon/Products/Search?searchString=${encodeURIComponent(pokemon)}`} target="_blank" rel="noreferrer"><ExternalLink size={16} /> Cardmarket</a>
        <a className="secondary full" href={`https://www.ebay.de/sch/i.html?_nkw=${encodeURIComponent(`pokemon ${query}`)}`} target="_blank" rel="noreferrer"><ExternalLink size={16} /> eBay</a>
        <a className="secondary full" href={`https://www.kleinanzeigen.de/s-${encodeURIComponent(`pokemon ${pokemon}`.toLowerCase().replace(/\s+/g, '-'))}/k0`} target="_blank" rel="noreferrer"><ExternalLink size={16} /> Kleinanzeigen</a>
        <p className="muted">Cardmarket und Kleinanzeigen führen oft deutsche Namen – dort gegebenenfalls anpassen.</p>
      </section>

      {peers.length > 0 && <><h2>Im selben Set</h2>{peers.slice(0, 6).map((x) => <Item key={x.id} e={x} rate={data.rate} onOpen={() => onOpen(x)} />)}</>}
      {others.length > 0 && <><h2>{pokemon} in anderen Sets</h2>{others.map((x) => <Item key={x.id} e={x} rate={data.rate} onOpen={() => onOpen(x)} />)}</>}
    </Sheet>
  );
}

export function Analyse({ list, data: collection, metric, onChanged }: { list: Position[]; data: Data_; metric: Metric; onChanged: () => Promise<void> }) {
  const [mode, setMode] = useState<Mode>(lastMode);
  const [wishes, setWishes] = useState<Wishes>(EMPTY);
  const [ready, setReady] = useState(false);
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [filter, setFilter] = useState<Filter>(remembered);
  const [shown, setShown] = useState(40);
  const [open, setOpen] = useState<Entry | null>(null);
  const merk = useMemo(() => new Set(wishes.merkliste), [wishes.merkliste]);
  const deferred = useDeferredValue(filter);
  const change = (patch: Partial<Filter>) => { remembered = { ...filter, ...patch }; setFilter(remembered); setShown(40); };

  useEffect(() => { loadWishes().then((w) => { setWishes(w); setReady(true); }); }, []);
  // Erst speichern, wenn geladen ist – sonst würde eine leere Liste die vorhandene überschreiben.
  const changeWishes = (w: Wishes) => { if (!ready) return; setWishes(w); saveWishes(w); };
  useEffect(() => {
    setError(false);
    loadAnalyse().then(setData, () => setError(true));
  }, [attempt]);

  const found = useMemo(() => (data ? select(data, deferred, merk) : []), [data, deferred, merk]);
  const sets = useMemo(() => data?.index.sets.filter((s) => s[1] === filter.lang).sort((a, b) => b[3].localeCompare(a[3])) ?? [], [data, filter.lang]);
  const mark = (id: number) => {
    changeWishes({ ...wishes, merkliste: merk.has(id) ? wishes.merkliste.filter((x) => x !== id) : [...wishes.merkliste, id] });
  };

  const signal = filter.signal && filter.signal !== 'merk' ? filter.signal : null;
  const test = signal && data ? data.backtest.signals[signal] : null;
  const all = data?.backtest.signals.alle;

  return (
    <main>
      <Head eyebrow="Kaufideen aus Preisdaten" title="Analyse" />
      <div className="segmented five">{MODES.map(([m, label]) => <button key={m} className={mode === m ? 'active' : ''} aria-pressed={mode === m} onClick={() => { lastMode = m; setMode(m); }}>{label}</button>)}</div>
      {mode === 'offer' && <Offer data={collection} metric={metric} onChanged={onChanged} />}
      {mode === 'gaps' && ready && <Gaps list={list} wishes={wishes} onWishes={changeWishes} />}
      {mode === 'wishes' && ready && <Wishlist wishes={wishes} onWishes={changeWishes} />}
      {mode === 'grading' && <Grading />}
      {mode === 'search' && <>
      {error && <><p className="error" role="alert">Die Analysedaten konnten nicht geladen werden. Bist du online?</p><button className="secondary full" onClick={() => setAttempt(attempt + 1)}>Erneut versuchen</button></>}
      {!data && !error && <p className="muted">Daten werden geladen…</p>}
      {data && <>
        <div className="searchbox">
          <Search />
          <input type="search" value={filter.query} placeholder="z. B. Karpador, Glurak 151" aria-label="Suchen" onChange={(ev) => change({ query: ev.target.value, ...(ev.target.value && !filter.query ? { signal: '' as const, group: '', sort: 'teuer' } : {}) })} />
        </div>
        <div className="chips">
          {([['', 'Alle'], ['trend', SIGNALS.trend.label], ['boden', SIGNALS.boden.label], ['rutsch', SIGNALS.rutsch.label]] as [SignalKey, string][]).map(([key, label]) =>
            <button key={key} className={filter.signal === key ? 'primary' : 'secondary'} aria-pressed={filter.signal === key} onClick={() => change({ signal: key })}>{label}</button>)}
        </div>
        <div className="filters">
          <select aria-label="Art" value={filter.group} onChange={(ev) => change({ group: ev.target.value })}>
            <option value="">Karten und Sealed</option><option value="chase">Sammlerkarten (IR, SIR, Gold …)</option><option value="karten">Alle Karten</option><option value="sealed">Sealed</option>
            {[...CHASE.slice(0, 4), 'Booster Box', 'Elite Trainer Box', 'Booster Bundle'].map((k) => <option key={k}>{k}</option>)}
          </select>
          <select aria-label="Sprache" value={filter.lang} onChange={(ev) => change({ lang: Number(ev.target.value) as 3 | 85, set: 0 })}>
            <option value={3}>Englisch</option><option value={85}>Japanisch</option>
          </select>
          <select aria-label="Set" value={filter.set} onChange={(ev) => change({ set: Number(ev.target.value) })}>
            <option value={0}>Alle Sets</option>{sets.map((s) => <option key={s[0]} value={s[0]}>{shortSet(s[2])}</option>)}
          </select>
          <select aria-label="Höchstpreis" value={filter.maxEuro} onChange={(ev) => change({ maxEuro: Number(ev.target.value) })}>
            <option value={0}>Jeder Preis</option>{[10, 25, 50, 100, 200, 500].map((v) => <option key={v} value={v}>bis {v} €</option>)}
          </select>
          <select aria-label="Sortierung" value={filter.sort} onChange={(ev) => change({ sort: ev.target.value })}>
            <option value="c3">Stärkste 3 Monate</option><option value="c1">Stärkster Monat</option><option value="c12">Stärkstes Jahr</option><option value="drop">Weit unter Höchststand</option><option value="teuer">Teuerste zuerst</option><option value="billig">Günstigste zuerst</option>
          </select>
        </div>

        {signal && <section className="panel">
          <p className="muted"><b>{SIGNALS[signal].label}:</b> {SIGNALS[signal].text}.</p>
          {test && all && <table className="backtest">
            <thead><tr><th>6 Monate später</th><th>Signal</th><th>Alle</th></tr></thead>
            <tbody>{(['karten', 'sealed'] as const).flatMap((g) => test[g] && all[g] ? [
              <tr key={`${g}m`}><td>{g === 'karten' ? 'Karten' : 'Sealed'}: Median</td><td>{pct(test[g]!.median)}</td><td>{pct(all[g]!.median)}</td></tr>,
              <tr key={`${g}p`}><td>über +{data.backtest.costs} %</td><td>{test[g]!.plus} %</td><td>{all[g]!.plus} %</td></tr>,
            ] : [])}</tbody>
          </table>}
          <p className="muted">Rückvergleich {dateDe(data.backtest.von)} bis {dateDe(data.backtest.bis)}, englisch, US-Preise. Überwiegend ein steigender Markt – keine Zusage für die Zukunft.</p>
        </section>}

        <p className="muted">{found.length.toLocaleString('de-DE')} Treffer · Stand {dateDe(data.stand)} · US-Marktpreise{data.rate ? ' in Euro' : ''}</p>
        {found.slice(0, shown).map((e) => <Item key={e.id} e={e} rate={data.rate} onOpen={() => setOpen(e)} />)}
        {found.length > shown && <button className="secondary full" onClick={() => setShown(shown + 40)}>Mehr anzeigen</button>}
        {!found.length && <p className="muted">Keine Treffer. Lockere die Filter. Produkte unter etwa 3 $ sind nicht erfasst.</p>}
      </>}
      </>}
      {data && open && <Product key={open.id} data={data} e={open} onClose={() => setOpen(null)} onOpen={setOpen} marked={merk.has(open.id)} onMark={() => mark(open.id)} />}
    </main>
  );
}
