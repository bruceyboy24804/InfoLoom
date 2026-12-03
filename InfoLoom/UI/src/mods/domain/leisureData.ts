// Layout of the int[] pushed by LeisureDataSystem. Keep in step with LeisureDataSystem.cs.
export const LEISURE_GRID_SIDE = 16; // index = quality * 16 + counter
export const LEISURE_INDEX_TOTAL = 256;
export const LEISURE_INDEX_IN_ZONE = 257;
export const LEISURE_INDEX_ON_LEISURE = 258;
export const LEISURE_INDEX_HAPPINESS_X10 = 259;
export const LEISURE_INDEX_WELLBEING_THRESHOLD = 260;
export const LEISURE_INDEX_COUNTER_THRESHOLD = 261;
export const LEISURE_INDEX_CURVE_START = 262; // effect x100 at each wellbeing 0..225
export const LEISURE_RESULTS_LENGTH = 262; // without the curve (older builds)
export const LEISURE_RESULTS_WITH_CURVE = 488;

export const MAX_WELLBEING = 225; // counter 15 x quality 15
export const HISTOGRAM_BINS = 15;
export const WELLBEING_STEP = MAX_WELLBEING / HISTOGRAM_BINS;

const DEFAULT_SEEK_WELLBEING = 76;
const HAPPINESS_SCALE = 10; // the C# side sends the happiness effect times ten
const CURVE_SCALE = 100; // the curve samples are the effect times a hundred
/** Where the second and third plain-language groups start, as multiples of the game's seek threshold. */
const SECOND_BAND_MULTIPLIER = 1.5;
const THIRD_BAND_MULTIPLIER = 2;
const BAND_MULTIPLIERS: readonly number[] = [1, SECOND_BAND_MULTIPLIER, THIRD_BAND_MULTIPLIER];

/** Same red-to-green scale everywhere, worst first. */
export const BAND_COLORS: readonly string[] = ['#f0626c', '#f2a84b', '#b2d05c', '#4fcf86'];

export interface LeisureSummary {
  readonly total: number;
  readonly inZone: number;
  readonly onLeisure: number;
  readonly meanHappinessEffect: number;
  readonly wellbeingThreshold: number;
  readonly counterThreshold: number;
  readonly bins: readonly number[];
  /** Average happiness effect of each group, or null when the group is empty or the curve was not sent. */
  readonly bandEffects: readonly (number | null)[];
  readonly bands: readonly number[]; // unsatisfied, somewhat satisfied, satisfied, very satisfied
}

interface GridCell {
  readonly counter: number;
  readonly quality: number;
  readonly citizens: number;
}

export const range = (length: number): number[] => Array.from({ length }, (_, index) => index);

/** Wellbeing cut-offs between the four plain-language groups. The first is the game's own seek threshold. */
export const bandBounds = (wellbeingThreshold: number): readonly number[] => {
  const threshold = wellbeingThreshold > 0 ? wellbeingThreshold : DEFAULT_SEEK_WELLBEING;
  return BAND_MULTIPLIERS.map(multiplier => Math.round(threshold * multiplier));
};

/** How many of the cut-offs this wellbeing has reached: 0 is the lowest group. */
export const bandOf = (wellbeing: number, bounds: readonly number[]): number =>
  bounds.filter(bound => wellbeing >= bound).length;

export const gridCells = (data: readonly number[]): readonly GridCell[] =>
  range(LEISURE_GRID_SIDE).flatMap(quality =>
    range(LEISURE_GRID_SIDE).map(counter => ({
      counter,
      quality,
      citizens: data[quality * LEISURE_GRID_SIDE + counter],
    }))
  );

const sum = (values: readonly number[]): number => values.reduce((total, value) => total + value, 0);

export const summarize = (data: readonly number[] | undefined): LeisureSummary | null => {
  if (!data || data.length < LEISURE_RESULTS_LENGTH || data[LEISURE_INDEX_TOTAL] <= 0) {
    return null;
  }
  const total = data[LEISURE_INDEX_TOTAL];
  const threshold = data[LEISURE_INDEX_WELLBEING_THRESHOLD];
  const bounds = bandBounds(threshold);
  const cells = gridCells(data);
  const wellbeingOf = (cell: GridCell): number => cell.counter * cell.quality;
  const binOf = (cell: GridCell): number => Math.min(HISTOGRAM_BINS - 1, Math.floor(wellbeingOf(cell) / WELLBEING_STEP));

  return {
    total,
    inZone: data[LEISURE_INDEX_IN_ZONE],
    onLeisure: data[LEISURE_INDEX_ON_LEISURE],
    meanHappinessEffect: data[LEISURE_INDEX_HAPPINESS_X10] / total / HAPPINESS_SCALE,
    wellbeingThreshold: threshold,
    counterThreshold: data[LEISURE_INDEX_COUNTER_THRESHOLD],
    bins: range(HISTOGRAM_BINS).map(bin => sum(cells.filter(cell => binOf(cell) === bin).map(cell => cell.citizens))),
    bandEffects: range(bounds.length + 1).map(band => {
      const members = cells.filter(cell => cell.citizens > 0 && bandOf(wellbeingOf(cell), bounds) === band);
      const count = sum(members.map(cell => cell.citizens));
      if (count <= 0 || data.length < LEISURE_RESULTS_WITH_CURVE) {
        return null;
      }
      const effectSum = sum(members.map(cell => data[LEISURE_INDEX_CURVE_START + wellbeingOf(cell)] * cell.citizens));
      return effectSum / count / CURVE_SCALE;
    }),
    bands: range(bounds.length + 1).map(band =>
      sum(cells.filter(cell => bandOf(wellbeingOf(cell), bounds) === band).map(cell => cell.citizens))
    ),
  };
};

export const inSeekZone = (counter: number, quality: number, summary: LeisureSummary): boolean =>
  counter <= summary.counterThreshold && counter * quality < summary.wellbeingThreshold;
