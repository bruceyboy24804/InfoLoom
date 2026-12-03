import React, { FC, useEffect, useRef } from 'react';
import Chart from 'chart.js/auto';
import type { ChartConfiguration } from 'chart.js';
import ChartDataLabels from 'chartjs-plugin-datalabels';
import { useLocalization } from 'cs2/l10n';
import { BAND_COLORS, LeisureSummary, MAX_WELLBEING, WELLBEING_STEP, bandBounds, bandOf } from 'mods/domain/leisureData';
import { formatNumber, text } from 'mods/domain/panelText';
import { leisureKey } from './LeisureCharts';
import styles from './Leisure.module.scss';

// The satisfaction histogram on Chart.js, the same library the Demographics panel draws with.

const PERCENT = 100;
const MIN_LABEL_PERCENT = 0.5;
const EMPTY_BAR_ALPHA = '59'; // ~35% opacity, appended to the band's hex colour
const FONT = 'Overpass';
const TEXT_COLOR = 'rgba(255, 255, 255, 0.75)';
const GRID_COLOR = 'rgba(255, 255, 255, 0.1)';
const CHART_HEIGHT = 480;
const LABEL_PAD_TOP = 36;
const BAR_FILL = 0.92;
const SMALL_FONT = 20;
const AXIS_FONT = 22;
const TITLE_FONT = 24;
const BODY_FONT = 22;
const MAX_TICKS = 9;
const LABEL_OFFSET = 2;
const TIP_PADDING = 14;

interface ChartInput {
  readonly labels: readonly string[];
  readonly counts: readonly number[];
  readonly colors: readonly string[];
  readonly total: number;
  readonly axisTitle: string;
  readonly citizensWord: string;
  readonly ofResidentsWord: string;
}

const datasetOf = (input: ChartInput): ChartConfiguration<'bar'>['data'] => ({
  labels: [...input.labels],
  datasets: [
    {
      data: [...input.counts],
      backgroundColor: input.colors.map((color, bin) => (input.counts[bin] > 0 ? color : `${color}${EMPTY_BAR_ALPHA}`)),
      borderWidth: 0,
      barPercentage: BAR_FILL,
      categoryPercentage: 1,
      minBarLength: 1,
    },
  ],
});

const shareOf = (count: number, total: number): number => (total > 0 ? (count / total) * PERCENT : 0);

const configOf = (input: ChartInput): ChartConfiguration<'bar'> => ({
  type: 'bar',
  data: datasetOf(input),
  plugins: [ChartDataLabels],
  options: {
    responsive: false,
    maintainAspectRatio: false,
    animation: { duration: 0 },
    layout: { padding: { top: LABEL_PAD_TOP } },
    scales: {
      x: {
        grid: { display: false },
        ticks: { color: TEXT_COLOR, font: { size: SMALL_FONT, family: FONT }, maxRotation: 0, autoSkip: true, maxTicksLimit: MAX_TICKS },
        title: { display: true, text: input.axisTitle, color: TEXT_COLOR, font: { size: AXIS_FONT, family: FONT } },
      },
      y: {
        beginAtZero: true,
        grid: { color: GRID_COLOR },
        ticks: { color: TEXT_COLOR, font: { size: SMALL_FONT, family: FONT }, precision: 0 },
      },
    },
    plugins: {
      legend: { display: false },
      title: { display: false },
      datalabels: {
        anchor: 'end',
        align: 'end',
        offset: LABEL_OFFSET,
        color: TEXT_COLOR,
        font: { size: SMALL_FONT, family: FONT },
        display: context => shareOf(Number(context.dataset.data[context.dataIndex]), input.total) >= MIN_LABEL_PERCENT,
        formatter: (value: number) => {
          const share = shareOf(value, input.total);
          return `${share < 1 ? '<1' : Math.round(share)}%`;
        },
      },
      tooltip: {
        backgroundColor: '#171d2b',
        titleFont: { weight: 'bold', size: TITLE_FONT, family: FONT },
        bodyFont: { size: BODY_FONT, family: FONT },
        padding: TIP_PADDING,
        displayColors: false,
        callbacks: {
          title: items => `${input.axisTitle} ${items[0]?.label ?? ''}`,
          label: item => {
            const count = Number(item.raw) || 0;
            return `${formatNumber(count)} ${input.citizensWord} (${Math.round(shareOf(count, input.total))}% ${input.ofResidentsWord})`;
          },
        },
      },
    },
  },
});

const binLabel = (bin: number): string => {
  const from = Math.round(((bin * WELLBEING_STEP) / MAX_WELLBEING) * PERCENT);
  const to = Math.round((((bin + 1) * WELLBEING_STEP) / MAX_WELLBEING) * PERCENT);
  return `${from}–${to}%`;
};

export const SatisfactionHistogram: FC<{ readonly summary: LeisureSummary }> = ({ summary }) => {
  const { translate } = useLocalization();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<Chart<'bar'> | null>(null);

  const bounds = bandBounds(summary.wellbeingThreshold);
  const input: ChartInput = {
    labels: summary.bins.map((_, bin) => binLabel(bin)),
    counts: summary.bins,
    colors: summary.bins.map((_, bin) => BAND_COLORS[bandOf(bin * WELLBEING_STEP, bounds)]),
    total: summary.bins.reduce((sum, count) => sum + count, 0),
    axisTitle: text(translate, leisureKey('AxisTitle'), 'Satisfaction with leisure'),
    citizensWord: text(translate, leisureKey('Citizens'), 'citizens'),
    ofResidentsWord: text(translate, leisureKey('OfResidents'), 'of residents'),
  };

  // Create once; later renders swap the data and options in place (as DemographicsChart does).
  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return undefined;
    canvas.width = Math.max(1, container.clientWidth);
    canvas.height = CHART_HEIGHT;
    const context = canvas.getContext('2d');
    if (!context) return undefined;
    chartRef.current = new Chart(context, configOf(input));

    // A 0 x 0 canvas throws on resize inside Cohtml, so only resize to a real size.
    const observer = new ResizeObserver(entries => {
      const width = entries[0]?.contentRect.width ?? 0;
      if (width > 0 && chartRef.current) {
        chartRef.current.resize(width, CHART_HEIGHT);
      }
    });
    observer.observe(container);
    return () => {
      observer.disconnect();
      chartRef.current?.destroy();
      chartRef.current = null;
    };
  }, []);

  useEffect(() => {
    const chart = chartRef.current;
    if (!chart) return;
    const next = configOf(input);
    chart.data = next.data;
    chart.options = next.options ?? {};
    chart.update('none');
  });

  return (
    <div className={styles.histogramHolder} ref={containerRef} style={{ height: `${CHART_HEIGHT}px` }}>
      <canvas ref={canvasRef} style={{ display: 'block' }} />
    </div>
  );
};
