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
const GAUGE_HEIGHT_REM = 62;
const GAUGE_PAD_REM = 14;
const GAUGE_BAR_TOP_REM = 22;
const GAUGE_BAR_HEIGHT_REM = 12;
const GAUGE_LABEL_REM = 14;
const SIDE_TINT = 0.35;
const MARKER_HALF_REM = 5;
const NEUTRAL_FILL = 'rgba(255, 255, 255, 0.12)';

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
    const markerX = at(effect);
    const marker = rem(MARKER_HALF_REM);
    const labelY = top + height + rem(GAUGE_LABEL_REM);
    return (
      <>
        <rect x={left} y={top} width={width} height={height} rx={rem(HALF)} style={{ fill: NEUTRAL_FILL }} />
        <rect x={left} y={top} width={at(0) - left} height={height} style={{ fill: BAND_COLORS[0], opacity: SIDE_TINT }} />
        <rect x={at(0)} y={top} width={left + width - at(0)} height={height} style={{ fill: BAND_COLORS[BAND_COLORS.length - 1], opacity: SIDE_TINT }} />
        <line className={styles.baseline} x1={at(0)} x2={at(0)} y1={top - rem(HALF)} y2={top + height + rem(HALF)} />
        <polygon
          points={`${markerX - marker},${top - rem(GAUGE_LABEL_REM) / HALF} ${markerX + marker},${top - rem(GAUGE_LABEL_REM) / HALF} ${markerX},${top - rem(1)}`}
          style={{ fill: 'rgba(255, 255, 255, 0.9)' }}
        />
        <text className={styles.svgTextStrong} x={markerX} y={top - rem(GAUGE_LABEL_REM) / HALF - rem(HALF)} textAnchor="middle">
          {`${summary.meanHappinessEffect >= 0 ? '+' : ''}${summary.meanHappinessEffect.toFixed(1)}`}
        </text>
        <text className={styles.svgText} x={left} y={labelY} textAnchor="start">
          {text(translate, leisureKey('GaugeLowers'), 'Lowers happiness')}
        </text>
        <text className={styles.svgText} x={at(0)} y={labelY} textAnchor="middle">
          {text(translate, leisureKey('GaugeNone'), 'No effect')}
        </text>
        <text className={styles.svgText} x={left + width} y={labelY} textAnchor="end">
          {text(translate, leisureKey('GaugeRaises'), 'Raises happiness')}
        </text>
        <text className={styles.svgText} x={left} y={labelY + rem(GAUGE_LABEL_REM) - rem(HALF)} textAnchor="start">
          {MIN_EFFECT}
        </text>
        <text className={styles.svgText} x={left + width} y={labelY + rem(GAUGE_LABEL_REM) - rem(HALF)} textAnchor="end">
          {`+${MAX_EFFECT}`}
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

type VenueSort = 'name' | 'type' | 'busy' | 'status';

const VENUE_SORT: Readonly<Record<VenueSort, (row: VenueRow) => number | string>> = {
  name: row => row.name.toLowerCase(),
  type: row => row.type.fallback,
  busy: row => row.busy,
  status: row => row.status.rank,
};

const VENUE_COLUMNS: readonly { readonly sort: VenueSort; readonly title: TextKey; readonly wide: boolean }[] = [
  { sort: 'name', title: { key: 'ColPlace', fallback: 'Place' }, wide: true },
  { sort: 'type', title: { key: 'ColKind', fallback: 'Kind' }, wide: false },
  { sort: 'busy', title: { key: 'ColBusy', fallback: 'How busy' }, wide: false },
  { sort: 'status', title: { key: 'ColStatus', fallback: 'Status' }, wide: false },
];

const compareValues = (a: number | string, b: number | string): number =>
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
      <div className={styles.headerRow}>
        {VENUE_COLUMNS.map(column => (
          <div
            key={column.sort}
            className={classNames(column.wide ? styles.venueNameCol : styles.venueCol, styles.clickable)}
            onClick={() => changeSort(column.sort)}
          >
            {text(translate, leisureKey(column.title.key), column.title.fallback)}
          </div>
        ))}
      </div>
      {sorted.map((row, index) => (
        <div key={`${row.name}-${index}`} className={styles.venueRow}>
          <div className={styles.venueNameCol}>{row.name}</div>
          <div className={styles.venueCol}>{text(translate, leisureKey(row.type.key), row.type.fallback)}</div>
          <div className={styles.venueCol}>
            <div className={styles.meter}>
              <div className={styles.meterFill} style={{ width: `${Math.min(1, row.busy) * PERCENT}%`, backgroundColor: BAND_COLORS[row.status.level] }} />
            </div>
            <span className={styles.meterText}>{`${formatNumber(row.visitors)} / ${formatNumber(row.capacity)}`}</span>
          </div>
          <div className={styles.venueCol}>
            <span className={styles.pill} style={{ color: BAND_COLORS[row.status.level], borderColor: BAND_COLORS[row.status.level] }}>
              {text(translate, leisureKey(row.status.key), row.status.fallback)}
            </span>
          </div>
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
        {`${formatNumber(park.visitors)} ${text(translate, leisureKey('Visitors'), 'visitors')} · ${text(translate, leisureKey('Capacity'), 'capacity')} ${formatNumber(park.capacity)} (${asPercent(park.visitors, park.capacity)}%)`}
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
