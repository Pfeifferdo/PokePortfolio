import { Activity, Archive, Plus, RefreshCw } from 'lucide-react';
import { history, packBalance, totals, type Position } from '../lib/calc';
import { dateDe, euro, signedEuro, today } from '../lib/format';
import type { Expense } from '../lib/types';
import { CardImg, Head, Row, tone } from './common';
import { ValueChart } from './Charts';

type Props = {
  list: Position[]; expenses: Expense[]; deko: string[]; onOpen: (id: string) => void; onAdd: () => void; onAll: () => void; onBackup: () => void;
  onRefresh: () => Promise<void>; refreshing: boolean; status: string; backupDue: boolean; unlisted: number;
};

export default function Home({ list, expenses, deko, onOpen, onAdd, onAll, onBackup, onRefresh, refreshing, status, backupDue, unlisted }: Props) {
  const t = totals(list, expenses);
  const packs = packBalance(list, expenses);
  const chart = history(list);
  const lastPrice = list.flatMap((p) => p.snapshots.map((s) => s.fetchedAt)).sort().at(-1);
  const recent = [...list].sort((a, b) => b.item.createdAt.localeCompare(a.item.createdAt)).slice(0, 4);
  const auto = list.some((p) => p.item.autoPrice && p.item.link);
  return (
    <main>
      <Head eyebrow="DEIN ÜBERBLICK" title="Portfolio" action={<button className="round" onClick={onAdd} aria-label="Hinzufügen"><Plus /></button>} />
      <section className={deko.length ? 'hero with-deko' : 'hero'}>
        {deko.length > 0 && <div className="deko" aria-hidden>{deko.map((src, i) => <CardImg key={i} src={src} fallback={null} />)}</div>}
        <span>MARKTWERT</span>
        <strong>{euro(t.valueCents)}</strong>
        <div className="hero-foot"><span>Gesamtbilanz</span><b className={tone(t.balanceCents)}>{signedEuro(t.balanceCents)}</b></div>
        <p>Marktwert minus alles, was du ausgegeben hast.
          {t.withoutValue > 0 && ` ${t.withoutValue} ohne Marktwert ${t.withoutValue === 1 ? 'zählt' : 'zählen'} noch mit 0 €.`}{t.withoutCost > 0 && ` ${t.withoutCost} mit unbekanntem Kaufpreis.`}</p>
      </section>
      <div className="stats">
        <article><small>Alles ausgegeben</small><b>{euro(t.spentCents)}</b>{t.expenseCents > 0 && <small>davon Packs & Geöffnetes {euro(t.expenseCents)}</small>}</article>
        <article><small>Positionen · Stück</small><b>{t.positions} · {t.units}</b></article>
      </div>

      {list.length > 0 && (
        <section className="panel packs">
          <h2>Werte & Packs</h2>
          <div><span>Wert aller Karten</span><b>{euro(packs.cardValueCents)}</b></div>
          <div><span>Wert Sealed</span><b>{euro(packs.sealedValueCents)}</b></div>
          {(packs.pulled > 0 || packs.spentCents > 0) && (
            <>
              <div className="sum"><span>Gezogene Karten ({packs.pulled})</span><b>{euro(packs.pulledValueCents)}</b></div>
              <div><span>Packs, Geöffnetes & Ausgaben</span><b>{signedEuro(-packs.spentCents)}</b></div>
              <div className="sum"><span>Packs-Bilanz</span><b className={tone(packs.balanceCents)}>{signedEuro(packs.balanceCents)}</b></div>
              {packs.unvalued > 0 && <small>{packs.unvalued} gezogene Karte(n) ohne Wert zählen noch nicht.</small>}
            </>
          )}
        </section>
      )}

      <div className="price-status">
        <small>{lastPrice ? `Letzter Preisstand erfasst am ${dateDe(today(new Date(lastPrice)))}` : 'Noch keine Preise erfasst'}{status && <><br />{status}</>}</small>
        {auto && <button className="text-button" disabled={refreshing} onClick={onRefresh}><RefreshCw size={14} /> {refreshing ? 'Läuft…' : 'Preise aktualisieren'}</button>}
      </div>

      {backupDue && <button className="notice full" onClick={onBackup}>Sichere deine Sammlung: Seit über 30 Tagen (oder noch nie) wurde kein Backup erstellt. →</button>}
      {unlisted > 0 && <button className="notice full" onClick={onBackup}>{unlisted === 1 ? '1 Position fehlt' : `${unlisted} Positionen fehlen`} in der täglichen Preisliste. Unter „Mehr“ die Kartenliste exportieren und auf GitHub hochladen. Nach dem nächsten Lauf verschwindet der Hinweis. →</button>}

      <section className="section">
        <div className="section-title"><h2>Wertentwicklung</h2></div>
        {chart.length > 1 ? <ValueChart data={chart} valueLabel="Marktwert" /> : <div className="empty"><Activity /><p>Das Diagramm erscheint, sobald Preisstände von zwei verschiedenen Tagen vorliegen.</p></div>}
      </section>

      <section className="section">
        <div className="section-title"><h2>Zuletzt hinzugefügt</h2>{list.length > 0 && <button className="text-button" onClick={onAll}>Alle anzeigen</button>}</div>
        {recent.map((p) => <Row key={p.item.id} p={p} onOpen={onOpen} />)}
        {!list.length && <div className="empty"><Archive /><b>Deine Sammlung wartet</b><p>Füge deine erste Karte oder dein erstes Produkt hinzu.</p><button className="primary" onClick={onAdd}><Plus size={16} /> Eintrag erstellen</button></div>}
      </section>
    </main>
  );
}
