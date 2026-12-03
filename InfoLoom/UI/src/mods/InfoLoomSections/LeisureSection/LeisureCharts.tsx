import React, { FC } from 'react';
import classNames from 'classnames';
import { useLocalization } from 'cs2/l10n';
import {
  BAND_COLORS,
  LEISURE_GRID_SIDE,
  LeisureSummary,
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

// ---- Detail grid ----------------------------------------------------------------------------------

const TOP_ROW = LEISURE_GRID_SIDE - 1;
const ROW_LABEL_REM = 26;
const CELL_HEIGHT_REM = 17;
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

  // The whole 16 x 16 grid, highest quality at the top.
  const rows = range(LEISURE_GRID_SIDE).map(index => TOP_ROW - index);
  const occupied = cells.filter(cell => cell.citizens > 0).map(cell => cell.quality);
  const lowQuality = occupied.length > 0 ? Math.min(...occupied) : 0;
  const uniform = occupied.length > 0 && lowQuality === Math.max(...occupied);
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
                    ? text(translate, leisureKey('CellLooking'), 'Unsatisfied, looking for leisure')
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
        <span>{text(translate, leisureKey('GridAxisY'), 'Down the side: quality of leisure so far (0 to 15)')}</span>
      </div>
    </div>
  );
};
