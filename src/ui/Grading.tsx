import { useEffect, useRef, useState } from 'react';
import { Camera, RotateCcw } from 'lucide-react';
import { H, W, centering, gradeWorth, guessBorders, rectify, type Borders, type Point } from '../lib/grading';
import { DEFECTS, REGIONS, SCALE, SIDE, autoMarks, findSpots, report, type Mark, type Rect, type SideKey, type Spot } from '../lib/inspect';
import { saveFile } from '../lib/files';
import { euro, parseEuro } from '../lib/format';

type Crop = { url: string; spots: number };
type Side = { url: string; image: ImageData; corners: Point[]; flat?: string; borders?: Borders; cardWidth?: number; crops?: Record<string, Crop[]> };
type State = { front?: Side; back?: Side; photos: string[]; marks: Record<string, Mark>; defects: Record<string, boolean>; surfaceDone: boolean; auto: string[]; evaluated: boolean; raw: string; graded: string; service: 'aog' | 'psa'; fee: string; shipping: string; p10: string; p9: string; g10: string; g9: string; g8: string };
const FEES = { aog: '23,90', psa: '40,00' };
const START: State = { photos: [], marks: {}, defects: {}, surfaceDone: false, auto: [], evaluated: false, raw: '', graded: '', service: 'aog', fee: FEES.aog, shipping: '7,00', p10: '', p9: '', g10: '', g9: '', g8: '' };
// Fotos bleiben nur im Speicher (auch beim Reiterwechsel), nichts wird gesichert oder hochgeladen.
let remembered: State = START;

async function read(file: File): Promise<Side> {
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  const scale = Math.min(1, 3200 / Math.max(bitmap.width, bitmap.height));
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

/** Schneidet alle Ecken und Kanten in doppelter Auflösung aus; auf der Rückseite werden helle Stellen eingekreist. */
function makeCrops(image: ImageData, corners: Point[], back: boolean): Record<string, Crop[]> {
  const bw = W * SCALE, bh = H * SCALE;
  const px = rectify(image, corners, SCALE);
  const big = document.createElement('canvas'); big.width = bw; big.height = bh;
  big.getContext('2d')!.putImageData(new ImageData(px as Uint8ClampedArray<ArrayBuffer>, bw, bh), 0, 0);
  const cut = (r: Rect, spots: Spot[]) => {
    // Senkrechte Streifen werden quer gelegt, damit sie groß auf den Bildschirm passen.
    const turn = r.h > r.w * 2;
    const c = document.createElement('canvas'); c.width = turn ? r.h : r.w; c.height = turn ? r.w : r.h;
    const ctx = c.getContext('2d')!;
    if (turn) { ctx.translate(r.h, 0); ctx.rotate(Math.PI / 2); }
    ctx.drawImage(big, r.x, r.y, r.w, r.h, 0, 0, r.w, r.h);
    ctx.strokeStyle = '#ff3b6b'; ctx.lineWidth = 2;
    for (const s of spots) { ctx.beginPath(); ctx.arc(s.x - r.x, s.y - r.y, s.r, 0, Math.PI * 2); ctx.stroke(); }
    return { url: c.toDataURL('image/jpeg', 0.92), spots: spots.length };
  };
  return Object.fromEntries(REGIONS.map((g) => [g.id, g.rects.map((r) => cut(r, back ? findSpots(px, r) : []))]));
}

function Step({ title, side, onSide, back }: { title: string; side?: Side; onSide: (s?: Side) => void; back?: boolean }) {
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
    onSide({ ...side!, flat: out.toDataURL('image/png'), borders: guessBorders(px), cardWidth, crops: makeCrops(side!.image, c, !!back) });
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

/** Sammelbild für eine zweite Meinung: beide Seiten, markierte Ausschnitte und die Fehlerliste. */
async function collage(front: Side, back: Side, keys: string[], lines: string[]) {
  const load = (src: string) => new Promise<HTMLImageElement>((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = src; });
  const crops = keys.map((k) => { const [s, id] = k.split('-'); return { label: k, urls: (s === 'front' ? front : back).crops![id].map((c) => c.url) }; });
  const c = document.createElement('canvas');
  c.width = 1280; c.height = 900 + lines.length * 34 + crops.length * 270 + 40;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#111'; ctx.fillRect(0, 0, c.width, c.height);
  ctx.drawImage(await load(front.flat!), 5, 5); ctx.drawImage(await load(back.flat!), 645, 5);
  ctx.fillStyle = '#fff'; ctx.font = '26px sans-serif';
  lines.forEach((l, n) => ctx.fillText(l, 16, 930 + n * 34));
  let y = 900 + lines.length * 34 + 40;
  for (const crop of crops) {
    let x = 10;
    for (const url of crop.urls) { const img = await load(url); const k = Math.min(1, 620 / img.width, 240 / img.height); ctx.drawImage(img, x, y, img.width * k, img.height * k); x += 635; }
    y += 270;
  }
  const blob = await new Promise<Blob>((ok) => c.toBlob((b) => ok(b!), 'image/jpeg', 0.9));
  await saveFile(new File([blob], 'grading-pruefung.jpg', { type: 'image/jpeg' }));
}

function Inspect({ name, side, marks, auto, onMark }: { name: SideKey; side: Side; marks: Record<string, Mark>; auto: string[]; onMark: (m: Record<string, Mark>, keys: string[]) => void }) {
  const rest = REGIONS.filter((r) => !marks[`${name}-${r.id}`] && side.crops![r.id].every((c) => !c.spots));
  return (
    <>
      <h2>{SIDE[name]}</h2>
      {REGIONS.map((r) => {
        const key = `${name}-${r.id}`, crops = side.crops![r.id], spots = crops.reduce((n, c) => n + c.spots, 0);
        return (
          <div className="region" key={key}>
            <p><b>{r.label}</b>{spots > 0 && <span className="negative"> · {spots} helle Stelle{spots > 1 ? 'n' : ''} markiert</span>}{auto.includes(key) && <small> · automatisch gewählt, bitte prüfen</small>}</p>
            <div className={r.kind === 'corners' ? 'crop corner' : 'crop'}>{crops.map((c, n) => <img key={n} src={c.url} alt={`${r.label} vergrößert`} />)}</div>
            <div className="marks">{([['ok', 'Sauber'], ['small', 'Kleine Macke'], ['big', 'Deutlich']] as const).map(([m, label]) =>
              <button key={m} className={marks[key] === m ? 'primary' : 'secondary'} aria-pressed={marks[key] === m} onClick={() => onMark({ ...marks, [key]: m }, [key])}>{label}</button>)}</div>
          </div>
        );
      })}
      {rest.length > 0 && <button className="secondary full" onClick={() => onMark({ ...marks, ...Object.fromEntries(rest.map((r) => [`${name}-${r.id}`, 'ok' as Mark])) }, rest.map((r) => `${name}-${r.id}`))}>Angesehen: die übrigen {rest.length} ohne Markierung sind sauber</button>}
    </>
  );
}

const lightMissing = (s: State) => Math.max(0, 2 - s.photos.length);

export function Grading() {
  const [s, setState] = useState<State>(remembered);
  const [contrast, setContrast] = useState(false);
  const [shareError, setShareError] = useState('');
  const set = (patch: Partial<State>) => setState((old) => (remembered = { ...old, ...patch }));
  const { front, back } = s;
  const result = report({ front: front?.borders && centering(front.borders), back: back?.borders && centering(back.borders), marks: s.marks, defects: s.defects, surfaceDone: s.surfaceDone });
  const done = s.evaluated && !result.open.length && !s.auto.length;
  const missing = [
    !front?.borders && 'Vorderseite aufnehmen und messen',
    !back?.borders && 'Rückseite aufnehmen und messen',
    lightMissing(s) > 0 && `noch ${lightMissing(s)} Streiflichtfoto${lightMissing(s) > 1 ? 's' : ''}`,
  ].filter(Boolean) as string[];
  const frontOpen = REGIONS.filter((r) => !s.marks[`front-${r.id}`]).length;
  const backOpen = REGIONS.filter((r) => !s.marks[`back-${r.id}`]).length;
  const evaluate = () => {
    const spots = Object.fromEntries(REGIONS.map((r) => [r.id, back!.crops![r.id].reduce((n, c) => n + c.spots, 0)]));
    const next = autoMarks(spots, remembered.marks);
    set({ marks: next.marks, auto: [...remembered.auto, ...next.auto], evaluated: true });
  };
  // Selbst angetippte Ausschnitte gelten nicht mehr als automatisch.
  const mark = (marks: Record<string, Mark>, keys: string[]) => set({ marks, auto: remembered.auto.filter((k) => !keys.includes(k)) });
  const low = result.borderline ? Math.max(1, result.grade - 1) : result.grade;
  const money = (t: string) => parseEuro(t) || 0;
  const gain = money(s.graded) - money(s.raw) - money(s.fee) - money(s.shipping);
  const percentIn = (t: string) => Number(t.replace(',', '.').replace('%', '') || 0);
  const chance = gradeWorth({ p10: percentIn(s.p10), p9: percentIn(s.p9), g10: money(s.g10), g9: money(s.g9), g8: money(s.g8), raw: money(s.raw), cost: money(s.fee) + money(s.shipping) });
  // Neues Foto: alte Bewertungen dieser Seite verwerfen.
  const setSide = (name: SideKey, side?: Side) => {
    const fresh = side?.crops !== remembered[name]?.crops;
    const keep = <T,>(o: Record<string, T>) => Object.fromEntries(Object.entries(o).filter(([k]) => !k.startsWith(name))) as Record<string, T>;
    set({ [name]: side, ...(fresh ? { marks: keep(remembered.marks), defects: keep(remembered.defects), surfaceDone: false, auto: remembered.auto.filter((k) => !k.startsWith(name)), evaluated: false } : {}) });
  };

  const newCard = () => {
    if (!confirm('Fotos und Bewertungen dieser Karte verwerfen und eine neue prüfen?')) return;
    set({ ...START, front: undefined, back: undefined, service: remembered.service, fee: remembered.fee, shipping: remembered.shipping });
    setContrast(false); setShareError(''); scrollTo(0, 0);
  };

  return (
    <>
      <p className="muted">Vorab-Einschätzung zum Aussortieren. Die Note vergibt allein der Anbieter. Fotos bleiben auf dem iPhone und werden nicht gespeichert.</p>
      <Step title="1. Vorderseite" side={front} onSide={(x) => setSide('front', x)} />
      <Step title="2. Rückseite" side={back} back onSide={(x) => setSide('back', x)} />

      <section className="panel">
        <h2>3. Streiflichtfotos</h2>
        <p className="muted">Karte unter einer Lampe kippen und mindestens zwei Fotos mit schrägem Licht aus verschiedenen Richtungen machen.</p>
        {s.photos.map((url, n) => <img key={url} src={url} alt={`Streiflicht ${n + 1}`} className={contrast ? 'light boost' : 'light'} />)}
        {s.photos.length > 0 && <button className="secondary full" aria-pressed={contrast} onClick={() => setContrast(!contrast)}>{contrast ? 'Normal anzeigen' : 'Kontrast verstärken'}</button>}
        <FileButton label={`Streiflichtfoto ${s.photos.length + 1}`} onFile={(f) => set({ photos: [...remembered.photos, URL.createObjectURL(f)] })} />
      </section>

      {!s.evaluated && <section className="panel">
        <button className="primary full" disabled={missing.length > 0} onClick={evaluate}>Auswerten</button>
        {missing.length > 0 && <p className="muted">Dafür fehlt: {missing.join(', ')}.</p>}
      </section>}

      {s.evaluated && <>
      <section className="panel">
        <h2>4. Ecken und Kanten</h2>
        <p className="muted">Hinten ist vorausgewählt, Kreise sind nur Verdachtsstellen (auch Glanz oder Staub). Die Vorderseite bewertest du selbst.</p>
        <Inspect name="back" side={back!} marks={s.marks} auto={s.auto} onMark={mark} />
        <Inspect name="front" side={front!} marks={s.marks} auto={s.auto} onMark={mark} />
      </section>

      <section className="panel">
        <h2>5. Oberfläche</h2>
        <p className="muted">Kratzer und Dellen erkennt die App nicht. Sieh dir deine Streiflichtfotos oben und die Karte unter der Lampe an.</p>
        {(['front', 'back'] as const).map((side) => <fieldset key={side}><legend>{SIDE[side]}: Gefunden?</legend>
          {DEFECTS.map(([id, text]) => <label className="check" key={id}><input type="checkbox" checked={!!s.defects[`${side}-${id}`]} onChange={(e) => set({ defects: { ...s.defects, [`${side}-${id}`]: e.target.checked } })} /> {text}</label>)}
        </fieldset>)}
        <label className="check"><input type="checkbox" checked={s.surfaceDone} onChange={(e) => set({ surfaceDone: e.target.checked })} /> <b>Beide Seiten im schrägen Licht geprüft, alles Gefundene ist angehakt</b></label>
      </section>

      <section className="panel">
        <h2>6. Ergebnis</h2>
        {!done ? <>
          <p className="grade">Vorläufig: {result.grade < 10 ? <>eher <b>keine 10</b></> : <>noch <b>offen</b></>}</p>
          <p className="notice">Noch für dich zu tun:</p>
          <ul className="findings">
            {frontOpen > 0 && <li>Vorderseite: {frontOpen} Ecken/Kanten bewerten (Abschnitt 4)</li>}
            {backOpen > 0 && <li>Rückseite: {backOpen} Ecken/Kanten bewerten (Abschnitt 4)</li>}
            {s.auto.length > 0 && <li>{s.auto.length} automatische Haken auf der Rückseite kontrollieren</li>}
            {!s.surfaceDone && <li>Oberfläche ansehen und bestätigen (Abschnitt 5)</li>}
          </ul>
          {s.auto.length > 0 && <button className="secondary full" onClick={() => set({ auto: [] })}>Ich habe die automatischen Haken kontrolliert</button>}
        </> : <>
          <p className="grade">{result.candidate && !result.borderline ? <>Möglicher <b>10er</b></> : result.grade === 10 ? <>10 <b>unsicher</b></> : <>Eher <b>keine 10</b></>}</p>
          <p className="grade">Nach PSA-Maßstab etwa {low === result.grade ? (result.grade === 10 ? '10' : `${Math.max(1, result.grade - 1)}–${result.grade}`) : `${low}–${result.grade}`}</p>
          {s.service === 'aog' && <p className="muted">Eine AOG-Note kann die App nicht vorhersagen.</p>}
        </>}
        {result.findings.length > 0 && <><h2>Gefundene Fehler ({result.findings.length})</h2>
          <ul className="findings">{result.findings.map((f) => {
            const [side, id] = f.key?.split('-') ?? [];
            const crops = f.key ? (side === 'front' ? front : back)?.crops?.[id] : undefined;
            return <li key={f.text}>{f.text} <small>(höchstens {f.cap})</small>{crops && <div className={crops.length === 1 ? 'crop corner' : 'crop'}>{crops.map((c, n) => <img key={n} src={c.url} alt="" />)}</div>}</li>;
          })}</ul></>}
        {done && !result.findings.length && <p>Keine Fehler gefunden.</p>}
        {result.borderline && <p className="notice">Die Zentrierung vorn liegt an der Grenze (55/45). Miss noch einmal mit einem zweiten Foto.</p>}
        {done && <p className="muted">Haarfeine Kratzer und flache Dellen können trotzdem unentdeckt bleiben. AOG gewichtet anders und veröffentlicht keine Zentrierungsgrenzen.</p>}
        <button className="secondary full" onClick={async () => {
          setShareError('');
          const keys = result.findings.flatMap((f) => (f.key ? [f.key] : []));
          try { await collage(front!, back!, keys, [done ? `Einschätzung der App: bis ${result.grade}` : 'Noch nicht vollständig geprüft', ...result.findings.map((f) => f.text)]); }
          catch (e) { if ((e as Error).name !== 'AbortError') setShareError('Das Bild konnte nicht erstellt werden.'); }
        }}>Prüfbild für zweite Meinung speichern</button>
        {shareError && <p className="error">{shareError}</p>}
      </section>
      </>}

      <section className="panel">
        <h2>7. Lohnt es sich?</h2>
        <p className="muted">Grading kostet Geld und lohnt nur, wenn die gegradete Karte deutlich mehr bringt. Trag ein, wofür die Karte ohne und mit Note verkauft wird – diese Preise kennt die App nicht, schau bei verkauften Angeboten nach. Gebühr und Versand sind Richtwerte.</p>
        <div className="segmented">{(['aog', 'psa'] as const).map((v) => <button key={v} className={s.service === v ? 'active' : ''} aria-pressed={s.service === v} onClick={() => set({ service: v, fee: FEES[v] })}>{v.toUpperCase()}</button>)}</div>
        <div className="offer-inputs">
          {(s.service === 'aog'
            ? [['raw', 'Wert ungegradet (€)'], ['graded', 'Verkaufspreis als AOG-Slab (€)'], ['fee', 'Grading-Gebühr (€)'], ['shipping', 'Versand hin und zurück (€)']] as const
            : [['raw', 'Wert ungegradet (€)'], ['g10', 'Preis als PSA 10 (€)'], ['g9', 'Preis als PSA 9 (€)'], ['g8', 'Preis als PSA 8 (€)'], ['p10', 'Deine Chance auf 10 (%)'], ['p9', 'Deine Chance auf 9 (%)'], ['fee', 'Grading-Gebühr (€)'], ['shipping', 'Versand hin und zurück (€)']] as const
          ).map(([k, label]) => <label key={k}><small>{label}</small><input inputMode="decimal" value={s[k]} onChange={(e) => set({ [k]: e.target.value })} /></label>)}
        </div>
        {s.service === 'aog' && money(s.graded) > 0 && money(s.raw) > 0 && <p className={gain > 0 ? 'positive' : 'negative'}>{gain > 0 ? 'Mehrwert' : 'Verlust'}: <b>{euro(Math.abs(gain))}</b> gegenüber dem Verkauf ohne Grading (vor Verkaufsgebühren).</p>}
        {s.service === 'psa' && <>
          <p className="muted">Die Chancen schätzt du selbst{done ? `; deine Prüfung ergab höchstens ${result.grade}` : ''}. Der Rest bis 100 % zählt als „8 oder schlechter“.</p>
          {percentIn(s.p10) + percentIn(s.p9) > 100 && <p className="error">Beide Chancen zusammen dürfen höchstens 100 % sein.</p>}
          {chance && <p className={chance.gain > 0 ? 'positive' : 'negative'}>Im Schnitt {chance.gain > 0 ? 'Mehrwert' : 'Verlust'}: <b>{euro(Math.abs(chance.gain))}</b> (vor Verkaufsgebühren). Mit <b>{chance.loss} %</b> Wahrscheinlichkeit stehst du schlechter da als ohne Grading.</p>}
        </>}
        <p className="muted">{s.service === 'aog'
          ? 'AOG Standard ab 23,90 € bis 100 € Kartenwert (höher: 26,90 € bis 250 €, 36,90 € bis 500 €), Rückversand 6,99 €; Hinversand kommt dazu.'
          : 'PSA: 40 € ist nur ein Platzhalter nach dem US-Preis (Value 39,99 $). Europa-Preis, Versand, Zoll und Mitgliedschaft vor dem Einschicken auf psacard.com prüfen.'}</p>
        <a className="secondary full" target="_blank" rel="noreferrer" href={`https://www.ebay.de/sch/i.html?LH_Sold=1&LH_Complete=1&_nkw=${encodeURIComponent(`pokemon ${s.service === 'aog' ? 'AOG' : 'PSA'} ${s.service === 'psa' ? '10' : ''}`)}`}>Verkaufte gegradete Karten auf eBay (Kartenname ergänzen)</a>
      </section>
      <button className="secondary full" onClick={newCard}>Nächste Karte</button>
    </>
  );
}
