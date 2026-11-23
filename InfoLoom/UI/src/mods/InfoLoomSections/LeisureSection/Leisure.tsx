import React, { FC } from 'react';
import { useValue } from 'cs2/api';
import { useLocalization } from 'cs2/l10n';
import { DraggablePanelProps, Panel, PanelFoldout, Scrollable, Tooltip } from 'cs2/ui';
import classNames from 'classnames';
import { InfoRowTheme, LeisureData } from 'mods/bindings';
import { DistrictSelector } from 'mods/InfoloomInfoviewContents/DistrictSelector/districtSelector';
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
  summarize,
} from 'mods/domain/leisureData';
import { asPercent, formatNumber, text } from 'mods/domain/panelText';
import styles from './Leisure.module.scss';

const PERCENT = 100;
const CELL_CONTRAST = 0.6;
const CELL_MIN_OPACITY = 0.06;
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

const keyOf = (name: string): string => `InfoLoomTwo.LeisurePanel[${name}]`;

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

const Histogram: FC<HeadlineProps> = ({ summary }) => {
  const { translate } = useLocalization();
  const bounds = bandBounds(summary.wellbeingThreshold);
  const tallest = Math.max(...summary.bins, 1);
  const markerLeft = (summary.wellbeingThreshold / MAX_WELLBEING) * PERCENT;
  return (
    <div>
      <div className={styles.histogramLabel} style={{ width: `${markerLeft}%` }}>
        {`${text(translate, keyOf('LookingForLeisure'), 'Looking for leisure')}: ${asPercent(summary.inZone, summary.total)}%`}
      </div>
      <div className={styles.histogram}>
        {summary.bins.map((count, index) => {
          const band = bandOf(index * WELLBEING_STEP, bounds);
          const from = Math.round(((index * WELLBEING_STEP) / MAX_WELLBEING) * PERCENT);
          const to = Math.round((((index + 1) * WELLBEING_STEP) / MAX_WELLBEING) * PERCENT);
          return (
            <Tooltip
              key={index}
              tooltip={`${formatNumber(count)} ${text(translate, keyOf('Citizens'), 'citizens')} (${asPercent(count, summary.total)}%) · ${from}% – ${to}%`}
            >
              <div className={styles.barSlot}>
                <div
                  className={styles.bar}
                  style={{ height: `${(count / tallest) * PERCENT}%`, backgroundColor: BAND_COLORS[band] }}
                />
              </div>
            </Tooltip>
          );
        })}
        <div className={styles.marker} style={{ left: `${markerLeft}%` }} />
      </div>
      <div className={styles.axis}>
        <span>{text(translate, keyOf('AxisLow'), 'Very low')}</span>
        <span>{text(translate, keyOf('AxisTitle'), 'Satisfaction with leisure')}</span>
        <span>{text(translate, keyOf('AxisHigh'), 'Fully satisfied')}</span>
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

const TOP_ROW = LEISURE_GRID_SIDE - 1;
const ROW_PADDING = 1; // empty quality rows kept above and below the occupied ones
const MIN_ROWS = 5;
const HALF = 2;

const DetailGrid: FC<{ readonly summary: LeisureSummary; readonly data: readonly number[] }> = ({ summary, data }) => {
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
  return (
    <div>
      <div className={styles.detailHelp}>
        {text(
          translate,
          keyOf('DetailHelp'),
          'Each square is a group of citizens. Left to right: how recently they enjoyed leisure. Bottom to top: how good that leisure was. Brighter squares have more citizens.'
        )}
      </div>
      {uniform && (
        <div className={styles.notice}>
          {`${text(translate, keyOf('QualityUniformA'), 'Every citizen currently has the same leisure quality:')} ${lowQuality}. ${text(translate, keyOf('QualityUniformB'), 'It changes as citizens visit leisure places.')}`}
        </div>
      )}
      <div className={styles.grid}>
        {rows.map(quality => (
          <div key={quality} className={styles.gridRow}>
            <div className={styles.rowLabel}>{quality}</div>
            {range(LEISURE_GRID_SIDE).map(counter => {
              const citizens = cells[quality * LEISURE_GRID_SIDE + counter].citizens;
              const inZone = inSeekZone(counter, quality, summary);
              const opacity = CELL_MIN_OPACITY + (1 - CELL_MIN_OPACITY) * Math.pow(citizens / tallest, CELL_CONTRAST);
              return (
                <Tooltip
                  key={counter}
                  tooltip={`${formatNumber(citizens)} ${text(translate, keyOf('Citizens'), 'citizens')} (${asPercent(citizens, summary.total)}%) · ${inZone ? text(translate, keyOf('CellLooking'), 'Running low, looking for leisure') : text(translate, keyOf('CellNotLooking'), 'Not looking for leisure right now')}`}
                >
                  <div className={styles.cell}>
                    <div className={classNames(styles.cellFill, inZone && styles.cellZone)} style={{ opacity }} />
                  </div>
                </Tooltip>
              );
            })}
          </div>
        ))}
        <div className={styles.gridRow}>
          <div className={styles.rowLabel} />
          {range(LEISURE_GRID_SIDE).map(counter => (
            <div key={counter} className={styles.countLabel}>
              {counter}
            </div>
          ))}
        </div>
      </div>
      <div className={styles.keyRow}>
        <div className={styles.keyItem}>
          <div className={classNames(styles.keySwatch, styles.cellZone)} />
          {text(translate, keyOf('LookingForLeisure'), 'Looking for leisure')}
        </div>
        <div className={styles.keyItem}>
          <div className={styles.keySwatch} />
          {text(translate, keyOf('KeyNotLooking'), 'Not looking')}
        </div>
      </div>
      <div className={styles.gridAxis}>
        <span>{text(translate, keyOf('GridAxisX'), 'Across: needs leisure now → just enjoyed leisure (0 to 15)')}</span>
        <span>{text(translate, keyOf('GridAxisY'), 'Down the side: quality of leisure so far. Only rows near where citizens are are shown.')}</span>
      </div>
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
            <Histogram summary={summary} />
            <Bands summary={summary} />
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
