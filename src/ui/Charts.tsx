import { Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { dateDe, euro } from '../lib/format';

type Point = { date: string; value: number; cost?: number | null };

/** Zeitachse maßstabsgetreu (nicht: ein Punkt = gleicher Abstand). */
export function ValueChart({ data, valueLabel }: { data: Point[]; valueLabel: string }) {
  const rows = data.map((d) => ({ ...d, t: Date.parse(d.date) }));
  const hasCost = rows.some((r) => r.cost != null);
  return (
    <figure className="chart">
      <div className="legend"><span><i className="dot value" />{valueLabel}</span>{hasCost && <span><i className="dot cost" />Einstand</span>}</div>
      <ResponsiveContainer width="100%" height={180}>
        <LineChart data={rows} margin={{ top: 8, right: 8, left: 8, bottom: 0 }}>
          <XAxis dataKey="t" type="number" domain={['dataMin', 'dataMax']} stroke="#8f8d9b" tickLine={false} axisLine={false}
            tick={{ fontSize: 11 }} minTickGap={40} tickFormatter={(t) => new Date(t).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: '2-digit' })} />
          <YAxis hide domain={['auto', 'auto']} />
          <Tooltip contentStyle={{ background: '#24252f', border: '1px solid #383946', borderRadius: 10, fontSize: 12 }}
            labelFormatter={(t) => dateDe(new Date(Number(t)).toISOString())}
            formatter={(v, key) => [euro(Number(v)), key === 'cost' ? 'Einstand' : valueLabel]} />
          {hasCost && <Line dataKey="cost" type="stepAfter" stroke="#8f8d9b" strokeDasharray="4 4" strokeWidth={1.5} dot={false} isAnimationActive={false} />}
          <Line dataKey="value" type="linear" stroke="#c58cff" strokeWidth={2.5} dot={rows.length < 20 ? { r: 3, fill: '#c58cff' } : false} isAnimationActive={false} />
        </LineChart>
      </ResponsiveContainer>
    </figure>
  );
}

const SERIES = { us: ['US-Markt', '#8f8d9b'], cm: ['Cardmarket', '#c58cff'], mine: ['Dein Wert', '#8fe0b0'] } as const;

export function MarketChart({ rows }: { rows: { date: string; us?: number; cm?: number; mine?: number }[] }) {
  const data = rows.map((r) => ({ ...r, t: Date.parse(r.date) }));
  const keys = (Object.keys(SERIES) as (keyof typeof SERIES)[]).filter((k) => rows.some((r) => r[k] != null));
  return (
    <figure className="chart">
      <div className="legend">{keys.map((k) => <span key={k}><i className="dot" style={{ background: SERIES[k][1] }} />{SERIES[k][0]}</span>)}</div>
      <ResponsiveContainer width="100%" height={220}>
        <LineChart data={data} margin={{ top: 8, right: 8, left: 8, bottom: 0 }}>
          <XAxis dataKey="t" type="number" domain={['dataMin', 'dataMax']} stroke="#8f8d9b" tickLine={false} axisLine={false}
            tick={{ fontSize: 11 }} minTickGap={40} tickFormatter={(t) => new Date(t).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: '2-digit' })} />
          <YAxis width={58} domain={['auto', 'auto']} stroke="#8f8d9b" tickLine={false} axisLine={false} tick={{ fontSize: 11 }}
            tickFormatter={(v) => `${(v / 100).toLocaleString('de-DE', { maximumFractionDigits: v < 1000 ? 2 : 0 })}\u00a0€`} />
          <Tooltip contentStyle={{ background: '#24252f', border: '1px solid #383946', borderRadius: 10, fontSize: 12 }}
            labelFormatter={(t) => dateDe(new Date(Number(t)).toISOString())}
            formatter={(v, key) => [euro(Number(v)), SERIES[key as keyof typeof SERIES][0]]} />
          {keys.map((k) => <Line key={k} dataKey={k} stroke={SERIES[k][1]} strokeWidth={2.5} connectNulls isAnimationActive={false}
            dot={data.filter((r) => r[k] != null).length < 20 ? { r: 3, fill: SERIES[k][1] } : false} />)}
        </LineChart>
      </ResponsiveContainer>
    </figure>
  );
}

/** Typischer Verlauf einer Art gegen dieses Produkt (Monat 1 nach Erscheinen = 100). */
export function CurveChart({ rows }: { rows: { month: number; typical?: number; own?: number }[] }) {
  const label = (key: unknown) => (key === 'own' ? 'Dieses Produkt' : 'Typisch (Median)');
  return (
    <figure className="chart">
      <div className="legend"><span><i className="dot" style={{ background: '#8f8d9b' }} />{label('typical')}</span><span><i className="dot value" />{label('own')}</span></div>
      <ResponsiveContainer width="100%" height={180}>
        <LineChart data={rows} margin={{ top: 8, right: 8, left: 8, bottom: 0 }}>
          <XAxis dataKey="month" type="number" domain={['dataMin', 'dataMax']} stroke="#8f8d9b" tickLine={false} axisLine={false} tick={{ fontSize: 11 }} tickFormatter={(m) => `M${m}`} />
          <YAxis width={36} domain={['auto', 'auto']} stroke="#8f8d9b" tickLine={false} axisLine={false} tick={{ fontSize: 11 }} />
          <Tooltip contentStyle={{ background: '#24252f', border: '1px solid #383946', borderRadius: 10, fontSize: 12 }}
            labelFormatter={(m) => `Monat ${m} nach Erscheinen`} formatter={(v, key) => [Number(v), label(key)]} />
          <Line dataKey="typical" stroke="#8f8d9b" strokeWidth={2} dot={false} connectNulls isAnimationActive={false} />
          <Line dataKey="own" stroke="#c58cff" strokeWidth={2.5} dot={false} connectNulls isAnimationActive={false} />
        </LineChart>
      </ResponsiveContainer>
    </figure>
  );
}
