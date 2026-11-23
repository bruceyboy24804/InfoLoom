// Layout of the arrays pushed by LeisureVenueSystem. Keep in step with LeisureVenueSystem.cs.
const VENUE_STRIDE = 5;
const VENUE_VISITORS = 0;
const VENUE_CAPACITY = 1;
const VENUE_EFFICIENCY = 2;
const VENUE_TYPE = 3;
const VENUE_CATEGORY = 4;

const PARK_STRIDE = 8;
const PARK_STARS_X100 = 0;
const PARK_VISITORS = 1;
const PARK_CAPACITY = 2;
const PARK_REVIEWS = 3;
const PARK_LOW_EFFICIENCY_PCT = 4;
const PARK_AMENITIES_PCT = 5;
const PARK_WARN_PCT = 6;
const PARK_CLOSED = 7;

const STARS_SCALE = 100;
const UNDER_PERFORMING_BELOW = 70; // building efficiency, percent
const CROWDED_ABOVE = 0.9;
const QUIET_BELOW = 0.3;
// Both the sort rank and the colour level (0 poor .. 3 good) of a venue status.
const LEVEL_OKAY = 2;
const LEVEL_GOOD = 3;

export interface TextKey {
  readonly key: string;
  readonly fallback: string;
}

/** One entry per game LeisureType, in enum order (Game.Agents.LeisureType); the last entry is "no type". */
export const LEISURE_TYPE_LABELS: readonly TextKey[] = [
  { key: 'TypeMeals', fallback: 'Restaurants and cafes' },
  { key: 'TypeEntertainment', fallback: 'Entertainment' },
  { key: 'TypeCommercial', fallback: 'Shopping' },
  { key: 'TypeIndoors', fallback: 'Indoor public spaces' },
  { key: 'TypeTravel', fallback: 'Travel' },
  { key: 'TypePark', fallback: 'Parks' },
  { key: 'TypeBeach', fallback: 'Beaches' },
  { key: 'TypeAttractions', fallback: 'Attractions' },
  { key: 'TypeRelaxation', fallback: 'Spas and relaxation' },
  { key: 'TypeSightseeing', fallback: 'Sightseeing' },
  { key: 'TypeLargePark', fallback: 'Large parks' },
  { key: 'TypeZoo', fallback: 'Zoos' },
  { key: 'TypeNature', fallback: 'Nature reserves' },
  { key: 'TypeAmusement', fallback: 'Amusement parks' },
  { key: 'TypeAmenities', fallback: 'Leisure district facilities' },
  { key: 'TypeOther', fallback: 'Other' },
];
const OTHER_TYPE = LEISURE_TYPE_LABELS.length - 1;

/** The three vanilla venue categories (Game.Citizens.LeisureCategory). */
export const VENUE_CATEGORY_LABELS: readonly TextKey[] = [
  { key: 'CategoryDistrict', fallback: 'Leisure district' },
  { key: 'CategoryPlayerBuilt', fallback: 'City-built' },
  { key: 'CategoryCommercial', fallback: 'Commercial' },
];

export interface VenueRow {
  readonly name: string;
  readonly type: TextKey;
  readonly category: TextKey;
  readonly visitors: number;
  readonly capacity: number;
  readonly efficiency: number;
  readonly busy: number;
  readonly status: VenueStatus;
}

export interface VenueStatus extends TextKey {
  readonly rank: number; // lower sorts first
  readonly level: number; // 0 poor .. 3 good, indexes the red-to-green colours
}

/** First matching rule wins. */
const STATUS_RULES: readonly { readonly matches: (row: Omit<VenueRow, 'status'>) => boolean; readonly status: VenueStatus }[] = [
  { matches: row => row.efficiency < UNDER_PERFORMING_BELOW, status: { key: 'StatusUnder', fallback: 'Under-performing', rank: 0, level: 0 } },
  { matches: row => row.busy > CROWDED_ABOVE, status: { key: 'StatusCrowded', fallback: 'Crowded', rank: 1, level: 1 } },
  { matches: row => row.busy < QUIET_BELOW, status: { key: 'StatusQuiet', fallback: 'Quiet', rank: LEVEL_OKAY, level: LEVEL_OKAY } },
  { matches: () => true, status: { key: 'StatusFine', fallback: 'Fine', rank: LEVEL_GOOD, level: LEVEL_GOOD } },
];

const labelAt = (labels: readonly TextKey[], index: number, fallbackIndex: number): TextKey =>
  labels[index] ?? labels[fallbackIndex];

export const buildVenues = (data: readonly number[] | undefined, names: readonly string[] | undefined): readonly VenueRow[] =>
  (names ?? []).flatMap((name, index) => {
    const offset = index * VENUE_STRIDE;
    if (!data || offset + VENUE_STRIDE > data.length) {
      return [];
    }
    const visitors = data[offset + VENUE_VISITORS];
    const capacity = data[offset + VENUE_CAPACITY];
    const base = {
      name,
      type: labelAt(LEISURE_TYPE_LABELS, data[offset + VENUE_TYPE], OTHER_TYPE),
      category: labelAt(VENUE_CATEGORY_LABELS, data[offset + VENUE_CATEGORY], VENUE_CATEGORY_LABELS.length - 1),
      visitors,
      capacity,
      efficiency: data[offset + VENUE_EFFICIENCY],
      busy: capacity > 0 ? visitors / capacity : 0,
    };
    const rule = STATUS_RULES.find(candidate => candidate.matches(base)) ?? STATUS_RULES[STATUS_RULES.length - 1];
    return [{ ...base, status: rule.status }];
  });

export interface TypeRow {
  readonly label: TextKey;
  readonly visitors: number;
}

/** Visitors per leisure type right now, most visited first; types nobody is visiting are left out. */
export const buildTypes = (counts: readonly number[] | undefined): readonly TypeRow[] =>
  (counts ?? [])
    .map((visitors, index) => ({ label: labelAt(LEISURE_TYPE_LABELS, index, OTHER_TYPE), visitors }))
    .filter(row => row.visitors > 0)
    .sort((a, b) => b.visitors - a.visitors);

export interface ParkRow {
  readonly name: string;
  readonly stars: number;
  readonly reviews: number;
  readonly visitors: number;
  readonly capacity: number;
  readonly closed: boolean;
  readonly complaints: readonly TextKey[];
}

export const buildParks = (data: readonly number[] | undefined, names: readonly string[] | undefined): readonly ParkRow[] =>
  (names ?? []).flatMap((name, index) => {
    const offset = index * PARK_STRIDE;
    if (!data || offset + PARK_STRIDE > data.length) {
      return [];
    }
    const warn = data[offset + PARK_WARN_PCT];
    const complaints: readonly TextKey[] = [
      ...(data[offset + PARK_LOW_EFFICIENCY_PCT] >= warn
        ? [{ key: 'ComplaintLowEfficiency', fallback: 'Buildings are running below capacity' }]
        : []),
      ...(data[offset + PARK_AMENITIES_PCT] >= warn
        ? [{ key: 'ComplaintAmenities', fallback: "Visitors can't find facilities like toilets or snacks" }]
        : []),
    ];
    return [
      {
        name,
        stars: data[offset + PARK_STARS_X100] / STARS_SCALE,
        reviews: data[offset + PARK_REVIEWS],
        visitors: data[offset + PARK_VISITORS],
        capacity: data[offset + PARK_CAPACITY],
        closed: data[offset + PARK_CLOSED] === 1,
        complaints,
      },
    ];
  });
