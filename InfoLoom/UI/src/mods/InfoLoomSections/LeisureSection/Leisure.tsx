import React, { FC, useState } from 'react';
import { useValue } from 'cs2/api';
import { useLocalization } from 'cs2/l10n';
import { DraggablePanelProps, Panel, Scrollable } from 'cs2/ui';
import { LeisureData } from 'mods/bindings';
import { DistrictSelector } from 'mods/InfoloomInfoviewContents/DistrictSelector/districtSelector';
import { BAND_COLORS, LeisureSummary, summarize } from 'mods/domain/leisureData';
import { asPercent, formatNumber, text } from 'mods/domain/panelText';
import { DetailGrid, leisureKey } from './LeisureCharts';
import { SatisfactionHistogram } from './SatisfactionHistogram';
import { HappinessGauge, ParksList, TypesList, VenuesTable } from './LeisurePlaces';
import styles from './Leisure.module.scss';

const STRONG_EFFECT = 3;
const SLIGHT_EFFECT = 0.5;
const POSITION_X = 0.038;
const POSITION_Y = 0.15;
const INITIAL_POSITION = { x: POSITION_X, y: POSITION_Y };
const PERCENT = 100;

/** How leisure is moving average happiness, from the strongest raise to the strongest drop. */
const HAPPINESS_WORDS: readonly { readonly min: number; readonly key: string; readonly fallback: string }[] = [
  { min: STRONG_EFFECT, key: 'Raising', fallback: 'raising' },
  { min: SLIGHT_EFFECT, key: 'SlightlyRaising', fallback: 'slightly raising' },
  { min: -SLIGHT_EFFECT, key: 'NoEffect', fallback: 'having almost no effect on' },
  { min: -STRONG_EFFECT, key: 'SlightlyLowering', fallback: 'slightly lowering' },
  { min: -Infinity, key: 'Lowering', fallback: 'lowering' },
];

interface BandLabel {
  readonly key: string;
  readonly fallback: string;
  readonly noteKey: string;
  readonly noteFallback: string;
}

const BAND_LABELS: readonly BandLabel[] = [
  { key: 'Low', fallback: 'Unsatisfied', noteKey: 'LowNote', noteFallback: 'Starting to look for leisure' },
  { key: 'GettingBy', fallback: 'Somewhat satisfied', noteKey: 'GettingByNote', noteFallback: 'Not looking yet' },
  { key: 'Satisfied', fallback: 'Satisfied', noteKey: 'SatisfiedNote', noteFallback: '' },
  { key: 'VerySatisfied', fallback: 'Very satisfied', noteKey: 'VerySatisfiedNote', noteFallback: '' },
];

type TabId = 'Satisfaction' | 'Where' | 'Places' | 'Districts' | 'Detail';

const TABS: readonly { readonly id: TabId; readonly fallback: string }[] = [
  { id: 'Satisfaction', fallback: 'Satisfaction' },
  { id: 'Where', fallback: 'Where' },
  { id: 'Places', fallback: 'Places' },
  { id: 'Districts', fallback: 'Districts' },
  { id: 'Detail', fallback: 'Detail' },
];

const keyOf = leisureKey;

interface SummaryProps {
  readonly summary: LeisureSummary;
  /** Off on the Satisfaction tab, where the histogram already shows the same split. */
  readonly showBar: boolean;
}

/** Always-visible strip: share unsatisfied, happiness effect, and the four bands as one stacked bar. */
const Summary: FC<SummaryProps> = ({ summary, showBar }) => {
  const { translate } = useLocalization();
  const effect = summary.meanHappinessEffect;
  const word = HAPPINESS_WORDS.find(entry => effect >= entry.min) ?? HAPPINESS_WORDS[HAPPINESS_WORDS.length - 1];
  const effectTitle = `${text(translate, keyOf('LeisureIs'), 'Leisure is')} ${text(translate, keyOf(word.key), word.fallback)} ${text(translate, keyOf('AverageHappiness'), 'average happiness')}`;
  return (
    <div className={styles.summary}>
      <div className={styles.summaryTop}>
        <div className={styles.headlineMain}>
          <span className={styles.headlineNumber}>{asPercent(summary.bands[0], summary.total)}%</span>
          <span className={styles.headlineText}>
            {text(translate, keyOf('ShortHeadline'), 'unsatisfied with leisure')}
          </span>
        </div>
        <div
          className={styles.effectBadge}
          style={{ color: effect >= 0 ? BAND_COLORS[3] : BAND_COLORS[0] }}
          title={effectTitle}
        >
          {`${effect >= 0 ? '+' : ''}${effect.toFixed(1)}`}
          <span className={styles.effectLabel}>{text(translate, keyOf('HappinessShort'), 'happiness')}</span>
        </div>
      </div>
      {showBar && <div className={styles.stackBar}>
        {BAND_LABELS.map((label, index) => (
          <div
            key={label.key}
            className={styles.stackSegment}
            style={{
              width: `${summary.total > 0 ? (summary.bands[index] / summary.total) * PERCENT : 0}%`,
              backgroundColor: BAND_COLORS[index],
            }}
          />
        ))}
      </div>}
      {showBar && <div className={styles.stackLegend}>
        {BAND_LABELS.map((label, index) => (
          <div
            key={label.key}
            className={styles.stackLegendItem}
            title={label.noteFallback ? text(translate, keyOf(label.noteKey), label.noteFallback) : undefined}
          >
            <div className={styles.symbol} style={{ backgroundColor: BAND_COLORS[index] }} />
            <span>{text(translate, keyOf(label.key), label.fallback)}</span>
            <span className={styles.stackLegendValue}>
              {`${asPercent(summary.bands[index], summary.total)}% (${formatNumber(summary.bands[index])})`}
            </span>
          </div>
        ))}
      </div>}
    </div>
  );
};

const Leisure: FC<DraggablePanelProps> = ({ onClose }) => {
  const { translate } = useLocalization();
  const data = useValue(LeisureData.binding);
  const summary = summarize(data);
  const [tab, setTab] = useState<TabId>('Satisfaction');

  const tabViews: Readonly<Record<TabId, (current: LeisureSummary) => JSX.Element>> = {
    Satisfaction: current => (
      <>
        <div className={styles.chartHolder}>
          <SatisfactionHistogram summary={current} />
        </div>
        <div className={styles.sectionHeader}>{text(translate, keyOf('EffectTitle'), 'Effect on happiness')}</div>
        <HappinessGauge summary={current} />
      </>
    ),
    Where: () => <TypesList />,
    Places: () => <VenuesTable />,
    Districts: () => <ParksList />,
    Detail: current => <DetailGrid summary={current} data={data} />,
  };

  return (
    <Panel
      draggable={true}
      onClose={onClose}
      initialPosition={INITIAL_POSITION}
      className={styles.panel}
      header={<div className={styles.header}>{text(translate, keyOf('Title'), 'Leisure')}</div>}
    >
      <div className={styles.body}>
        <div className={styles.toggleContainer}>
          <DistrictSelector />
        </div>
        {summary ? (
          <>
            <Summary summary={summary} showBar={tab !== 'Satisfaction'} />
            <div className={styles.tabBar}>
              {TABS.map(entry => (
                <div
                  key={entry.id}
                  className={`${styles.tab} ${tab === entry.id ? styles.tabActive : ''}`}
                  onClick={() => setTab(entry.id)}
                >
                  {text(translate, keyOf(`Tab${entry.id}`), entry.fallback)}
                </div>
              ))}
            </div>
            <Scrollable vertical smooth className={styles.scrollable}>
              {tabViews[tab](summary)}
            </Scrollable>
          </>
        ) : (
          <div className={styles.empty}>{text(translate, keyOf('Empty'), 'No citizens to show yet.')}</div>
        )}
      </div>
    </Panel>
  );
};

export default Leisure;
