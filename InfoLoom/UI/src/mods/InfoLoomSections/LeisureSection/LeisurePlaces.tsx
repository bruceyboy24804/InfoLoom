import React, { FC, useState } from 'react';
import classNames from 'classnames';
import { useValue } from 'cs2/api';
import { useLocalization } from 'cs2/l10n';
import {
  LeisureParkNames,
  LeisureParks,
  LeisureTypes,
  LeisureVenueNames,
  LeisureVenues,
} from 'mods/bindings';
import { BAND_COLORS, LeisureSummary } from 'mods/domain/leisureData';
import { ParkRow, TextKey, VenueRow, buildParks, buildTypes, buildVenues } from 'mods/domain/leisureVenues';
import { asPercent, formatNumber, text } from 'mods/domain/panelText';
import { SvgChart } from 'mods/svg/SvgChart';
import { ChartViewport } from 'mods/svg/svgKit';
import { leisureKey } from './LeisureCharts';
import styles from './Leisure.module.scss';

const PERCENT = 100;
const HALF = 2;
const TYPES_SHOWN = 8;
const VENUES_SHOWN = 25;
const STAR_COUNT = 5;

// ---- Effect on happiness gauge --------------------------------------------------------------------

// The game's own range for the leisure happiness effect (see LeisureConfigPrefab.m_LeisureWellbeingCurve).
const MIN_EFFECT = -8;
const MAX_EFFECT = 7;
const GAUGE_HEIGHT_REM = 54;
const GAUGE_PAD_REM = 14;
const GAUGE_BAR_TOP_REM = 24;
const GAUGE_BAR_HEIGHT_REM = 6;
const GAUGE_LABEL_GAP_REM = 16;
const VALUE_GAP_REM = 9;
const DOT_RADIUS_REM = 6;
const TICK_HALF_REM = 6;
const BAND_TICK_HALF_WIDTH_REM = 2;
const BAND_TICK_HALF_HEIGHT_REM = 7;
const NEUTRAL_FILL = 'rgba(255, 255, 255, 0.1)';

const clamp = (value: number, low: number, high: number): number => Math.min(high, Math.max(low, value));

export const HappinessGauge: FC<{ readonly summary: LeisureSummary }> = ({ summary }) => {
  const { translate } = useLocalization();
  const effect = clamp(summary.meanHappinessEffect, MIN_EFFECT, MAX_EFFECT);

  const render = (viewport: ChartViewport): JSX.Element => {
    const { rem } = viewport;
    const left = rem(GAUGE_PAD_REM);
    const width = viewport.size.width - left * HALF;
    const at = (value: number): number => left + ((value - MIN_EFFECT) / (MAX_EFFECT - MIN_EFFECT)) * width;
    const top = rem(GAUGE_BAR_TOP_REM);
    const height = rem(GAUGE_BAR_HEIGHT_REM);
    const zero = at(0);
    const markerX = at(effect);
    const centerY = top + height / HALF;
    const colour = effect >= 0 ? BAND_COLORS[BAND_COLORS.length - 1] : BAND_COLORS[0];
    const labelY = top + height + rem(GAUGE_LABEL_GAP_REM);
    const valueText = `${summary.meanHappinessEffect >= 0 ? '+' : ''}${summary.meanHappinessEffect.toFixed(1)}`;
    return (
      <>
        <rect x={left} y={top} width={width} height={height} rx={height / HALF} style={{ fill: NEUTRAL_FILL }} />
        <rect x={Math.min(zero, markerX)} y={top} width={Math.abs(markerX - zero)} height={height} style={{ fill: colour }} />
        <line className={styles.baseline} x1={zero} x2={zero} y1={centerY - rem(TICK_HALF_REM)} y2={centerY + rem(TICK_HALF_REM)} />
        {summary.bandEffects.map((bandEffect, band) =>
          bandEffect === null ? null : (
            <rect
              key={band}
              x={at(clamp(bandEffect, MIN_EFFECT, MAX_EFFECT)) - rem(BAND_TICK_HALF_WIDTH_REM)}
              y={centerY - rem(BAND_TICK_HALF_HEIGHT_REM)}
              width={rem(BAND_TICK_HALF_WIDTH_REM) * HALF}
              height={rem(BAND_TICK_HALF_HEIGHT_REM) * HALF}
              rx={rem(1)}
              style={{ fill: BAND_COLORS[band], stroke: 'var(--panelColorDark)', strokeWidth: rem(1) }}
            />
          )
        )}
        <circle cx={markerX} cy={centerY} r={rem(DOT_RADIUS_REM)} style={{ fill: colour, stroke: 'var(--panelColorDark)', strokeWidth: rem(HALF) }} />
        <text className={styles.svgValue} x={markerX} y={top - rem(VALUE_GAP_REM)} textAnchor="middle" style={{ fill: colour }}>
          {valueText}
        </text>
        <text className={styles.svgText} x={left} y={labelY} textAnchor="start">
          {`${MIN_EFFECT}  ${text(translate, leisureKey('GaugeLowers'), 'Lowers happiness')}`}
        </text>
        <text className={styles.svgText} x={zero} y={labelY} textAnchor="middle">
          0
        </text>
        <text className={styles.svgText} x={left + width} y={labelY} textAnchor="end">
          {`${text(translate, leisureKey('GaugeRaises'), 'Raises happiness')}  +${MAX_EFFECT}`}
        </text>
      </>
    );
  };

  return (
    <div className={styles.chartHolder}>
      <SvgChart className={styles.chart} heightRem={GAUGE_HEIGHT_REM} render={render} />
    </div>
  );
};

// ---- Where citizens are right now ----------------------------------------------------------------

export const TypesList: FC = () => {
  const { translate } = useLocalization();
  const counts = useValue(LeisureTypes.binding);
  const rows = buildTypes(counts).slice(0, TYPES_SHOWN);
  const tallest = Math.max(...rows.map(row => row.visitors), 1);
  if (rows.length === 0) {
    return <div className={styles.empty}>{text(translate, leisureKey('TypesEmpty'), 'Nobody is visiting a leisure place right now.')}</div>;
  }
  return (
    <div className={styles.typeList}>
      {rows.map(row => (
        <div key={row.label.key} className={styles.typeRow}>
          <div className={styles.typeName}>{text(translate, leisureKey(row.label.key), row.label.fallback)}</div>
          <div className={styles.typeTrack}>
            <div className={styles.typeFill} style={{ width: `${(row.visitors / tallest) * PERCENT}%` }} />
          </div>
          <div className={styles.typeCount}>{formatNumber(row.visitors)}</div>
        </div>
      ))}
    </div>
  );
};

// ---- Venues table ---------------------------------------------------------------------------------

type VenueSort = 'name' | 'type' | 'busy' | 'efficiency';

const VENUE_SORT: Readonly<Record<VenueSort, (row: VenueRow) => number | string>> = {
  name: row => row.name.toLowerCase(),
  type: row => row.type.fallback,
  busy: row => row.busy,
  efficiency: row => row.efficiency,
};

const VENUE_COLUMN_CLASS: Readonly<Record<VenueSort, string>> = {
  name: styles.venueNameCol,
  type: styles.venueKindCol,
  busy: styles.venueCol,
  efficiency: styles.venueStatusCol,
};

const VENUE_COLUMNS: readonly { readonly sort: VenueSort; readonly title: TextKey; readonly wide: boolean }[] = [
  { sort: 'name', title: { key: 'ColPlace', fallback: 'Place' }, wide: true },
  { sort: 'type', title: { key: 'ColKind', fallback: 'Kind' }, wide: false },
  { sort: 'busy', title: { key: 'ColBusy', fallback: 'How busy' }, wide: false },
  { sort: 'efficiency', title: { key: 'ColEfficiency', fallback: 'Efficiency' }, wide: false },
];

const METER_BLUE = 'rgb(76, 192, 203)';

// Base-game icons (Content/Game/UI), the same ones vanilla's Recreation table header uses.
const SORT_FUNNEL_ICON = 'Media/Game/Icons/SimpleFunnel.svg';
const SORT_ARROW_ICON = 'Media/Game/Icons/SimpleArrow.svg';
const STRIPE_EVERY = 2; // shade every other row

const compareValues =(a: number | string, b: number | string): number =>
  typeof a === 'string' && typeof b === 'string' ? a.localeCompare(b) : Number(a) - Number(b);

export const VenuesTable: FC = () => {
  const { translate } = useLocalization();
  const data = useValue(LeisureVenues.binding);
  const names = useValue(LeisureVenueNames.binding);
  const [sort, setSort] = useState<{ readonly key: VenueSort; readonly direction: 1 | -1 }>({ key: 'busy', direction: -1 });
  const sorted = [...buildVenues(data, names)]
    .sort((a, b) => compareValues(VENUE_SORT[sort.key](a), VENUE_SORT[sort.key](b)) * sort.direction)
    .slice(0, VENUES_SHOWN);
  const changeSort = (key: VenueSort): void =>
    setSort(current => ({ key, direction: current.key === key && current.direction === -1 ? 1 : -1 }));

  if (sorted.length === 0) {
    return <div className={styles.empty}>{text(translate, leisureKey('VenuesEmpty'), 'No leisure places to show yet.')}</div>;
  }
  return (
    <div className={styles.venueTable}>
      <div className={styles.venueHeaderRow}>
        {VENUE_COLUMNS.map(column => {
          const active = sort.key === column.sort;
          return (
            <div
              key={column.sort}
              className={classNames(VENUE_COLUMN_CLASS[column.sort], styles.venueHeaderCell, active && styles.venueHeaderCellActive)}
              onClick={() => changeSort(column.sort)}
            >
              <span className={styles.venueHeaderLabel}>{text(translate, leisureKey(column.title.key), column.title.fallback)}</span>
              <div className={styles.venueSortButton}>
                <div
                  className={classNames(styles.venueSortIcon, active && sort.direction === -1 && styles.venueSortIconDescending)}
                  style={{ maskImage: `url(${active ? SORT_ARROW_ICON : SORT_FUNNEL_ICON})` }}
                />
              </div>
            </div>
          );
        })}
      </div>
      <div className={styles.venueHeaderBorder} />
      {sorted.map((row, index) => (
        <div key={`${row.name}-${index}`} className={classNames(styles.venueRow, index % STRIPE_EVERY === 1 && styles.venueRowAlt)}>
          <div className={styles.venueNameCol}>{row.name}</div>
          <div className={styles.venueKindCol}>{text(translate, leisureKey(row.type.key), row.type.fallback)}</div>
          <div className={styles.venueCol}>
            <div className={styles.meter}>
              <div className={styles.meterFill} style={{ width: `${Math.min(1, row.busy) * PERCENT}%`, backgroundColor: METER_BLUE }} />
            </div>
            <span className={styles.meterText}>{`${formatNumber(row.visitors)} / ${formatNumber(row.capacity)}`}</span>
          </div>
          <div className={styles.venueStatusCol}>{`${Math.round(row.efficiency)}%`}</div>
        </div>
      ))}
    </div>
  );
};

// ---- Leisure districts ----------------------------------------------------------------------------

const Stars: FC<{ readonly value: number }> = ({ value }) => (
  <span className={styles.stars}>
    {Array.from({ length: STAR_COUNT }, (_, index) => (
      <span key={index} className={index < Math.round(value) ? undefined : styles.starOff}>
        ★
      </span>
    ))}
  </span>
);

const ParkCard: FC<{ readonly park: ParkRow }> = ({ park }) => {
  const { translate } = useLocalization();
  return (
    <div className={styles.parkCard}>
      <div className={styles.parkName}>{park.name}</div>
      <div className={styles.parkLine}>
        {park.reviews > 0 ? (
          <>
            <Stars value={park.stars} /> {park.stars.toFixed(1)}
          </>
        ) : (
          text(translate, leisureKey('NoReviews'), 'No reviews yet')
        )}
        {park.closed && <span className={styles.pill}>{text(translate, leisureKey('Closed'), 'Closed')}</span>}
      </div>
      <div className={styles.parkMeta}>
        {`${formatNumber(park.visitors)} ${text(translate, leisureKey('Visitors'), 'visitors')} ${text(translate, leisureKey('Of'), 'of')} ${formatNumber(park.capacity)} ${text(translate, leisureKey('Capacity'), 'capacity')} (${asPercent(park.visitors, park.capacity)}%)`}
      </div>
      {park.complaints.length > 0 && (
        <div className={styles.parkMeta}>
          <div>{text(translate, leisureKey('ComplaintsTitle'), 'Visitors complain about:')}</div>
          {park.complaints.map(complaint => (
            <div key={complaint.key}>{`• ${text(translate, leisureKey(complaint.key), complaint.fallback)}`}</div>
          ))}
        </div>
      )}
    </div>
  );
};

export const ParksList: FC = () => {
  const { translate } = useLocalization();
  const data = useValue(LeisureParks.binding);
  const names = useValue(LeisureParkNames.binding);
  const parks = buildParks(data, names);
  if (parks.length === 0) {
    return <div className={styles.empty}>{text(translate, leisureKey('ParksEmpty'), 'There are no leisure districts in this city.')}</div>;
  }
  return (
    <div className={styles.parkList}>
      {parks.map((park, index) => (
        <ParkCard key={`${park.name}-${index}`} park={park} />
      ))}
    </div>
  );
};
