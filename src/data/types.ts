export type RawRow = Record<string, unknown>;

export type NumberFormat = 'dot' | 'comma';
export type DateOrder = 'dmy' | 'mdy';

export type MappedColumn =
  'latitude' | 'longitude' | 'place' | 'region' | 'country' | 'value' | 'category' | 'date';

export type ColumnMapping = Record<MappedColumn, string> & {
  mode: 'coordinates' | 'places';
  /** How to read "1,234" and "1.234" in the value column. `auto` infers it from the whole column. */
  numberFormat: 'auto' | NumberFormat;
  /** How to read "03/04/2024". `auto` infers it, and falls back to the year when it cannot. */
  dateOrder: 'auto' | DateOrder;
  excludeDuplicates: boolean;
};

export type PointStatus = 'ready' | 'unresolved' | 'invalid' | 'excluded';

/** Why a row is not on the map. */
export type PointReason =
  | 'missing-coordinates'
  | 'unreadable-coordinates'
  | 'out-of-range'
  | 'missing-place'
  | 'needs-place-match'
  | 'duplicate';

/** Something worth checking about a row that does not prevent it from being mapped. */
export type PointWarning =
  | 'missing-value'
  | 'unreadable-value'
  | 'negative-value'
  | 'unreadable-date'
  | 'zero-coordinates'
  | 'duplicate';

export type MappedPoint = {
  id: number;
  /** Row number as shown by a spreadsheet application (the header is normally row 1). */
  rowNumber: number;
  lat: number | null;
  lng: number | null;
  place: string;
  /** State, province or district, which tells apart towns of the same name in one country. */
  region: string;
  country: string;
  /** `null` when the value is missing or not a number. Never silently replaced with zero. */
  value: number | null;
  category: string;
  /** The date as it appears in the file. */
  date: string;
  /** Sortable normalized date: YYYY, YYYY-MM or YYYY-MM-DD. Empty when unknown. */
  dateKey: string;
  year: string;
  status: PointStatus;
  reason?: PointReason;
  warnings: PointWarning[];
  /** Name of the location the user confirmed for a row that had no coordinates. */
  matchedName?: string;
};

export type PlaceMatch = {
  lat: number;
  lng: number;
  /** The confirmed location, as named by the search service. */
  name: string;
  /** The place as written in the file. */
  place?: string;
};
export type PlaceMatches = Record<string, PlaceMatch>;

export type Dataset = {
  id: number;
  name: string;
  isDemo: boolean;
  headers: string[];
  rows: RawRow[];
  /** Spreadsheet row number of each entry in `rows`. */
  rowNumbers: number[];
  /** Plain-language notes about anything the importer had to adjust. */
  notices: string[];
  source: {
    kind: 'csv' | 'xlsx';
    encoding?: string;
    sheet?: string;
    sheets?: string[];
  };
};
