import React, { FC } from 'react';
import { useValue } from 'cs2/api';
import { useLocalization } from 'cs2/l10n';
import { DraggablePanelProps, Panel, PanelFoldout, Scrollable } from 'cs2/ui';
import { InfoRowTheme, LeisureData } from 'mods/bindings';
import { DistrictSelector } from 'mods/InfoloomInfoviewContents/DistrictSelector/districtSelector';
import { BAND_COLORS, LeisureSummary, summarize } from 'mods/domain/leisureData';
import { asPercent, formatNumber, text } from 'mods/domain/panelText';
import { DetailGrid, SatisfactionChart, leisureKey } from './LeisureCharts';
import { HappinessGauge, ParksList, TypesList, VenuesTable } from './LeisurePlaces';
import styles from './Leisure.module.scss';

const STRONG_EFFECT = 3;
const SLIGHT_EFFECT = 0.5;
const POSITION_X = 0.038;
const POSITION_Y = 0.15;
const INITIAL_POSITION = { x: POSITION_X, y: POSITION_Y };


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
  { key: 'Low', fallback: 'Running low', noteKey: 'LowNote', noteFallback: 'Starting to look for leisure' },
  { key: 'GettingBy', fallback: 'Getting by', noteKey: 'GettingByNote', noteFallback: 'Not looking yet' },
  { key: 'Satisfied', fallback: 'Satisfied', noteKey: 'SatisfiedNote', noteFallback: '' },
  { key: 'VerySatisfied', fallback: 'Very satisfied', noteKey: 'VerySatisfiedNote', noteFallback: '' },
];

const keyOf = leisureKey;

interface HeadlineProps {
  readonly summary: LeisureSummary;
}

const Headline: FC<HeadlineProps> = ({ summary }) => {
  const { translate } = useLocalization();
  const percent = asPercent(summary.inZone, summary.total);
  const word = HAPPINESS_WORDS.find(entry => summary.meanHappinessEffect >= entry.min) ?? HAPPINESS_WORDS[HAPPINESS_WORDS.length - 1];
  return (
    <div className={styles.headline}>
      <div className={styles.headlineMain}>
        <span className={styles.headlineNumber}>{percent}%</span>
        <span className={styles.headlineText}>
          {text(translate, keyOf('HeadlineRest'), 'of citizens are running low on leisure')}
        </span>
      </div>
      <div className={styles.headlineSub}>
        {`${text(translate, keyOf('About'), 'About')} ${formatNumber(summary.inZone)} ${text(translate, keyOf('Of'), 'of')} ${formatNumber(summary.total)} ${text(translate, keyOf('Citizens'), 'citizens')}. ${text(translate, keyOf('LeisureIs'), 'Leisure is')} ${text(translate, keyOf(word.key), word.fallback)} ${text(translate, keyOf('AverageHappiness'), 'average happiness')}.`}
      </div>
    </div>
  );
};

const Bands: FC<HeadlineProps> = ({ summary }) => {
  const { translate } = useLocalization();
  return (
    <div className={styles.bands}>
      <div className={styles.headerRow}>
        <div className={styles.colGroup}>{text(translate, keyOf('ColGroup'), 'Group')}</div>
        <div className={styles.colNumber}>{text(translate, keyOf('ColCitizens'), 'Citizens')}</div>
        <div className={styles.colNumber}>{text(translate, keyOf('ColShare'), 'Share')}</div>
      </div>
      {BAND_LABELS.map((label, index) => (
        <div key={label.key} className={styles.bandRow}>
          <div className={styles.colGroup}>
            <div className={styles.legend}>
              <div className={styles.symbol} style={{ backgroundColor: BAND_COLORS[index] }} />
              <div className={styles.bandName}>
                {text(translate, keyOf(label.key), label.fallback)}
                {label.noteFallback && (
                  <span className={styles.bandNote}>{text(translate, keyOf(label.noteKey), label.noteFallback)}</span>
                )}
              </div>
            </div>
          </div>
          <div className={styles.colNumber}>{formatNumber(summary.bands[index])}</div>
          <div className={styles.colNumber}>{`${asPercent(summary.bands[index], summary.total)}%`}</div>
        </div>
      ))}
    </div>
  );
};

const Leisure: FC<DraggablePanelProps> = ({ onClose }) => {
  const { translate } = useLocalization();
  const data = useValue(LeisureData.binding);
  const summary = summarize(data);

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
        <Scrollable vertical smooth className={styles.scrollable}>
        {summary ? (
          <>
            <Headline summary={summary} />
            <div className={styles.sectionHeader}>
              {text(translate, keyOf('SatisfactionTitle'), 'How satisfied are citizens with their leisure?')}
            </div>
            <div className={styles.chartHolder}>
              <SatisfactionChart summary={summary} />
            </div>
            <Bands summary={summary} />
            <div className={styles.sectionHeader}>{text(translate, keyOf('EffectTitle'), 'Effect on happiness')}</div>
            <HappinessGauge summary={summary} />
            <div className={styles.sectionHeader}>{text(translate, keyOf('TypesTitle'), 'Where citizens are spending their free time right now')}</div>
            <TypesList />
            <PanelFoldout
              header={<div className={InfoRowTheme.infoRow}>{text(translate, keyOf('VenuesTitle'), 'Busy and quiet places')}</div>}
              initialExpanded={false}
            >
              <VenuesTable />
            </PanelFoldout>
            <PanelFoldout
              header={<div className={InfoRowTheme.infoRow}>{text(translate, keyOf('ParksTitle'), 'Leisure districts')}</div>}
              initialExpanded={false}
            >
              <ParksList />
            </PanelFoldout>
            <PanelFoldout
              header={<div className={InfoRowTheme.infoRow}>{text(translate, keyOf('ShowDetail'), 'Detailed breakdown')}</div>}
              initialExpanded={false}
            >
              <DetailGrid summary={summary} data={data} />
            </PanelFoldout>
          </>
        ) : (
          <div className={styles.empty}>{text(translate, keyOf('Empty'), 'No citizens to show yet.')}</div>
        )}
        </Scrollable>
      </div>
    </Panel>
  );
};

export default Leisure;
