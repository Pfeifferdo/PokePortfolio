import { Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { dateDe, euro } from '../lib/format';

type Point = { date: string; value: number; cost?: number | null };

/** Zeitachse maßstabsgetreu (nicht: ein Punkt = gleicher Abstand). */
export function ValueChart({ data, valueLabel, format = euro }: { data: Point[]; valueLabel: string; format?: (cents: number) => string }) {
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
            formatter={(v, key) => [format(Number(v)), key === 'cost' ? 'Einstand' : valueLabel]} />
          {hasCost && <Line dataKey="cost" type="stepAfter" stroke="#8f8d9b" strokeDasharray="4 4" strokeWidth={1.5} dot={false} isAnimationActive={false} />}
          <Line dataKey="value" type="linear" stroke="#c58cff" strokeWidth={2.5} dot={rows.length < 20 ? { r: 3, fill: '#c58cff' } : false} isAnimationActive={false} />
        </LineChart>
      </ResponsiveContainer>
    </figure>
  );
}
