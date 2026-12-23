import { cleanNumericText } from './numbers.ts';

export type Axis = 'latitude' | 'longitude';
export const AXIS_LIMIT: Record<Axis, number> = { latitude: 90, longitude: 180 };

const COORDINATE =
  /^([NSEW])? ?([+-]?\d+(?:\.\d*)?|[+-]?\.\d+) ?(?:°|º|deg)? ?(?:(\d+(?:\.\d+)?) ?['′’] ?(?:(\d+(?:\.\d+)?) ?(?:["″”]|'') ?)?)?([NSEW])?$/i;

/**
 * Reads decimal degrees ("51.5", "51,5"), hemisphere letters ("0.13 W") and
 * degrees-minutes-seconds (51°30'26"N). Range is checked separately so that the caller can
 * tell "not a coordinate" from "impossible coordinate".
 */
export function parseCoordinate(input: unknown, axis: Axis): number | null {
  if (typeof input === 'number') return Number.isFinite(input) ? input : null;
  if (input instanceof Date || typeof input === 'boolean') return null;
  // Coordinates never have thousands separators, so a comma can only be a decimal mark.
  const text = cleanNumericText(input).replace(/(\d),(\d)/g, '$1.$2');
  const match = COORDINATE.exec(text);
  if (!match) return null;
  const [, prefix, degreesText, minutesText, secondsText, suffix] = match;
  if (prefix && suffix) return null;
  const hemisphere = (prefix ?? suffix ?? '').toUpperCase();
  if (hemisphere && !(axis === 'latitude' ? 'NS' : 'EW').includes(hemisphere)) return null;
  const minutes = Number(minutesText ?? 0);
  const seconds = Number(secondsText ?? 0);
  if (minutes >= 60 || seconds >= 60) return null;
  const degrees = Number(degreesText);
  if (minutesText && !Number.isInteger(degrees)) return null;
  const negative = degreesText.startsWith('-');
  if (hemisphere && negative) return null; // "-5 S" contradicts itself; do not guess.
  const magnitude = Math.abs(degrees) + minutes / 60 + seconds / 3600;
  return negative || hemisphere === 'S' || hemisphere === 'W' ? -magnitude : magnitude;
}

export function isInRange(value: number, axis: Axis): boolean {
  return Math.abs(value) <= AXIS_LIMIT[axis];
}
