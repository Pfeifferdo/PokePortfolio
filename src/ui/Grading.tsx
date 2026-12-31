import { useEffect, useRef, useState } from 'react';
import { Camera, RotateCcw } from 'lucide-react';
import { CHECKS, H, W, centering, estimate, guessBorders, rectify, type Area, type Borders, type Point } from '../lib/grading';
import { euro, parseEuro } from '../lib/format';

type Side = { url: string; image: ImageData; corners: Point[]; flat?: string; borders?: Borders; cardWidth?: number };
const DETAILS = [
  ['tl', 'Ecke oben links'], ['tr', 'Ecke oben rechts'], ['bl', 'Ecke unten links'], ['br', 'Ecke unten rechts'],
  ['back', 'Kanten der Rückseite, nah'], ['light', 'Oberfläche im schrägen Licht'],
] as const;
type State = { front?: Side; back?: Side; photos: Record<string, string>; answers: Partial<Record<Area, number>>; raw: string; graded: string; service: 'aog' | 'psa'; fee: string; shipping: string };
const FEES = { aog: '23,90', psa: '40,00' };
const START: State = { photos: {}, answers: {}, raw: '', graded: '', service: 'aog', fee: FEES.aog, shipping: '7,00' };
// Fotos bleiben nur im Speicher (auch beim Reiterwechsel), nichts wird gesichert oder hochgeladen.
let remembered: State = START;

async function read(file: File): Promise<Side> {
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  const scale = Math.min(1, 2400 / Math.max(bitmap.width, bitmap.height));
  const c = document.createElement('canvas');
  c.width = Math.round(bitmap.width * scale); c.height = Math.round(bitmap.height * scale);
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(bitmap, 0, 0, c.width, c.height);
  bitmap.close();
  const x = c.width, y = c.height;
  return { url: c.toDataURL('image/jpeg', 0.92), image: ctx.getImageData(0, 0, x, y), corners: [{ x: x * 0.15, y: y * 0.15 }, { x: x * 0.85, y: y * 0.15 }, { x: x * 0.85, y: y * 0.85 }, { x: x * 0.15, y: y * 0.85 }] };
}

function FileButton({ label, onFile }: { label: string; onFile: (f: File) => void }) {
  return (
    <label className="secondary full filebtn"><Camera size={16} /> {label}
      <input type="file" accept="image/*" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) onFile(f); }} />
    </label>
  );
}

/** Die vier Ecken auf die Kartenecken ziehen; Lupe hilft beim genauen Setzen. */
function Corners({ side, onChange }: { side: Side; onChange: (c: Point[]) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState<number | null>(null);
  const { width, height } = side.image;
  // Relativ ziehen: der Finger verdeckt den Punkt nicht.
  const drag = useRef<{ x: number; y: number; start: Point } | null>(null);
  const p = active !== null ? side.corners[active] : null;
  return (
    <>
      <div className="corner-box" ref={box}>
        <img src={side.url} alt="Dein Foto" draggable={false} />
        <svg viewBox={`0 0 ${width} ${height}`}><polygon points={side.corners.map((c) => `${c.x},${c.y}`).join(' ')} /></svg>
        {side.corners.map((c, i) => (
          <button key={i} className="handle" aria-label={`Ecke ${i + 1}`} style={{ left: `${(c.x / width) * 100}%`, top: `${(c.y / height) * 100}%` }}
            onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); drag.current = { x: e.clientX, y: e.clientY, start: c }; setActive(i); }}
            onPointerMove={(e) => {
              if (!drag.current || active !== i) return;
              const k = width / box.current!.clientWidth;
              const next = { x: Math.max(0, Math.min(width, drag.current.start.x + (e.clientX - drag.current.x) * k)), y: Math.max(0, Math.min(height, drag.current.start.y + (e.clientY - drag.current.y) * k)) };
              onChange(side.corners.map((q, j) => (j === i ? next : q)));
            }}
            onPointerUp={() => { drag.current = null; }} />
        ))}
      </div>
      {p && <div className="loupe" style={{ backgroundImage: `url(${side.url})`, backgroundSize: `${width}px ${height}px`, backgroundPosition: `${80 - p.x}px ${80 - p.y}px` }}><i /></div>}
    </>
  );
}

function Step({ title, side, onSide }: { title: string; side?: Side; onSide: (s?: Side) => void }) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null);
  const load = async (f: File) => {
    setBusy(true); setError('');
    try { onSide(await read(f)); } catch { setError('Dieses Bild konnte nicht gelesen werden.'); }
    setBusy(false);
  };
  const straighten = () => {
    const c = side!.corners;
    const cardWidth = (Math.hypot(c[1].x - c[0].x, c[1].y - c[0].y) + Math.hypot(c[2].x - c[3].x, c[2].y - c[3].y)) / 2;
    const out = document.createElement('canvas'); out.width = W; out.height = H;
    const px = rectify(side!.image, c);
    out.getContext('2d')!.putImageData(new ImageData(px as Uint8ClampedArray<ArrayBuffer>, W, H), 0, 0);
    onSide({ ...side!, flat: out.toDataURL('image/png'), borders: guessBorders(px), cardWidth });
  };
  const b = side?.borders;
  useEffect(() => {
    if (!side?.flat || !b || !canvas.current) return;
    const img = new Image();
    img.onload = () => {
      const ctx = canvas.current?.getContext('2d');
      if (!ctx) return;
      ctx.drawImage(img, 0, 0);
      ctx.strokeStyle = '#00ffa0'; ctx.lineWidth = 2;
      for (const x of [b.left, W - b.right]) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke(); }
      for (const y of [b.top, H - b.bottom]) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }
    };
    img.src = side.flat;
  }, [side?.flat, b]);
  const result = b ? centering(b) : null;

  return (
    <section className="panel">
      <h2>{title}</h2>
      {!side && <><FileButton label={busy ? 'Lädt…' : 'Foto aufnehmen oder wählen'} onFile={load} />
        <p className="muted">Ohne Hülle, dunkler matter Untergrund, gerade von oben, Tageslicht ohne Blitz. Die Karte soll das Bild gut ausfüllen.</p></>}
      {error && <p className="error">{error}</p>}
      {side && !side.flat && <>
        <p>Zieh die vier Punkte genau auf die <b>äußeren Kartenecken</b> (dort, wo die geraden Kanten sich schneiden würden).</p>
        <Corners side={side} onChange={(corners) => onSide({ ...side, corners })} />
        <button className="primary full" onClick={straighten}>Entzerren und messen</button>
      </>}
      {side?.flat && b && result && <>
        {side.cardWidth! < 900 && <p className="notice">Die Karte ist im Foto klein ({Math.round(side.cardWidth!)} px breit). Näher herangehen macht die Messung genauer.</p>}
        <p>Prüf die grünen Linien: Sie müssen genau dort liegen, wo der <b>Rand endet</b>. Mit − und + korrigieren.</p>
        <canvas ref={canvas} width={W} height={H} className="flat" />
        {(['left', 'right', 'top', 'bottom'] as const).map((k) => (
          <div className="stepper" key={k}>
            <span>{{ left: 'Links', right: 'Rechts', top: 'Oben', bottom: 'Unten' }[k]}</span>
            {[-5, -1].map((d) => <button key={d} aria-label={`${k} ${d}`} onClick={() => onSide({ ...side, borders: { ...b, [k]: Math.max(1, b[k] + d) } })}>{d}</button>)}
            <b>{(b[k] / 10).toLocaleString('de-DE', { minimumFractionDigits: 1 })} mm</b>
            {[1, 5].map((d) => <button key={d} aria-label={`${k} +${d}`} onClick={() => onSide({ ...side, borders: { ...b, [k]: Math.min(150, b[k] + d) } })}>+{d}</button>)}
          </div>
        ))}
        <div className="detail-grid">
          <div><small>Links/Rechts</small><b>{result.lr}/{100 - result.lr}</b></div>
          <div><small>Oben/Unten</small><b>{result.tb}/{100 - result.tb}</b></div>
          <div><small>Zählt</small><b>{result.worst}/{100 - result.worst}</b></div>
        </div>
        <p className="muted">Bei randlosen Karten (Full Art) am inneren Zierrahmen messen. Gibt es keinen, ist die Zentrierung nur grob schätzbar.</p>
      </>}
      {side && <button className="secondary full" onClick={() => onSide(undefined)}><RotateCcw size={16} /> Neues Foto</button>}
    </section>
  );
}

export function Grading() {
  const [s, setState] = useState<State>(remembered);
  const [zoom, setZoom] = useState('');
  const set = (patch: Partial<State>) => setState((old) => (remembered = { ...old, ...patch }));
  const { front, back, answers } = s;
  const measured = !!front?.borders && !!back?.borders;
  const answered = answers.corners && answers.edges && answers.surface;
  const missing = DETAILS.filter(([k]) => !s.photos[k]);
  const result = measured && answered ? estimate(centering(front!.borders!).worst, centering(back!.borders!).worst, answers as Record<Area, number>) : null;
  // Vorsichtig gerechnet: mit dem unteren Ende der Spanne.
  const gradedLabel = s.service === 'psa' ? `Verkaufspreis als PSA ${result ? result.low : '(Note folgt oben)'} (€)` : 'Verkaufspreis als AOG-Slab (€)';
  const money = (t: string) => parseEuro(t) || 0;
  const gain = money(s.graded) - money(s.raw) - money(s.fee) - money(s.shipping);
  const corner = (flat: string, i: number) => ({ backgroundImage: `url(${flat})`, backgroundSize: '600% auto', backgroundPosition: `${i % 2 ? 100 : 0}% ${i > 1 ? 100 : 0}%` });

  return (
    <>
      <p className="muted">Vorab-Einschätzung zum Aussortieren. Die Note vergibt allein der Anbieter. Fotos bleiben auf dem iPhone und werden nicht gespeichert.</p>
      <Step title="1. Vorderseite" side={front} onSide={(x) => set({ front: x })} />
      <Step title="2. Rückseite" side={back} onSide={(x) => set({ back: x })} />

      <section className="panel">
        <h2>3. Detailfotos</h2>
        {measured && <>{([['Vorn', front!.flat!], ['Hinten', back!.flat!]] as const).map(([label, flat]) => <div key={label}><small>{label}</small><div className="corner-crops">{[0, 1, 2, 3].map((i) => <div key={i} style={corner(flat, i)} />)}</div></div>)}</>}
        <p className="muted">Für ein gutes Ergebnis bitte Nahaufnahmen (etwa 5 cm Abstand, ggf. 2×-Zoom):</p>
        {DETAILS.map(([k, label]) => s.photos[k]
          ? <div className="detail-photo" key={k}><button onClick={() => setZoom(zoom === k ? '' : k)}><img src={s.photos[k]} alt={label} className={zoom === k ? 'big' : ''} /></button><span>{label} ✓</span></div>
          : <FileButton key={k} label={label} onFile={(f) => set({ photos: { ...remembered.photos, [k]: URL.createObjectURL(f) } })} />)}
        {missing.length > 0 && <p className="notice">Noch {missing.length} Detailfoto(s) offen. Ohne sie ist die Einschätzung weniger verlässlich.</p>}
      </section>

      <section className="panel">
        <h2>4. Zustand prüfen</h2>
        {(Object.keys(CHECKS) as Area[]).map((a) => (
          <fieldset key={a}>
            <legend>{CHECKS[a].label}</legend>
            <p className="muted">{CHECKS[a].hint}</p>
            {CHECKS[a].options.map(([cap, text]) => <button key={cap} className={answers[a] === cap ? 'primary full' : 'secondary full'} aria-pressed={answers[a] === cap} onClick={() => set({ answers: { ...answers, [a]: cap } })}>{text}</button>)}
          </fieldset>
        ))}
      </section>

      <section className="panel">
        <h2>5. Einschätzung</h2>
        {!result ? <p className="muted">Es fehlt noch: {[!front?.borders && 'Vorderseite messen', !back?.borders && 'Rückseite messen', !answered && 'Zustand beantworten'].filter(Boolean).join(', ')}.</p> : <>
          <p className="grade">PSA etwa <b>{result.grade === result.low ? result.grade : `${result.low}–${result.grade}`}</b></p>
          <p>{result.limiting.length ? `Begrenzt durch: ${result.limiting.join(', ')}.` : 'Nichts Auffälliges gefunden.'}</p>
          <div className="detail-grid">{Object.entries(result.caps).map(([k, v]) => <div key={k}><small>{k} bis</small><b>{v}</b></div>)}</div>
          {result.border && <p className="notice">Die Zentrierung liegt an einer Grenze. Miss noch einmal mit einem zweiten Foto.</p>}
          {missing.length > 0 && <p className="notice">Ohne alle Detailfotos: eher am unteren Ende rechnen.</p>}
          <p className="muted"><b>AOG:</b> {result.grade === 10 ? 'Gute Chancen auf den oberen Bereich (ab 95 von 100).' : result.grade === 9 ? 'Der Bereich ab 95 ist unsicher.' : 'Eine Note ab 95 ist unwahrscheinlich.'} AOG gewichtet Oberfläche 32 %, Kanten und Ecken je 25 %, Zentrierung 18 % und veröffentlicht keine Zentrierungsgrenzen.</p>
        </>}
      </section>

      <section className="panel">
        <h2>6. Lohnt es sich?</h2>
        <p className="muted">Grading kostet Geld und lohnt nur, wenn die gegradete Karte deutlich mehr bringt. Trag ein, wofür die Karte ohne und mit Note verkauft wird – diese Preise kennt die App nicht, schau bei verkauften Angeboten nach. Gebühr und Versand sind Richtwerte.{s.service === 'psa' && result && result.low !== result.grade && ` Gerechnet wird vorsichtig mit PSA ${result.low}.`}</p>
        <div className="segmented">{(['aog', 'psa'] as const).map((v) => <button key={v} className={s.service === v ? 'active' : ''} aria-pressed={s.service === v} onClick={() => set({ service: v, fee: FEES[v] })}>{v.toUpperCase()}</button>)}</div>
        <div className="offer-inputs">
          {([['raw', 'Wert ungegradet (€)'], ['graded', gradedLabel], ['fee', 'Grading-Gebühr (€)'], ['shipping', 'Versand hin und zurück (€)']] as const).map(([k, label]) =>
            <label key={k}><small>{label}</small><input inputMode="decimal" value={s[k]} onChange={(e) => set({ [k]: e.target.value })} /></label>)}
        </div>
        {money(s.graded) > 0 && money(s.raw) > 0 && <p className={gain > 0 ? 'positive' : 'negative'}>{gain > 0 ? 'Mehrwert' : 'Verlust'}: <b>{euro(Math.abs(gain))}</b> gegenüber dem Verkauf ohne Grading (vor Verkaufsgebühren).</p>}
        <p className="muted">{s.service === 'aog'
          ? 'AOG Standard ab 23,90 € bis 100 € Kartenwert (höher: 26,90 € bis 250 €, 36,90 € bis 500 €), Rückversand 6,99 €; Hinversand kommt dazu.'
          : 'PSA: 40 € ist nur ein Platzhalter nach dem US-Preis (Value 39,99 $). Europa-Preis, Versand, Zoll und Mitgliedschaft vor dem Einschicken auf psacard.com prüfen.'}</p>
        <a className="secondary full" target="_blank" rel="noreferrer" href={`https://www.ebay.de/sch/i.html?LH_Sold=1&LH_Complete=1&_nkw=${encodeURIComponent(`pokemon ${s.service === 'aog' ? 'AOG' : 'PSA'} ${s.service === 'psa' ? result?.low ?? '' : ''}`)}`}>Verkaufte gegradete Karten auf eBay (Kartenname ergänzen)</a>
      </section>
      <button className="secondary full" onClick={() => { if (confirm('Fotos und Angaben verwerfen?')) { remembered = START; setState(START); window.scrollTo(0, 0); } }}>Nächste Karte</button>
    </>
  );
}
