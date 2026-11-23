import React, { FC, useState } from 'react';
import { useValue } from 'cs2/api';
import { useLocalization } from 'cs2/l10n';
import { DraggablePanelProps, Panel } from 'cs2/ui';
import classNames from 'classnames';
import { DistrictOverviewData, DistrictOverviewNames } from 'mods/bindings';
import { BAND_COLORS } from 'mods/domain/leisureData';
import { DistrictRow, buildRows } from 'mods/domain/districtOverview';
import { asPercent, formatNumber, text } from 'mods/domain/panelText';
import styles from './DistrictOverview.module.scss';

const POSITION_X = 0.038;
const POSITION_Y = 0.15;
const INITIAL_POSITION = { x: POSITION_X, y: POSITION_Y };
const WEAK_LEVEL = 1; // levels at or below this count as "Lowest scores"
const POOR_LEVEL = 0;
const DECIMALS = 0;
const GOOD_LEVEL = BAND_COLORS.length - 1;

const keyOf = (name: string): string => `InfoLoomTwo.DistrictOverviewPanel[${name}]`;

type SortKey = 'name' | 'residents' | 'happiness' | 'lowLeisurePct' | 'overall';
type SortDirection = 1 | -1;

interface SortState {
  readonly key: SortKey;
  readonly direction: SortDirection;
}

const lowScores = (row: DistrictRow): number => [row.happinessLevel, row.leisureLevel].filter(level => level === POOR_LEVEL).length;
const weakScores = (row: DistrictRow): number => [row.happinessLevel, row.leisureLevel].filter(level => level <= WEAK_LEVEL).length;

const SORT_VALUES: Readonly<Record<SortKey, (row: DistrictRow) => number | string>> = {
  name: row => row.name.toLowerCase(),
  residents: row => row.residents,
  happiness: row => row.happiness,
  lowLeisurePct: row => row.lowLeisurePct,
  overall: row => lowScores(row) * (weakScores(row) + 1) + weakScores(row),
};

const compare = (a: number | string, b: number | string): number => {
  if (typeof a === 'string' && typeof b === 'string') {
    return a.localeCompare(b);
  }
  return Number(a) - Number(b);
};

interface OverallRule {
  readonly matches: (row: DistrictRow) => boolean;
  readonly key: string;
  readonly fallback: string;
  readonly level: number;
}

/** First matching rule wins. */
const OVERALL_RULES: readonly OverallRule[] = [
  { matches: row => lowScores(row) > 0, key: 'LowScores', fallback: 'low', level: 0 },
  { matches: row => weakScores(row) > 0, key: 'Mixed', fallback: 'Mixed', level: 1 },
  { matches: () => true, key: 'AllFine', fallback: 'All fine', level: GOOD_LEVEL },
];

interface Column {
  readonly key: SortKey;
  readonly titleKey: string;
  readonly fallback: string;
  readonly numeric: boolean;
}

const COLUMNS: readonly Column[] = [
  { key: 'name', titleKey: 'District', fallback: 'District', numeric: false },
  { key: 'residents', titleKey: 'Residents', fallback: 'Residents', numeric: true },
  { key: 'happiness', titleKey: 'Happiness', fallback: 'Happiness', numeric: true },
  { key: 'lowLeisurePct', titleKey: 'ShortOnLeisure', fallback: 'Short on leisure', numeric: true },
  { key: 'overall', titleKey: 'Overall', fallback: 'Overall', numeric: false },
];

const ScoreCell: FC<{ readonly level: number; readonly value: string }> = ({ level, value }) => (
  <span className={styles.score}>
    <span className={styles.swatch} style={{ backgroundColor: BAND_COLORS[level] }} />
    {value}
  </span>
);

interface Segment {
  readonly key: string;
  readonly fallback: string;
}

const AGE_SEGMENTS: readonly Segment[] = [
  { key: 'AgeChildren', fallback: 'Children' },
  { key: 'AgeTeens', fallback: 'Teenagers' },
  { key: 'AgeAdults', fallback: 'Adults' },
  { key: 'AgeSeniors', fallback: 'Seniors' },
];
const EDUCATION_SEGMENTS: readonly Segment[] = [
  { key: 'EduNone', fallback: 'No schooling' },
  { key: 'EduElementary', fallback: 'Elementary' },
  { key: 'EduHighSchool', fallback: 'High school' },
  { key: 'EduCollege', fallback: 'College' },
  { key: 'EduUniversity', fallback: 'University' },
];
const WORK_SEGMENTS: readonly Segment[] = [
  { key: 'WorkWorking', fallback: 'Working' },
  { key: 'WorkStudying', fallback: 'Studying' },
  { key: 'WorkOther', fallback: 'Retired or other' },
];
const SEGMENT_COLORS: readonly string[] = ['#4cc0cb', '#7ad0d8', '#a3dde2', '#c7ecef', '#6d7f82'];

interface StackProps {
  readonly titleKey: string;
  readonly titleFallback: string;
  readonly segments: readonly Segment[];
  readonly counts: readonly number[];
}

const Stack: FC<StackProps> = ({ titleKey, titleFallback, segments, counts }) => {
  const { translate } = useLocalization();
  const total = counts.reduce((sum, count) => sum + count, 0);
  return (
    <div className={styles.stackBlock}>
      <div className={styles.stackTitle}>{text(translate, keyOf(titleKey), titleFallback)}</div>
      <div className={styles.stack}>
        {segments.map((segment, index) => (
          <div key={segment.key} className={styles.stackSegment} style={{ flex: counts[index], backgroundColor: SEGMENT_COLORS[index] }} />
        ))}
      </div>
      {segments.map((segment, index) => (
        <div key={segment.key} className={styles.legendRow}>
          <span className={styles.swatch} style={{ backgroundColor: SEGMENT_COLORS[index] }} />
          <span className={styles.legendName}>{text(translate, keyOf(segment.key), segment.fallback)}</span>
          <span>{`${asPercent(counts[index], total)}%`}</span>
        </div>
      ))}
    </div>
  );
};

const Detail: FC<{ readonly row: DistrictRow }> = ({ row }) => {
  const { translate } = useLocalization();
  const lowest = [
    { level: row.happinessLevel, label: `${text(translate, keyOf('HappinessLow'), 'Happiness is low')} (${row.happiness.toFixed(DECIMALS)})` },
    {
      level: row.leisureLevel,
      label: `${text(translate, keyOf('LeisureLow'), 'Many citizens are short on leisure')} (${row.lowLeisurePct.toFixed(DECIMALS)}%)`,
    },
  ].filter(entry => entry.level <= WEAK_LEVEL);
  return (
    <div className={styles.detail}>
      <div className={styles.detailName}>{row.name}</div>
      <div className={styles.detailSub}>{`${formatNumber(row.residents)} ${text(translate, keyOf('ResidentsLower'), 'residents')}`}</div>
      <div className={styles.stackTitle}>{text(translate, keyOf('LowestScores'), 'Lowest scores')}</div>
      {lowest.length > 0 ? (
        lowest.map(entry => (
          <div key={entry.label} className={styles.legendRow}>
            <span className={styles.swatch} style={{ backgroundColor: BAND_COLORS[entry.level] }} />
            <span className={styles.legendName}>{entry.label}</span>
          </div>
        ))
      ) : (
        <div className={styles.detailSub}>{text(translate, keyOf('NothingLow'), 'Nothing scores low.')}</div>
      )}
      <div className={styles.stacks}>
        <Stack titleKey="Ages" titleFallback="Ages" segments={AGE_SEGMENTS} counts={row.ages} />
        <Stack titleKey="Education" titleFallback="Education" segments={EDUCATION_SEGMENTS} counts={row.education} />
        <Stack titleKey="Work" titleFallback="Work" segments={WORK_SEGMENTS} counts={row.work} />
      </div>
    </div>
  );
};

const DistrictOverview: FC<DraggablePanelProps> = ({ onClose }) => {
  const { translate } = useLocalization();
  const data = useValue(DistrictOverviewData.binding);
  const names = useValue(DistrictOverviewNames.binding);
  const [sort, setSort] = useState<SortState>({ key: 'overall', direction: -1 });
  const [selectedName, setSelectedName] = useState<string>('');

  const rows = buildRows(data, names);
  const [cityRow, ...districtRows] = rows;
  const sortValue = SORT_VALUES[sort.key];
  const sorted = [...districtRows].sort((a, b) => compare(sortValue(a), sortValue(b)) * sort.direction);
  const displayed = cityRow ? [cityRow, ...sorted] : sorted;
  const selected = displayed.find(row => row.name === selectedName) ?? cityRow;

  const changeSort = (key: SortKey): void =>
    setSort(current => ({ key, direction: current.key === key && current.direction === -1 ? 1 : -1 }));

  return (
    <Panel
      draggable={true}
      onClose={onClose}
      initialPosition={INITIAL_POSITION}
      className={styles.panel}
      header={<div className={styles.header}>{text(translate, keyOf('Title'), 'Districts')}</div>}
    >
      <div className={styles.body}>
        {displayed.length === 0 ? (
          <div className={styles.empty}>{text(translate, keyOf('Empty'), 'No citizens to show yet.')}</div>
        ) : (
          <>
            <div className={styles.note}>{text(translate, keyOf('Note'), 'Compare how each district is doing. Select a district to see the details.')}</div>
            <div className={styles.table}>
              <div className={classNames(styles.row, styles.headRow)}>
                {COLUMNS.map(column => (
                  <div
                    key={column.key}
                    className={classNames(styles.cell, column.numeric && styles.numeric, column.key === 'name' && styles.nameCell)}
                    onClick={() => changeSort(column.key)}
                  >
                    {text(translate, keyOf(column.titleKey), column.fallback)}
                  </div>
                ))}
              </div>
              {displayed.map(row => {
                const overall = OVERALL_RULES.find(rule => rule.matches(row)) ?? OVERALL_RULES[OVERALL_RULES.length - 1];
                const overallText =
                  overall.key === 'LowScores'
                    ? `${lowScores(row)} ${text(translate, keyOf('LowScores'), 'low')}`
                    : text(translate, keyOf(overall.key), overall.fallback);
                return (
                  <div
                    key={row.name}
                    className={classNames(styles.row, selected && selected.name === row.name && styles.selectedRow)}
                    onClick={() => setSelectedName(row.name)}
                  >
                    <div className={classNames(styles.cell, styles.nameCell)}>{row.name}</div>
                    <div className={classNames(styles.cell, styles.numeric)}>{formatNumber(row.residents)}</div>
                    <div className={classNames(styles.cell, styles.numeric)}>
                      <ScoreCell level={row.happinessLevel} value={row.happiness.toFixed(DECIMALS)} />
                    </div>
                    <div className={classNames(styles.cell, styles.numeric)}>
                      <ScoreCell level={row.leisureLevel} value={`${row.lowLeisurePct.toFixed(DECIMALS)}%`} />
                    </div>
                    <div className={styles.cell}>
                      <ScoreCell level={overall.level} value={overallText} />
                    </div>
                  </div>
                );
              })}
            </div>
            {selected && <Detail row={selected} />}
          </>
        )}
      </div>
    </Panel>
  );
};

export default DistrictOverview;
