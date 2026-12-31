import { useState, useEffect } from 'react';
import { Download, FileUp, History, Trash2, Undo2, Upload, X } from 'lucide-react';
import { makeBackup, parseBackup, parseDeko } from '../lib/backup';
import { loadWishes, mergeWishes, parseWishes, saveWishes, type Wishes } from '../lib/wishes';
import { parseFile, type Guide, type Product } from '../lib/cardmarket';
import { collectionCsv, expensesCsv, purchasesCsv } from '../lib/csv';
import { apply, loadAll, removeRow, setMeta, write } from '../lib/db';
import { mergeBackup, undoOpen } from '../lib/inventory';
import { useOnce } from './useOnce';
import { shrink } from './Forms';
import { cardmarketFileProvider, refreshPrices, reportText } from '../lib/prices';
import { missingInHistory, watchlist, type PriceHistory } from '../lib/sync';
import { dateDe, euro, today } from '../lib/format';
import { METRIC_LABEL, type Data, type Deko, type Expense, type Metric } from '../lib/types';
import type { Position } from '../lib/calc';
import { CardImg, Field, Head, Sheet } from './common';

type Props = {
  data: Data; list: Position[]; metric: Metric; guide: Guide | null; products: Product[]; lastBackup: string;
  onMetric: (m: Metric) => void; onGuide: (g: Guide) => void; onProducts: (p: Product[]) => void;
  daily: PriceHistory | null; deko: Deko; onDeko: (d: Deko) => void;
  onBackedUp: () => void; onChanged: () => Promise<void>;
};

/** iPhone: Teilen-Menü ("In Dateien sichern"), sonst normaler Download. */
async function saveFile(name: string, content: string, type: string): Promise<boolean> {
  const file = new File([content], name, { type });
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file] }); return true; }
    catch (e) { if ((e as Error).name === 'AbortError') return false; }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(file);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  return true;
}

export default function Settings({ data, list, metric, guide, products, lastBackup, onMetric, onGuide, onProducts, daily, deko, onDeko, onBackedUp, onChanged }: Props) {
  const [history, setHistory] = useState(false);
  const once = useOnce();
  const [message, setMessage] = useState<{ at: string; text: string; error?: boolean } | null>(null);
  const say = (at: string, text: string, error = false) => setMessage({ at, text, error });
  const note = (at: string) => message?.at === at && <p className={message.error ? 'error' : 'ok'} role="status">{message.text}</p>;

  const [wishes, setWishes] = useState<Wishes>();
  useEffect(() => { loadWishes().then(setWishes); }, []);

  async function restore(file: File, replace: boolean) {
    try {
      const next = parseBackup(await file.text());
      const question = replace
        ? `Alles auf diesem Gerät durch das Backup ersetzen? (${next.items.length} Positionen)`
        : `${next.items.length} Positionen aus dem Backup hinzufügen? Gleiche Einträge werden überschrieben.`;
      if (!confirm(question)) return;
      if (replace) await write(next, { replace });
      else await apply(mergeBackup(await loadAll(), next));
      const restored = parseDeko(await file.text());
      if (restored && (replace || !(deko.itemIds.length + deko.photos.length))) onDeko(restored);
      // Ältere Sicherungen haben keine Wunschliste: dann bleibt die vorhandene.
      const wished = parseWishes(await file.text());
      if (wished) {
        const merged = replace ? wished : mergeWishes(await loadWishes(), wished);
        await saveWishes(merged);
        setWishes(merged);
      }
      await onChanged();
      say('backup', `Backup importiert: ${next.items.length} Positionen.`);
    } catch (e) { say('backup', `Nichts wurde geändert. ${(e as Error).message}`, true); }
  }

  async function importCardmarket(files: FileList) {
    const lines: string[] = [];
    try {
      for (const file of Array.from(files)) {
        const parsed = parseFile(await file.text());
        if ('products' in parsed) {
          const merged = [...new Map([...products, ...parsed.products].map((p) => [p.id, p])).values()];
          await setMeta('products', merged);
          onProducts(merged);
          lines.push(`Produktliste geladen (${parsed.products.length.toLocaleString('de-DE')} Produkte).`);
        } else {
          await setMeta('guide', parsed.guide);
          onGuide(parsed.guide);
          const report = await refreshPrices(data, cardmarketFileProvider(parsed.guide), metric);
          await write(report.data);
          await onChanged();
          lines.push(`Preise vom ${dateDe(parsed.guide.date)}: ${reportText(report)}`);
        }
      }
      say('cm', lines.join(' '));
    } catch (e) { say('cm', [...lines, (e as Error).message].join(' '), true); }
  }

  const cards = watchlist(data.items);
  const missing = daily ? missingInHistory(data.items, daily) : 0;
  const dekoCount = deko.itemIds.length + deko.photos.length;
  const toggle = (id: string) => onDeko({
    ...deko,
    itemIds: deko.itemIds.includes(id) ? deko.itemIds.filter((x) => x !== id) : dekoCount < 3 ? [...deko.itemIds, id] : deko.itemIds,
  });

  async function undo(e: Expense) {
    const question = e.kind === 'opened' ? `„${e.note}“ zurück in die Sammlung legen?` : `Ausgabe „${e.note}“ löschen?`;
    if (!confirm(question)) return;
    await once(async () => {
      const now = await loadAll();
      if (!now.expenses.some((x) => x.id === e.id)) return;
      if (e.kind === 'opened') await apply(undoOpen(now, e));
      else await removeRow('expenses', e.id);
      await onChanged();
    });
  }
  const expenses = [...data.expenses].sort((a, b) => b.date.localeCompare(a.date));

  const picker = (label: string, accept: string, onFiles: (f: FileList) => void, multiple = false) => (
    <label className="file-button"><Upload size={17} /> {label}
      <input type="file" accept={accept} multiple={multiple} onChange={(e) => { if (e.target.files?.length) onFiles(e.target.files); setTimeout(() => (e.target.value = ''), 0); }} />
    </label>
  );

  return (
    <main>
      <Head eyebrow="VERWALTUNG" title="Mehr" />
      <button className="secondary full" onClick={() => setHistory(true)}><History size={17} /> Ausgaben & Geöffnetes</button>
      {history && (
        <Sheet title="Ausgaben & Geöffnetes" onClose={() => setHistory(false)}>
          <div className="panel"><small>Summe ohne Bestand</small><h2>{euro(expenses.reduce((n, e) => n + e.cents, 0))}</h2></div>
          {!expenses.length && <p className="muted">Noch nichts geöffnet oder ausgegeben.</p>}
          {expenses.map((e) => (
            <div className="line" key={e.id}>
              <span><b>{e.kind === 'opened' ? `Geöffnet: ${e.quantity} × ${e.note}` : e.note}</b><small>{dateDe(e.date)} · {euro(e.cents)}</small></span>
              <button className="icon-button" aria-label={e.kind === 'opened' ? 'Rückgängig' : 'Ausgabe löschen'} onClick={() => undo(e)}>{e.kind === 'opened' ? <Undo2 size={16} /> : <Trash2 size={16} />}</button>
            </div>
          ))}
          {expenses.length > 0 && <button className="secondary full" onClick={() => saveFile(`ausgaben-${today()}.csv`, expensesCsv(expenses), 'text/csv')}><Download size={17} /> Als CSV exportieren</button>}
        </Sheet>
      )}

      <section className="panel">
        <h2>Deko auf der Übersicht</h2>
        <p className="muted">Bis zu 3 Bilder: Lieblingskarten aus deiner Sammlung oder eigene Fotos. Alles bleibt auf deinem Gerät.</p>
        <div className="deko-pick">
          {data.items.filter((i) => i.image).map((i) => (
            <button key={i.id} className={deko.itemIds.includes(i.id) ? 'chosen' : ''} aria-pressed={deko.itemIds.includes(i.id)} aria-label={i.name} onClick={() => toggle(i.id)}>
              <CardImg src={i.image} fallback={<small>{i.name}</small>} />
            </button>
          ))}
          {deko.photos.map((src, n) => (
            <button key={n} className="chosen" aria-label="Eigenes Foto entfernen" onClick={() => onDeko({ ...deko, photos: deko.photos.filter((_, x) => x !== n) })}><img src={src} alt="" /><X size={14} /></button>
          ))}
        </div>
        {dekoCount < 3 ? picker('Eigenes Foto hinzufügen', 'image/*', async (f) => {
          try { onDeko({ ...deko, photos: [...deko.photos, await shrink(f[0])] }); }
          catch { say('deko', 'Dieses Bild konnte nicht gelesen werden.', true); }
        }) : <p className="muted">3 von 3 gewählt. Zum Tauschen erst eines abwählen.</p>}
        {note('deko')}
      </section>

      <section className="panel">
        <h2>Datensicherung</h2>
        <p className="muted">Deine Sammlung liegt nur auf diesem Gerät. Wird die App oder der Browserspeicher gelöscht, ist sie weg – auch iOS kann Speicher entfernen. Sichere regelmäßig, am besten nach iCloud Drive („In Dateien sichern“).</p>
        <button className="primary full" onClick={async () => {
          if (await saveFile(`pokeportfolio-backup-${today()}.json`, JSON.stringify(makeBackup(data, deko, wishes)), 'application/json')) onBackedUp();
        }}><Download size={17} /> Backup exportieren (JSON)</button>
        <p className="muted">{lastBackup ? `Letztes Backup: ${dateDe(lastBackup)}` : 'Noch kein Backup erstellt.'}</p>
        {picker('Backup hinzufügen', '.json,application/json', (f) => restore(f[0], false))}
        {picker('Alles durch Backup ersetzen', '.json,application/json', (f) => restore(f[0], true))}
        {note('backup')}
      </section>

      <section className="panel">
        <h2>Tabellen exportieren</h2>
        <button className="secondary full" onClick={() => saveFile(`sammlung-${today()}.csv`, collectionCsv(list), 'text/csv')}><Download size={17} /> Sammlung (CSV)</button>
        <button className="secondary full" onClick={() => saveFile(`kaeufe-${today()}.csv`, purchasesCsv(list), 'text/csv')}><Download size={17} /> Käufe (CSV)</button>
      </section>

      <section className="panel">
        <h2>Preise</h2>
        <Field label="Welcher Cardmarket-Wert?" hint="Gilt für neue Abrufe.">
          <select value={metric} onChange={(e) => onMetric(e.target.value as Metric)}>{Object.entries(METRIC_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
        </Field>
        <p className="muted">Karten aus der Suche werden beim Öffnen der App höchstens einmal täglich aktualisiert. Für die Tage dazwischen siehe „Tägliche Preise“. Die Werte sind Richtwerte, nicht nach Sprache oder Zustand getrennt.</p>
      </section>

      <section className="panel">
        <h2>Tägliche Preise</h2>
        <p className="muted">GitHub holt einmal am Tag die Preise der Karten und Sealed-Produkte aus deiner Kartenliste. Beim Öffnen trägt die App die fehlenden Tage nach.</p>
        <p className="muted">{daily?.updated ? `Zuletzt gesammelt am ${dateDe(daily.updated.slice(0, 10))}` : 'Noch keine gesammelten Preise'}{daily && cards.length > 0 && ` · ${cards.length - missing} von ${cards.length} Positionen dabei`}</p>
        {missing > 0 && <p className="error">{missing === 1 ? '1 Position fehlt' : `${missing} Positionen fehlen`} noch. Kartenliste neu exportieren und auf GitHub im Ordner „data“ hochladen.</p>}
        <button className="secondary full" disabled={!cards.length} onClick={() => saveFile('watchlist.json', JSON.stringify(cards, null, 1), 'application/json')}><Download size={17} /> Kartenliste exportieren</button>
        <p className="muted">Die Liste ist auf GitHub öffentlich. Sie enthält nur Kennungen, Sprache und Variante, keine Preise, Mengen oder Käufe.</p>
      </section>

      <section className="panel">
        <h2><FileUp size={16} /> Cardmarket-Dateien</h2>
        <p className="muted">Sealed-Preise holt die App normalerweise selbst. Falls nicht: Auf cardmarket.com/Data/Download (ggf. anmelden) für Pokémon die <b>Preisdatei (Price Guide)</b> und die <b>Produktliste für Nicht-Einzelkarten</b> herunterladen und hier auswählen.</p>
        {picker('Cardmarket-Datei(en) importieren', '.json,application/json', importCardmarket, true)}
        <p className="muted">{guide ? `Preisdatei vom ${dateDe(guide.date)}` : 'Keine Preisdatei geladen'} · {products.length ? `${products.length.toLocaleString('de-DE')} Produkte` : 'keine Produktliste'}</p>
        {note('cm')}
      </section>

      <section className="panel">
        <h2>Auf dem iPhone installieren</h2>
        <p className="muted">In Safari öffnen → Teilen → „Zum Home-Bildschirm“. Wichtig: Die installierte App hat einen eigenen Speicher. Also zuerst installieren, dann Karten eintragen.</p>
        <p className="muted">PokéPortfolio 1.9.1 · Keine Registrierung · Keine Cloud · Kartendaten: TCGdex, US-Preise: TCGplayer via TCGCSV. Inoffizielle private App, nicht mit Nintendo, The Pokémon Company oder Cardmarket verbunden.</p>
      </section>
    </main>
  );
}
