import React, { FC } from 'react';
import classNames from 'classnames';
import { useLocalization } from 'cs2/l10n';
import {
  BAND_COLORS,
  LEISURE_GRID_SIDE,
  LeisureSummary,
  MAX_WELLBEING,
  WELLBEING_STEP,
  bandBounds,
  bandOf,
  gridCells,
  inSeekZone,
  range,
} from 'mods/domain/leisureData';
import { asPercent, formatNumber, text } from 'mods/domain/panelText';
import { SvgChart } from 'mods/svg/SvgChart';
import { ChartViewport } from 'mods/svg/svgKit';
import styles from './Leisure.module.scss';

// The leisure charts drawn as SVG on the game's chart kit, the way TransitPlanner draws its own:
// a dark well, marks placed from the viewport's pixel size, and a tooltip that follows the cursor.

export const leisureKey = (name: string): string => `InfoLoomTwo.LeisurePanel[${name}]`;

const PERCENT = 100;
const HALF = 2;
const CELL_BLUE = 'rgb(76, 192, 203)';

// ---- Satisfaction histogram -----------------------------------------------------------------------

const HISTOGRAM_HEIGHT_REM = 170;
const HISTOGRAM_PAD_X_REM = 12;
const HISTOGRAM_TOP_REM = 32;
const HISTOGRAM_BOTTOM_REM = 30;
const BAR_GAP_REM = 1;
const MIN_BAR_REM = 0.5;
const LABEL_RISE_REM = 12;
const LABEL_GAP_REM = 5;
const AXIS_ROW_REM = 18;

interface BinHit {
  readonly bin: number;
}

interface Plot {
  readonly left: number;
  readonly right: number;
  readonly top: number;
  readonly bottom: number;
  readonly width: number;
  readonly height: number;
}

const histogramPlot = (viewport: ChartViewport): Plot => {
  const left = viewport.rem(HISTOGRAM_PAD_X_REM);
  const right = viewport.size.width - left;
  const top = viewport.rem(HISTOGRAM_TOP_REM);
  const bottom = viewport.size.height - viewport.rem(HISTOGRAM_BOTTOM_REM);
  return { left, right, top, bottom, width: right - left, height: bottom - top };
};

const binPercent = (bin: number): { readonly from: number; readonly to: number } => ({
  from: Math.round(((bin * WELLBEING_STEP) / MAX_WELLBEING) * PERCENT),
  to: Math.round((((bin + 1) * WELLBEING_STEP) / MAX_WELLBEING) * PERCENT),
});

export const SatisfactionChart: FC<{ readonly summary: LeisureSummary }> = ({ summary }) => {
  const { translate } = useLocalization();
  const bounds = bandBounds(summary.wellbeingThreshold);
  const tallest = Math.max(...summary.bins, 1);
  const bandOfBin = (bin: number): number => bandOf(bin * WELLBEING_STEP, bounds);

  const render = (viewport: ChartViewport): JSX.Element => {
    const plot = histogramPlot(viewport);
    const slot = plot.width / summary.bins.length;
    const gap = viewport.rem(BAR_GAP_REM);
    const markerX = plot.left + (summary.wellbeingThreshold / MAX_WELLBEING) * plot.width;
    const axisY = plot.bottom + viewport.rem(AXIS_ROW_REM);
    return (
      <>
        <rect className={styles.well} x={0} y={0} width={viewport.size.width} height={viewport.size.height} />
        {summary.bins.map((count, bin) => {
          const barHeight = Math.max((count / tallest) * plot.height, viewport.rem(MIN_BAR_REM));
          return (
            <rect
              key={bin}
              style={{ fill: BAND_COLORS[bandOfBin(bin)] }}
              x={plot.left + bin * slot + gap}
              y={plot.bottom - barHeight}
              width={Math.max(1, slot - gap * HALF)}
              height={barHeight}
            />
          );
        })}
        <line className={styles.baseline} x1={plot.left} x2={plot.right} y1={plot.bottom} y2={plot.bottom} />
        <line className={styles.svgMarker} x1={markerX} x2={markerX} y1={plot.top - viewport.rem(LABEL_GAP_REM)} y2={plot.bottom} />
        <text
          className={styles.svgTextStrong}
          x={markerX - viewport.rem(LABEL_GAP_REM)}
          y={plot.top - viewport.rem(LABEL_RISE_REM)}
          textAnchor="end"
        >
          {`${text(translate, leisureKey('LookingForLeisure'), 'Looking for leisure')}: ${asPercent(summary.inZone, summary.total)}%`}
        </text>
        <text className={styles.svgText} x={plot.left} y={axisY} textAnchor="start">
          {text(translate, leisureKey('AxisLow'), 'Very low')}
        </text>
        <text className={styles.svgText} x={plot.left + plot.width / HALF} y={axisY} textAnchor="middle">
          {text(translate, leisureKey('AxisTitle'), 'Satisfaction with leisure')}
        </text>
        <text className={styles.svgText} x={plot.right} y={axisY} textAnchor="end">
          {text(translate, leisureKey('AxisHigh'), 'Fully satisfied')}
        </text>
      </>
    );
  };

  return (
    <SvgChart<BinHit>
      className={styles.chart}
      heightRem={HISTOGRAM_HEIGHT_REM}
      render={render}
      hitTest={(position, viewport) => {
        const plot = histogramPlot(viewport);
        const bin = Math.floor((position.x - plot.left) / (plot.width / summary.bins.length));
        return position.x >= plot.left && position.x <= plot.right && bin >= 0 && bin < summary.bins.length ? { bin } : null;
      }}
      tooltip={({ bin }) => {
        const { from, to } = binPercent(bin);
        return (
          <div className={styles.tip}>
            <div className={styles.tipTitle}>{`${from}% – ${to}% ${text(translate, leisureKey('Satisfied'), 'satisfied').toLowerCase()}`}</div>
            <div>{`${formatNumber(summary.bins[bin])} ${text(translate, leisureKey('Citizens'), 'citizens')} (${asPercent(summary.bins[bin], summary.total)}%)`}</div>
            {bandOfBin(bin) === 0 && <div>{text(translate, leisureKey('LowNote'), 'Starting to look for leisure')}</div>}
          </div>
        );
      }}
    />
  );
};

// ---- Detail grid ----------------------------------------------------------------------------------

const TOP_ROW = LEISURE_GRID_SIDE - 1;
const ROW_PADDING = 1; // empty quality rows kept above and below the occupied ones
const MIN_ROWS = 5;
const ROW_LABEL_REM = 26;
const CELL_HEIGHT_REM = 24;
const GRID_TOP_REM = 6;
const GRID_AXIS_REM = 24;
const CELL_GAP_REM = 1.5;
const CELL_RADIUS_REM = 3;
const LABEL_DROP_REM = 4;
const COUNTER_ROW_REM = 14;
const CELL_CONTRAST = 0.6;
const CELL_MIN_OPACITY = 0.06;

interface CellHit {
  readonly counter: number;
  readonly quality: number;
}

interface CellRect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** The four sides of a cell: which neighbour lies across it, and the line to draw when it is not in the zone. */
const SIDES: readonly {
  readonly counter: number;
  readonly quality: number;
  readonly line: (cell: CellRect) => readonly [number, number, number, number];
}[] = [
  { counter: -1, quality: 0, line: ({ x, y, height }) => [x, y, x, y + height] },
  { counter: 1, quality: 0, line: ({ x, y, width, height }) => [x + width, y, x + width, y + height] },
  { counter: 0, quality: 1, line: ({ x, y, width }) => [x, y, x + width, y] },
  { counter: 0, quality: -1, line: ({ x, y, width, height }) => [x, y + height, x + width, y + height] },
];

export const DetailGrid: FC<{ readonly summary: LeisureSummary; readonly data: readonly number[] }> = ({ summary, data }) => {
  const { translate } = useLocalization();
  const cells = gridCells(data);
  const tallest = Math.max(...cells.map(cell => cell.citizens), 1);

  // Only the quality rows where citizens are (plus a little margin) are drawn: when nearly everyone
  // shares one quality, the other fifteen rows would be empty space.
  const occupied = cells.filter(cell => cell.citizens > 0).map(cell => cell.quality);
  const lowQuality = occupied.length > 0 ? Math.min(...occupied) : 0;
  const highQuality = occupied.length > 0 ? Math.max(...occupied) : TOP_ROW;
  const missing = Math.max(0, MIN_ROWS - (highQuality - lowQuality + 1 + HALF * ROW_PADDING));
  const bottom = Math.max(0, lowQuality - ROW_PADDING - Math.ceil(missing / HALF));
  const top = Math.min(TOP_ROW, highQuality + ROW_PADDING + Math.floor(missing / HALF));
  const rows = range(top - bottom + 1).map(index => top - index);
  const uniform = occupied.length > 0 && lowQuality === highQuality;
  const heightRem = rows.length * CELL_HEIGHT_REM + GRID_TOP_REM + GRID_AXIS_REM;

  const citizensAt = (counter: number, quality: number): number => cells[quality * LEISURE_GRID_SIDE + counter].citizens;
  const layout = (viewport: ChartViewport): { readonly left: number; readonly top: number; readonly cellWidth: number; readonly cellHeight: number } => {
    const left = viewport.rem(ROW_LABEL_REM);
    return { left, top: viewport.rem(GRID_TOP_REM), cellWidth: (viewport.size.width - left) / LEISURE_GRID_SIDE, cellHeight: viewport.rem(CELL_HEIGHT_REM) };
  };

  const inZone = (counter: number, quality: number): boolean =>
    counter >= 0 && counter < LEISURE_GRID_SIDE && quality >= 0 && quality <= TOP_ROW && inSeekZone(counter, quality, summary);
  /** One path along every edge where the zone meets a cell outside it, so corners join cleanly. */
  const zoneOutline = (
    visibleRows: readonly number[],
    grid: { readonly left: number; readonly top: number; readonly cellWidth: number; readonly cellHeight: number }
  ): string =>
    visibleRows
      .flatMap((quality, row) =>
        range(LEISURE_GRID_SIDE)
          .filter(counter => inZone(counter, quality))
          .flatMap(counter => {
            const cell: CellRect = {
              x: grid.left + counter * grid.cellWidth,
              y: grid.top + row * grid.cellHeight,
              width: grid.cellWidth,
              height: grid.cellHeight,
            };
            return SIDES.filter(side => !inZone(counter + side.counter, quality + side.quality)).map(side => {
              const [x1, y1, x2, y2] = side.line(cell);
              return `M${x1},${y1} L${x2},${y2}`;
            });
          })
      )
      .join(' ');

  const render = (viewport: ChartViewport): JSX.Element => {
    const { left, top: gridTop, cellWidth, cellHeight } = layout(viewport);
    const gap = viewport.rem(CELL_GAP_REM);
    return (
      <>
        <rect className={styles.well} x={0} y={0} width={viewport.size.width} height={viewport.size.height} />
        {rows.map((quality, row) => (
          <text
            key={`q${quality}`}
            className={styles.svgText}
            x={left - viewport.rem(LABEL_DROP_REM)}
            y={gridTop + row * cellHeight + cellHeight / HALF + viewport.rem(LABEL_DROP_REM)}
            textAnchor="end"
          >
            {quality}
          </text>
        ))}
        {rows.flatMap((quality, row) =>
          range(LEISURE_GRID_SIDE).map(counter => {
            const citizens = citizensAt(counter, quality);
            return (
              <rect
                key={`${quality}-${counter}`}
                x={left + counter * cellWidth + gap}
                y={gridTop + row * cellHeight + gap}
                width={cellWidth - gap * HALF}
                height={cellHeight - gap * HALF}
                rx={viewport.rem(CELL_RADIUS_REM)}
                style={{
                  fill: inSeekZone(counter, quality, summary) ? BAND_COLORS[0] : CELL_BLUE,
                  opacity: CELL_MIN_OPACITY + (1 - CELL_MIN_OPACITY) * Math.pow(citizens / tallest, CELL_CONTRAST),
                }}
              />
            );
          })
        )}
        <path className={styles.zoneOutline} d={zoneOutline(rows, { left, top: gridTop, cellWidth, cellHeight })} />
        {range(LEISURE_GRID_SIDE).map(counter => (
          <text
            key={`c${counter}`}
            className={styles.svgText}
            x={left + counter * cellWidth + cellWidth / HALF}
            y={gridTop + rows.length * cellHeight + viewport.rem(COUNTER_ROW_REM)}
            textAnchor="middle"
          >
            {counter}
          </text>
        ))}
      </>
    );
  };

  return (
    <div>
      <div className={styles.detailHelp}>
        {text(
          translate,
          leisureKey('DetailHelp'),
          'Each square is a group of citizens. Left to right: how recently they enjoyed leisure. Bottom to top: how good that leisure was. Brighter squares have more citizens.'
        )}
      </div>
      {uniform && (
        <div className={styles.notice}>
          {`${text(translate, leisureKey('QualityUniformA'), 'Every citizen currently has the same leisure quality:')} ${lowQuality}. ${text(translate, leisureKey('QualityUniformB'), 'It changes as citizens visit leisure places.')}`}
        </div>
      )}
      <div className={styles.chartHolder}>
        <SvgChart<CellHit>
          className={styles.chart}
          heightRem={heightRem}
          render={render}
          hitTest={(position, viewport) => {
            const { left, top: gridTop, cellWidth, cellHeight } = layout(viewport);
            const counter = Math.floor((position.x - left) / cellWidth);
            const row = Math.floor((position.y - gridTop) / cellHeight);
            return counter >= 0 && counter < LEISURE_GRID_SIDE && row >= 0 && row < rows.length ? { counter, quality: rows[row] } : null;
          }}
          tooltip={({ counter, quality }) => {
            const citizens = citizensAt(counter, quality);
            return (
              <div className={styles.tip}>
                <div className={styles.tipTitle}>{`${formatNumber(citizens)} ${text(translate, leisureKey('Citizens'), 'citizens')} (${asPercent(citizens, summary.total)}%)`}</div>
                <div>
                  {inSeekZone(counter, quality, summary)
                    ? text(translate, leisureKey('CellLooking'), 'Running low, looking for leisure')
                    : text(translate, leisureKey('CellNotLooking'), 'Not looking for leisure right now')}
                </div>
              </div>
            );
          }}
        />
      </div>
      <div className={styles.keyRow}>
        <div className={styles.keyItem}>
          <div className={classNames(styles.keySwatch, styles.keyZone)} />
          {text(translate, leisureKey('LookingForLeisure'), 'Looking for leisure')}
        </div>
        <div className={styles.keyItem}>
          <div className={styles.keySwatch} />
          {text(translate, leisureKey('KeyNotLooking'), 'Not looking')}
        </div>
      </div>
      <div className={styles.gridAxis}>
        <span>{text(translate, leisureKey('GridAxisX'), 'Across: needs leisure now → just enjoyed leisure (0 to 15)')}</span>
        <span>{text(translate, leisureKey('GridAxisY'), 'Down the side: quality of leisure so far. Only rows near where citizens are are shown.')}</span>
      </div>
    </div>
  );
};
