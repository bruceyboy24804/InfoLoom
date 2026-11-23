// Row layout of the int[] pushed by DistrictOverviewSystem. Keep in step with DistrictOverviewSystem.cs.
export const DO_STRIDE = 16;
const DO_RESIDENTS = 0;
const DO_HAPPINESS_SUM = 1;
const DO_LOW_LEISURE = 2;
const DO_AGE = 3; // child, teen, adult, elderly
const DO_AGE_COUNT = 4;
const DO_EDUCATION = 7; // uneducated .. highly educated
const DO_EDUCATION_COUNT = 5;
const DO_WORKING = 12;
const DO_STUDYING = 13;
const DO_OTHER = 14;
const PERCENT = 100;

/** Display choices, not game values. A value earns one level per floor it reaches (0 poor .. 3 good). */
const HAPPINESS_FLOOR_WEAK = 50;
const HAPPINESS_FLOOR_OKAY = 60;
const HAPPINESS_FLOOR_GOOD = 70;
const HAPPINESS_FLOORS: readonly number[] = [HAPPINESS_FLOOR_WEAK, HAPPINESS_FLOOR_OKAY, HAPPINESS_FLOOR_GOOD];
/** For leisure a lower share is better: one level per ceiling the share stays under. */
const LOW_LEISURE_CEILING_GOOD = 20;
const LOW_LEISURE_CEILING_OKAY = 35;
const LOW_LEISURE_CEILING_WEAK = 50;
const LOW_LEISURE_CEILINGS: readonly number[] = [
  LOW_LEISURE_CEILING_GOOD,
  LOW_LEISURE_CEILING_OKAY,
  LOW_LEISURE_CEILING_WEAK,
];

export interface DistrictRow {
  readonly name: string;
  readonly residents: number;
  readonly happiness: number; // 0-100, same basis as the game's average happiness
  readonly lowLeisurePct: number;
  readonly ages: readonly number[];
  readonly education: readonly number[];
  readonly work: readonly number[]; // working, studying, other
  readonly happinessLevel: number;
  readonly leisureLevel: number;
}

export const happinessLevel = (value: number): number => HAPPINESS_FLOORS.filter(floor => value >= floor).length;

export const leisureLevel = (lowPct: number): number => LOW_LEISURE_CEILINGS.filter(ceiling => lowPct <= ceiling).length;

const rowAt = (data: readonly number[], name: string, index: number): DistrictRow | null => {
  const offset = index * DO_STRIDE;
  if (offset + DO_STRIDE > data.length) {
    return null;
  }
  const residents = data[offset + DO_RESIDENTS];
  const happiness = residents > 0 ? data[offset + DO_HAPPINESS_SUM] / residents : 0;
  const lowLeisurePct = residents > 0 ? (data[offset + DO_LOW_LEISURE] / residents) * PERCENT : 0;
  return {
    name,
    residents,
    happiness,
    lowLeisurePct,
    ages: data.slice(offset + DO_AGE, offset + DO_AGE + DO_AGE_COUNT),
    education: data.slice(offset + DO_EDUCATION, offset + DO_EDUCATION + DO_EDUCATION_COUNT),
    work: [data[offset + DO_WORKING], data[offset + DO_STUDYING], data[offset + DO_OTHER]],
    happinessLevel: happinessLevel(happiness),
    leisureLevel: leisureLevel(lowLeisurePct),
  };
};

export const buildRows = (data: readonly number[] | undefined, names: readonly string[] | undefined): readonly DistrictRow[] =>
  (names ?? []).flatMap((name, index) => {
    const row = data ? rowAt(data, name, index) : null;
    return row ? [row] : [];
  });
