// Row layout of the int[] pushed by DistrictOverviewSystem. Keep in step with DistrictOverviewSystem.cs.
export const DO_STRIDE = 70;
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
const DO_HOUSEHOLDS = 15;
const DO_WEALTH = 16; // vanilla HouseholdWealthKey: wretched .. wealthy
const DO_WEALTH_COUNT = 5;
const DO_RENT_SUM = 21;
const DO_RENT_PAYERS = 22;
const DO_LAND_VALUE_SUM = 23;
const DO_LAND_VALUE_SAMPLES = 24;
const DO_COMPANIES_COMMERCIAL = 25;
const DO_COMPANIES_INDUSTRIAL = 26;
const DO_COMPANIES_OFFICE = 27;
const DO_JOBS_TOTAL = 28;
const DO_JOBS_FILLED = 29;
const DO_BUILDINGS_RESIDENTIAL = 30;
const DO_BUILDINGS_COMMERCIAL = 31;
const DO_BUILDINGS_INDUSTRIAL = 32;
const DO_BUILDINGS_OFFICE = 33;
const DO_BUILDINGS_SERVICE = 34;
const DO_ABANDONED = 35;
const DO_CONDEMNED = 36;
const DO_ON_MARKET = 37;
const DO_DWELLINGS = 38;
const DO_DWELLINGS_OCCUPIED = 39;
/** One slot per Game.City.CityService value, in enum order. */
export const SERVICE_COUNT = 14;
const DO_SERVICES_IN_DISTRICT = 40;
const DO_SERVICES_ASSIGNED = DO_SERVICES_IN_DISTRICT + SERVICE_COUNT;
const DO_AREA = 68;
const PERCENT = 100;
const SQUARE_METRES_PER_HECTARE = 10000;

/** Display choices, not game values. A value earns one level per floor it reaches (0 poor .. 3 good). */
const HAPPINESS_FLOOR_WEAK = 50;
const HAPPINESS_FLOOR_OKAY = 60;
const HAPPINESS_FLOOR_GOOD = 70;
const HAPPINESS_FLOORS: readonly number[] = [HAPPINESS_FLOOR_WEAK, HAPPINESS_FLOOR_OKAY, HAPPINESS_FLOOR_GOOD];
/** For leisure a lower share is better: one level per ceiling the share stays under. */
const LOW_LEISURE_CEILING_GOOD = 20;
const LOW_LEISURE_CEILING_OKAY = 35;
const LOW_LEISURE_CEILING_WEAK = 50;
const LOW_LEISURE_CEILINGS: readonly number[] = [LOW_LEISURE_CEILING_GOOD, LOW_LEISURE_CEILING_OKAY, LOW_LEISURE_CEILING_WEAK];

export interface DistrictRow {
  readonly index: number; // 0 = whole city, matches the policy rows sent by C#
  readonly name: string;
  // People
  readonly residents: number;
  readonly happiness: number; // 0-100, same basis as the game's average happiness
  readonly lowLeisurePct: number;
  readonly ages: readonly number[];
  readonly education: readonly number[];
  readonly work: readonly number[]; // working, studying, other
  readonly happinessLevel: number;
  readonly leisureLevel: number;
  // Economy
  readonly households: number;
  readonly wealth: readonly number[];
  readonly averageRent: number;
  readonly averageLandValue: number;
  readonly companies: readonly number[]; // commercial, industrial, office
  readonly jobs: number;
  readonly jobsFilled: number;
  readonly jobsFilledPct: number;
  // Buildings
  readonly buildings: readonly number[]; // residential, commercial, industrial, office, city service
  readonly abandoned: number;
  readonly condemned: number;
  readonly onMarket: number;
  readonly dwellings: number;
  readonly dwellingsOccupied: number;
  readonly hectares: number;
  // Services, indexed by Game.City.CityService
  readonly servicesInDistrict: readonly number[];
  readonly servicesAssigned: readonly number[];
}

export const happinessLevel = (value: number): number => HAPPINESS_FLOORS.filter(floor => value >= floor).length;

export const leisureLevel = (lowPct: number): number => LOW_LEISURE_CEILINGS.filter(ceiling => lowPct <= ceiling).length;

const ratio = (part: number, whole: number): number => (whole > 0 ? part / whole : 0);

const rowAt = (data: readonly number[], name: string, index: number): DistrictRow | null => {
  const offset = index * DO_STRIDE;
  if (offset + DO_STRIDE > data.length) {
    return null;
  }
  const at = (slot: number): number => data[offset + slot];
  const slice = (slot: number, count: number): readonly number[] => data.slice(offset + slot, offset + slot + count);
  const residents = at(DO_RESIDENTS);
  const happiness = ratio(at(DO_HAPPINESS_SUM), residents);
  const lowLeisurePct = ratio(at(DO_LOW_LEISURE), residents) * PERCENT;
  return {
    index,
    name,
    residents,
    happiness,
    lowLeisurePct,
    ages: slice(DO_AGE, DO_AGE_COUNT),
    education: slice(DO_EDUCATION, DO_EDUCATION_COUNT),
    work: [at(DO_WORKING), at(DO_STUDYING), at(DO_OTHER)],
    happinessLevel: happinessLevel(happiness),
    leisureLevel: leisureLevel(lowLeisurePct),
    households: at(DO_HOUSEHOLDS),
    wealth: slice(DO_WEALTH, DO_WEALTH_COUNT),
    averageRent: ratio(at(DO_RENT_SUM), at(DO_RENT_PAYERS)),
    averageLandValue: ratio(at(DO_LAND_VALUE_SUM), at(DO_LAND_VALUE_SAMPLES)),
    companies: [at(DO_COMPANIES_COMMERCIAL), at(DO_COMPANIES_INDUSTRIAL), at(DO_COMPANIES_OFFICE)],
    jobs: at(DO_JOBS_TOTAL),
    jobsFilled: at(DO_JOBS_FILLED),
    jobsFilledPct: ratio(at(DO_JOBS_FILLED), at(DO_JOBS_TOTAL)) * PERCENT,
    buildings: [
      at(DO_BUILDINGS_RESIDENTIAL),
      at(DO_BUILDINGS_COMMERCIAL),
      at(DO_BUILDINGS_INDUSTRIAL),
      at(DO_BUILDINGS_OFFICE),
      at(DO_BUILDINGS_SERVICE),
    ],
    abandoned: at(DO_ABANDONED),
    condemned: at(DO_CONDEMNED),
    onMarket: at(DO_ON_MARKET),
    dwellings: at(DO_DWELLINGS),
    dwellingsOccupied: at(DO_DWELLINGS_OCCUPIED),
    hectares: at(DO_AREA) / SQUARE_METRES_PER_HECTARE,
    servicesInDistrict: slice(DO_SERVICES_IN_DISTRICT, SERVICE_COUNT),
    servicesAssigned: slice(DO_SERVICES_ASSIGNED, SERVICE_COUNT),
  };
};

export const buildRows = (data: readonly number[] | undefined, names: readonly string[] | undefined): readonly DistrictRow[] =>
  (names ?? []).flatMap((name, index) => {
    const row = data ? rowAt(data, name, index) : null;
    return row ? [row] : [];
  });

/** Active policy prefab names per row index, from the "row\tprefabName" strings C# sends. */
export const policiesByRow = (entries: readonly string[] | undefined): ReadonlyMap<number, readonly string[]> =>
  (entries ?? []).reduce((map, entry) => {
    const [row, name] = entry.split('\t');
    const index = Number(row);
    return name ? new Map(map).set(index, [...(map.get(index) ?? []), name]) : map;
  }, new Map<number, readonly string[]>());
