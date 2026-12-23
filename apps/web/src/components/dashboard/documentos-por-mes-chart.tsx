'use client';

import { TrendingUp } from 'lucide-react';
import { Area, AreaChart, CartesianGrid, LabelList, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { DashboardDocumentosPorMes } from '@ged/types';
import { ChartCard } from './chart-card';
import { CHART_COLORS } from './chart-colors';

const TITULO = 'Documentos criados por mês';

const MESES_ABREV = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'] as const;

function formatMes(mes: string): string {
  const [ano, mesNumero] = mes.split('-');
  const indice = Number(mesNumero) - 1;
  const abrev = MESES_ABREV[indice] ?? mes;
  return `${abrev}/${(ano ?? '').slice(2)}`;
}

const formatTotal = (total: unknown): string => Number(total).toLocaleString('pt-BR');

interface DocumentosPorMesChartProps {
  readonly data: readonly DashboardDocumentosPorMes[];
  readonly className?: string;
}

/** Evolução no tempo, uma série só: linha com o valor em cada ponto, sem legenda. */
export function DocumentosPorMesChart({ data, className }: DocumentosPorMesChartProps) {
  return (
    <ChartCard
      title={TITULO}
      icon={TrendingUp}
      className={className}
      empty={
        data.every(({ total }) => total === 0) &&
        `Nenhum documento criado nos últimos ${data.length} meses.`
      }
    >
      {/* O desenho é só visual; a lista abaixo é a versão em texto. */}
      <div className="h-64" aria-hidden="true">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={[...data]} margin={{ top: 24, right: 24, bottom: 0, left: -16 }} accessibilityLayer={false}>
            <CartesianGrid stroke={CHART_COLORS.grid} vertical={false} />
            <XAxis
              dataKey="mes"
              tickFormatter={formatMes}
              tickLine={false}
              axisLine={false}
              tick={{ fill: CHART_COLORS.axis, fontSize: 13 }}
            />
            <YAxis
              allowDecimals={false}
              tickFormatter={formatTotal}
              tickLine={false}
              axisLine={false}
              tick={{ fill: CHART_COLORS.axis, fontSize: 13 }}
            />
            <Tooltip
              cursor={{ stroke: CHART_COLORS.grid, strokeWidth: 1 }}
              contentStyle={{
                background: CHART_COLORS.tooltipBg,
                border: `1px solid ${CHART_COLORS.tooltipBorder}`,
                borderRadius: 8,
              }}
              labelStyle={{ color: CHART_COLORS.tooltipText }}
              itemStyle={{ color: CHART_COLORS.tooltipText }}
              labelFormatter={(label) => formatMes(String(label))}
              formatter={(value) => [formatTotal(value), 'Documentos']}
            />
            <Area
              type="linear"
              dataKey="total"
              stroke={CHART_COLORS.series}
              strokeWidth={2}
              fill={CHART_COLORS.series}
              fillOpacity={0.1}
              dot={{ r: 4, fill: CHART_COLORS.series, fillOpacity: 1, strokeWidth: 0 }}
              activeDot={{ r: 6, stroke: CHART_COLORS.surface, strokeWidth: 2 }}
              isAnimationActive={false}
            >
              <LabelList
                dataKey="total"
                position="top"
                offset={10}
                formatter={formatTotal}
                fill={CHART_COLORS.value}
                fontSize={13}
              />
            </Area>
          </AreaChart>
        </ResponsiveContainer>
      </div>
      <ul aria-label={TITULO} className="sr-only">
        {data.map(({ mes, total }) => (
          <li key={mes}>{`${formatMes(mes)}: ${formatTotal(total)}`}</li>
        ))}
      </ul>
    </ChartCard>
  );
}
