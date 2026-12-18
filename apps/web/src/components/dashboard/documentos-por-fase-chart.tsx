'use client';

import { FileStack } from 'lucide-react';
import { Cell, Legend, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts';
import { useChartPalette } from './chart-colors';

interface DashboardFaseCounts {
  readonly corrente: number;
  readonly intermediaria: number;
  readonly permanente: number;
}

interface DocumentosPorFaseChartProps {
  readonly data: DashboardFaseCounts;
}

/**
 * Part-to-whole with 3 slices (one per Fase) → donut, categorical color job (a pie has
 * no axis, so color IS the identity channel — hence the mandatory legend).
 */
export function DocumentosPorFaseChart({ data }: DocumentosPorFaseChartProps) {
  const { categorical, chrome } = useChartPalette();
  const total = data.corrente + data.intermediaria + data.permanente;

  const slices = [
    { key: 'corrente', name: 'Corrente', value: data.corrente, color: categorical.indigo },
    { key: 'intermediaria', name: 'Intermediária', value: data.intermediaria, color: categorical.cyan },
    { key: 'permanente', name: 'Permanente', value: data.permanente, color: categorical.violet },
  ];

  return (
    <div className="flex flex-col rounded-card border border-border glass p-6 shadow-sm transition-all hover:shadow-lg">
      <h3 className="mb-4 font-bold text-foreground">Documentos por Fase</h3>

      {total === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-2 py-8 text-muted-foreground">
          <FileStack className="h-8 w-8" strokeWidth={1.5} aria-hidden="true" />
          <p className="text-sm">Nenhum documento cadastrado.</p>
        </div>
      ) : (
        <div className="h-72">
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie
                data={slices}
                dataKey="value"
                nameKey="name"
                innerRadius="55%"
                outerRadius="85%"
                paddingAngle={2}
                stroke={chrome.surface}
                strokeWidth={2}
                isAnimationActive={false}
              >
                {slices.map((slice) => (
                  <Cell key={slice.key} fill={slice.color} />
                ))}
              </Pie>
              <Tooltip
                contentStyle={{ background: chrome.tooltipBg, border: `1px solid ${chrome.tooltipBorder}`, borderRadius: 8 }}
                labelStyle={{ color: chrome.tooltipText }}
                itemStyle={{ color: chrome.tooltipText }}
                formatter={(value) => [value, 'Documentos']}
              />
              {/* O Recharts pinta o texto com a cor da fatia, que não garante 4,5:1; o círculo já a mostra. */}
              <Legend
                iconType="circle"
                wrapperStyle={{ fontSize: 13 }}
                formatter={(name) => <span style={{ color: chrome.axis }}>{name}</span>}
              />
            </PieChart>
          </ResponsiveContainer>
        </div>
      )}
    </div>
  );
}
