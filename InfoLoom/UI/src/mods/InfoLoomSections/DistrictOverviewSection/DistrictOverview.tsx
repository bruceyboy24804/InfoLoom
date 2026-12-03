import React, { FC, useState } from 'react';
import { useValue } from 'cs2/api';
import { useLocalization } from 'cs2/l10n';
import { DraggablePanelProps, Panel, Scrollable } from 'cs2/ui';
import classNames from 'classnames';
import {
  DistrictOverviewData,
  DistrictOverviewNames,
  DistrictOverviewPolicies,
  DistrictOverviewServiceNames,
} from 'mods/bindings';
import { BAND_COLORS } from 'mods/domain/leisureData';
import { DistrictRow, buildRows, policiesByRow } from 'mods/domain/districtOverview';
import { Translate, asPercent, formatNumber, text } from 'mods/domain/panelText';
import styles from './DistrictOverview.module.scss';

const POSITION_X = 0.038;
const POSITION_Y = 0.15;
const INITIAL_POSITION = { x: POSITION_X, y: POSITION_Y };
const WEAK_LEVEL = 1; // levels at or below this count as "Lowest scores"
const POOR_LEVEL = 0;
const DECIMALS = 0;
const HECTARE_DECIMALS = 1;
const GOOD_LEVEL = BAND_COLORS.length - 1;
const STRIPE_EVERY = 2;

// Base-game icons (Content/Game/UI), the same ones vanilla's Recreation table header uses.
const SORT_FUNNEL_ICON = 'Media/Game/Icons/SimpleFunnel.svg';
const SORT_ARROW_ICON = 'Media/Game/Icons/SimpleArrow.svg';

const keyOf = (name: string): string => `InfoLoomTwo.DistrictOverviewPanel[${name}]`;

type SortKey = 'name' | 'residents' | 'happiness' | 'lowLeisurePct' | 'jobsFilledPct' | 'overall';
type SortDirection = 1 | -1;
type TabId = 'People' | 'Economy' | 'Buildings' | 'Services' | 'Policies';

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
  jobsFilledPct: row => row.jobsFilledPct,
  overall: row => lowScores(row) * (weakScores(row) + 1) + weakScores(row),
};

const compare = (a: number | string, b: number | string): number =>
  typeof a === 'string' && typeof b === 'string' ? a.localeCompare(b) : Number(a) - Number(b);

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
  readonly className: string;
}

const COLUMNS: readonly Column[] = [
  { key: 'name', titleKey: 'District', fallback: 'District', className: styles.nameCol },
  { key: 'residents', titleKey: 'Residents', fallback: 'Residents', className: styles.numCol },
  { key: 'happiness', titleKey: 'Happiness', fallback: 'Happiness', className: styles.numCol },
  { key: 'lowLeisurePct', titleKey: 'ShortOnLeisure', fallback: 'Short on leisure', className: styles.numCol },
  { key: 'jobsFilledPct', titleKey: 'JobsFilled', fallback: 'Jobs filled', className: styles.numCol },
  { key: 'overall', titleKey: 'Overall', fallback: 'Overall', className: styles.overallCol },
];

const TABS: readonly { readonly id: TabId; readonly fallback: string }[] = [
  { id: 'People', fallback: 'People' },
  { id: 'Economy', fallback: 'Economy' },
  { id: 'Buildings', fallback: 'Buildings' },
  { id: 'Services', fallback: 'Services' },
  { id: 'Policies', fallback: 'Policies' },
];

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
/** Vanilla HouseholdWealthKey order. */
const WEALTH_SEGMENTS: readonly Segment[] = [
  { key: 'WealthWretched', fallback: 'Wretched' },
  { key: 'WealthPoor', fallback: 'Poor' },
  { key: 'WealthModest', fallback: 'Modest' },
  { key: 'WealthComfortable', fallback: 'Comfortable' },
  { key: 'WealthWealthy', fallback: 'Wealthy' },
];
const COMPANY_SEGMENTS: readonly Segment[] = [
  { key: 'CompCommercial', fallback: 'Commercial' },
  { key: 'CompIndustrial', fallback: 'Industrial' },
  { key: 'CompOffice', fallback: 'Office' },
];
const BUILDING_SEGMENTS: readonly Segment[] = [
  { key: 'BldResidential', fallback: 'Residential' },
  { key: 'BldCommercial', fallback: 'Commercial' },
  { key: 'BldIndustrial', fallback: 'Industrial' },
  { key: 'BldOffice', fallback: 'Office' },
  { key: 'BldService', fallback: 'City services' },
];
const SEGMENT_COLORS: readonly string[] = ['#4cc0cb', '#7ad0d8', '#a3dde2', '#c7ecef', '#6d7f82'];
/** Vanilla's own chart palettes, copied from the game UI bundle (index.js): the Population info panel's age chart and
 * the Education info panel's chart. Vanilla has no working/studying split, so Work borrows from those palettes. */
const AGE_COLORS: readonly string[] = ['#3a91c7', '#8bb9d6', '#5fb844', '#a3b844'];
const EDUCATION_COLORS: readonly string[] = ['#808080', '#b09868', '#368a2e', '#b981c0', '#5796d1'];
const WORK_COLORS: readonly string[] = ['#3a91c7', '#5fb844', '#808080'];
/** Red to green, so a poorer bucket reads as worse. */
const WEALTH_COLORS: readonly string[] = ['#B33A3A', '#C97A3C', '#C9B23C', '#7DBF5E', '#3F9E5C'];
/** Vanilla zone colours: the base shade of each zone's chart in the Level info panel (game UI bundle, index.js),
 * residential, commercial, industrial, office. City services have no zone colour, so they get vanilla's neutral grey. */
const ZONE_COLORS: readonly string[] = ['#86FB14', '#43D4FF', '#FCCE1A', '#7941FF', '#808080'];

const ScoreCell: FC<{ readonly level: number; readonly value: string }> = ({ level, value }) => (
  <span className={styles.score}>
    <span className={styles.swatch} style={{ backgroundColor: BAND_COLORS[level] }} />
    {value}
  </span>
);

interface StackProps {
  readonly titleKey: string;
  readonly titleFallback: string;
  readonly segments: readonly Segment[];
  readonly counts: readonly number[];
  readonly colors?: readonly string[];
  readonly showCounts?: boolean;
}

const Stack: FC<StackProps> = ({ titleKey, titleFallback, segments, counts, colors = SEGMENT_COLORS, showCounts = false }) => {
  const { translate } = useLocalization();
  const total = counts.reduce((sum, count) => sum + count, 0);
  return (
    <div className={styles.stackBlock}>
      <div className={styles.stackTitle}>{text(translate, keyOf(titleKey), titleFallback)}</div>
      <div className={styles.stack}>
        {segments.map((segment, index) => (
          <div key={segment.key} className={styles.stackSegment} style={{ flex: counts[index], backgroundColor: colors[index] }} />
        ))}
      </div>
      {segments.map((segment, index) => (
        <div key={segment.key} className={styles.legendRow}>
          <span className={styles.swatch} style={{ backgroundColor: colors[index] }} />
          <span className={styles.legendName}>{text(translate, keyOf(segment.key), segment.fallback)}</span>
          <span>{showCounts ? formatNumber(counts[index]) : `${asPercent(counts[index], total)}%`}</span>
        </div>
      ))}
    </div>
  );
};

/** A label and its value on one line, for the figure lists in the detail tabs. */
const Fact: FC<{ readonly label: string; readonly value: string; readonly warn?: boolean }> = ({ label, value, warn = false }) => (
  <div className={styles.fact}>
    <span className={styles.factLabel}>{label}</span>
    <span className={classNames(styles.factValue, warn && styles.factWarn)}>{value}</span>
  </div>
);

const PeopleTab: FC<{ readonly row: DistrictRow }> = ({ row }) => {
  const { translate } = useLocalization();
  const lowest = [
    { level: row.happinessLevel, label: `${text(translate, keyOf('HappinessLow'), 'Happiness is low')} (${row.happiness.toFixed(DECIMALS)})` },
    {
      level: row.leisureLevel,
      label: `${text(translate, keyOf('LeisureLow'), 'Many citizens are short on leisure')} (${row.lowLeisurePct.toFixed(DECIMALS)}%)`,
    },
  ].filter(entry => entry.level <= WEAK_LEVEL);
  return (
    <>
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
        <Stack titleKey="Ages" titleFallback="Ages" segments={AGE_SEGMENTS} counts={row.ages} colors={AGE_COLORS} />
        <Stack titleKey="Education" titleFallback="Education" segments={EDUCATION_SEGMENTS} counts={row.education} colors={EDUCATION_COLORS} />
        <Stack titleKey="Work" titleFallback="Work" segments={WORK_SEGMENTS} counts={row.work} colors={WORK_COLORS} />
      </div>
    </>
  );
};

const EconomyTab: FC<{ readonly row: DistrictRow }> = ({ row }) => {
  const { translate } = useLocalization();
  return (
    <>
      <div className={styles.facts}>
        <Fact label={text(translate, keyOf('Households'), 'Households')} value={formatNumber(row.households)} />
        <Fact label={text(translate, keyOf('AverageRent'), 'Average household rent')} value={`¢${formatNumber(row.averageRent)}`} />
        <Fact label={text(translate, keyOf('AverageLandValue'), 'Average land value')} value={`¢${formatNumber(row.averageLandValue)}`} />
        <Fact label={text(translate, keyOf('Jobs'), 'Jobs')} value={formatNumber(row.jobs)} />
        <Fact
          label={text(translate, keyOf('JobsFilled'), 'Jobs filled')}
          value={`${formatNumber(row.jobsFilled)} (${row.jobsFilledPct.toFixed(DECIMALS)}%)`}
        />
      </div>
      <div className={styles.stacks}>
        <Stack titleKey="Wealth" titleFallback="Household wealth" segments={WEALTH_SEGMENTS} counts={row.wealth} colors={WEALTH_COLORS} />
        <Stack titleKey="Companies" titleFallback="Companies" segments={COMPANY_SEGMENTS} counts={row.companies} colors={ZONE_COLORS.slice(1)} showCounts />
      </div>
    </>
  );
};

const BuildingsTab: FC<{ readonly row: DistrictRow }> = ({ row }) => {
  const { translate } = useLocalization();
  return (
    <>
      <div className={styles.facts}>
        <Fact label={text(translate, keyOf('Area'), 'Area')} value={row.index === 0 ? '–' : `${row.hectares.toFixed(HECTARE_DECIMALS)} ha`} />
        <Fact
          label={text(translate, keyOf('Dwellings'), 'Homes occupied')}
          value={`${formatNumber(row.dwellingsOccupied)} / ${formatNumber(row.dwellings)} (${asPercent(row.dwellingsOccupied, row.dwellings)}%)`}
        />
        <Fact label={text(translate, keyOf('OnMarket'), 'Buildings with space to rent')} value={formatNumber(row.onMarket)} />
        <Fact label={text(translate, keyOf('Abandoned'), 'Abandoned')} value={formatNumber(row.abandoned)} warn={row.abandoned > 0} />
        <Fact label={text(translate, keyOf('Condemned'), 'Condemned')} value={formatNumber(row.condemned)} warn={row.condemned > 0} />
      </div>
      <div className={styles.stacks}>
        <Stack titleKey="BuildingTypes" titleFallback="Buildings" segments={BUILDING_SEGMENTS} counts={row.buildings} colors={ZONE_COLORS} showCounts />
      </div>
    </>
  );
};

const serviceLabel = (translate: Translate, prefabName: string): string =>
  prefabName ? text(translate, `Services.NAME[${prefabName}]`, prefabName) : '';

const ServicesTab: FC<{ readonly row: DistrictRow; readonly serviceNames: readonly string[] }> = ({ row, serviceNames }) => {
  const { translate } = useLocalization();
  const services = serviceNames
    .map((name, index) => ({ name: serviceLabel(translate, name), inDistrict: row.servicesInDistrict[index], assigned: row.servicesAssigned[index] }))
    .filter(service => service.name && (service.inDistrict > 0 || service.assigned > 0))
    .sort((a, b) => b.inDistrict + b.assigned - (a.inDistrict + a.assigned));
  if (services.length === 0) {
    return <div className={styles.detailSub}>{text(translate, keyOf('NoServices'), 'No city service buildings here.')}</div>;
  }
  return (
    <div className={styles.serviceTable}>
      <div className={styles.serviceHead}>
        <span className={styles.factLabel}>{text(translate, keyOf('Service'), 'Service')}</span>
        <span className={styles.serviceNum}>{text(translate, keyOf('InDistrict'), 'Buildings here')}</span>
        <span className={styles.serviceNum}>
          {row.index === 0 ? text(translate, keyOf('Restricted'), 'Limited to districts') : text(translate, keyOf('Assigned'), 'Assigned to serve here')}
        </span>
      </div>
      {services.map((service, index) => (
        <div key={service.name} className={classNames(styles.serviceRow, index % STRIPE_EVERY === 1 && styles.rowAlt)}>
          <span className={styles.factLabel}>{service.name}</span>
          <span className={styles.serviceNum}>{formatNumber(service.inDistrict)}</span>
          <span className={styles.serviceNum}>{formatNumber(service.assigned)}</span>
        </div>
      ))}
    </div>
  );
};

const PoliciesTab: FC<{ readonly row: DistrictRow; readonly policies: readonly string[] }> = ({ row, policies }) => {
  const { translate } = useLocalization();
  if (row.index === 0) {
    return <div className={styles.detailSub}>{text(translate, keyOf('PickDistrictForPolicies'), 'Select a district to see its policies.')}</div>;
  }
  if (policies.length === 0) {
    return <div className={styles.detailSub}>{text(translate, keyOf('NoPolicies'), 'No district policies are active.')}</div>;
  }
  return (
    <div className={styles.policyList}>
      {policies.map(name => (
        <div key={name} className={styles.policyChip}>
          {text(translate, `Policy.TITLE[${name}]`, name)}
        </div>
      ))}
    </div>
  );
};

interface DetailProps {
  readonly row: DistrictRow;
  readonly policies: readonly string[];
  readonly serviceNames: readonly string[];
}

const Detail: FC<DetailProps> = ({ row, policies, serviceNames }) => {
  const { translate } = useLocalization();
  const [tab, setTab] = useState<TabId>('People');
  const views: Readonly<Record<TabId, () => JSX.Element>> = {
    People: () => <PeopleTab row={row} />,
    Economy: () => <EconomyTab row={row} />,
    Buildings: () => <BuildingsTab row={row} />,
    Services: () => <ServicesTab row={row} serviceNames={serviceNames} />,
    Policies: () => <PoliciesTab row={row} policies={policies} />,
  };
  return (
    <div className={styles.detail}>
      <div className={styles.detailName}>{row.name}</div>
      <div className={styles.detailSub}>
        {`${formatNumber(row.residents)} ${text(translate, keyOf('ResidentsLower'), 'residents')}, ${formatNumber(row.households)} ${text(
          translate,
          keyOf('HouseholdsLower'),
          'households'
        )}`}
      </div>
      <div className={styles.tabBar}>
        {TABS.map(entry => (
          <div key={entry.id} className={classNames(styles.tab, tab === entry.id && styles.tabActive)} onClick={() => setTab(entry.id)}>
            {text(translate, keyOf(`Tab${entry.id}`), entry.fallback)}
          </div>
        ))}
      </div>
      <div className={styles.tabBody}>{views[tab]()}</div>
    </div>
  );
};

const DistrictOverview: FC<DraggablePanelProps> = ({ onClose }) => {
  const { translate } = useLocalization();
  const data = useValue(DistrictOverviewData.binding);
  const names = useValue(DistrictOverviewNames.binding);
  const policyEntries = useValue(DistrictOverviewPolicies.binding);
  const serviceNames = useValue(DistrictOverviewServiceNames.binding);
  const [sort, setSort] = useState<SortState>({ key: 'overall', direction: -1 });
  const [selectedName, setSelectedName] = useState<string>('');

  const rows = buildRows(data, names);
  const policies = policiesByRow(policyEntries);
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
            <div className={styles.headerRow}>
              {COLUMNS.map(column => {
                const active = sort.key === column.key;
                return (
                  <div
                    key={column.key}
                    className={classNames(column.className, styles.headerCell, active && styles.headerCellActive)}
                    onClick={() => changeSort(column.key)}
                  >
                    <span className={styles.headerLabel}>{text(translate, keyOf(column.titleKey), column.fallback)}</span>
                    <div className={styles.sortButton}>
                      <div
                        className={classNames(styles.sortIcon, active && sort.direction === -1 && styles.sortIconDescending)}
                        style={{ maskImage: `url(${active ? SORT_ARROW_ICON : SORT_FUNNEL_ICON})` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
            <div className={styles.headerBorder} />
            <Scrollable className={styles.tableScroll}>
              {displayed.map((row, index) => {
                const overall = OVERALL_RULES.find(rule => rule.matches(row)) ?? OVERALL_RULES[OVERALL_RULES.length - 1];
                const overallText =
                  overall.key === 'LowScores' ? `${lowScores(row)} ${text(translate, keyOf('LowScores'), 'low')}` : text(translate, keyOf(overall.key), overall.fallback);
                return (
                  <div
                    key={row.name}
                    className={classNames(
                      styles.row,
                      index % STRIPE_EVERY === 1 && styles.rowAlt,
                      selected && selected.name === row.name && styles.selectedRow
                    )}
                    onClick={() => setSelectedName(row.name)}
                  >
                    <div className={styles.nameCol}>{row.name}</div>
                    <div className={styles.numCol}>{formatNumber(row.residents)}</div>
                    <div className={styles.numCol}>
                      <ScoreCell level={row.happinessLevel} value={row.happiness.toFixed(DECIMALS)} />
                    </div>
                    <div className={styles.numCol}>
                      <ScoreCell level={row.leisureLevel} value={`${row.lowLeisurePct.toFixed(DECIMALS)}%`} />
                    </div>
                    <div className={styles.numCol}>{`${row.jobsFilledPct.toFixed(DECIMALS)}%`}</div>
                    <div className={styles.overallCol}>
                      <ScoreCell level={overall.level} value={overallText} />
                    </div>
                  </div>
                );
              })}
            </Scrollable>
            {selected && <Detail row={selected} policies={policies.get(selected.index) ?? []} serviceNames={serviceNames} />}
          </>
        )}
      </div>
    </Panel>
  );
};

export default DistrictOverview;
