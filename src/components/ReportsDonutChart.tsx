import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts';
import { formatCurrency } from '../utils/arabic';

/**
 * The fleet-distribution donut from Reports, kept in its own file so the
 * chart library (vendor-charts) only loads when a chart section actually
 * renders — ReportsView pulls this in with React.lazy. The legend beside
 * the donut stays in ReportsView; this is only the ring, its tooltip and
 * the total in the middle.
 */

export interface DonutSlice {
  id: string;
  name: string;
  plate?: string;
  value: number;
  percentage: number;
  color: string;
}

export interface ReportsDonutChartProps {
  data: DonutSlice[];
  /** Tooltip label for the value, e.g. «الصافي:» or «التشغيل:». */
  valueLabel: string;
  centerLabel: string;
  centerValue: number;
  /** The vehicles tab shows a «100%» badge under the total; the summary does not. */
  showPercentBadge?: boolean;
}

export default function ReportsDonutChart({
  data,
  valueLabel,
  centerLabel,
  centerValue,
  showPercentBadge = false,
}: ReportsDonutChartProps) {
  const slices = data.filter((d) => d.value > 0);
  return (
    <div className="relative w-full lg:w-[320px] h-[260px] flex items-center justify-center shrink-0">
      <ResponsiveContainer width="100%" height="100%">
        <PieChart>
          <Pie
            data={slices}
            dataKey="value"
            nameKey="name"
            cx="50%"
            cy="50%"
            innerRadius={65}
            outerRadius={105}
            paddingAngle={3}
            stroke="#ffffff"
            strokeWidth={2}
          >
            {slices.map((entry) => (
              <Cell key={`cell-${entry.id}`} fill={entry.color} />
            ))}
          </Pie>
          <Tooltip
            content={({ active, payload }: any) => {
              if (active && payload && payload.length) {
                const d = payload[0].payload;
                return (
                  <div className="bg-brand-800 text-white p-2.5 rounded-xl shadow-sm border border-slate-800 text-xs text-right font-sans min-w-[150px]">
                    <div className="flex items-center justify-between gap-2 border-b border-slate-700 pb-1 mb-1.5">
                      <span className="font-bold text-slate-700">{d.name}</span>
                      {d.plate && <span className="font-mono text-2xs text-slate-300">({d.plate})</span>}
                    </div>
                    <div className="flex items-center justify-between gap-3 text-slate-200">
                      <span>{valueLabel}</span>
                      <span className="font-mono font-bold text-white">{formatCurrency(d.value)}</span>
                    </div>
                    <div className="flex items-center justify-between gap-3 text-slate-400 font-bold mt-1">
                      <span>النسبة:</span>
                      <span className="font-mono font-bold">{d.percentage.toFixed(1)}%</span>
                    </div>
                  </div>
                );
              }
              return null;
            }}
          />
        </PieChart>
      </ResponsiveContainer>

      {/* Donut Center Display */}
      <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
        <span className="text-[11px] text-slate-500 font-bold">{centerLabel}</span>
        <span
          className={`${
            showPercentBadge ? 'text-sm sm:text-base' : 'text-xs sm:text-sm'
          } font-bold font-mono text-ink mt-0.5`}
        >
          {formatCurrency(centerValue)}
        </span>
        {showPercentBadge && (
          <span className="text-[11px] text-slate-800 font-bold bg-canvas px-2 py-0.5 rounded-full mt-1 border border-line">
            100%
          </span>
        )}
      </div>
    </div>
  );
}
