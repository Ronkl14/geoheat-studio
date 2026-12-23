import type { PointReason, PointStatus, PointWarning } from './types.ts';

export const REASON_TEXT: Record<PointReason, string> = {
  'missing-coordinates': 'Latitude or longitude is empty',
  'unreadable-coordinates': 'Latitude or longitude is not a readable coordinate',
  'out-of-range': 'Latitude is beyond ±90 or longitude is beyond ±180',
  'missing-place': 'Place name is empty',
  'needs-place-match': 'No coordinates yet; the place name needs a confirmed match',
  duplicate: 'Exact duplicate of an earlier row',
};

export const WARNING_TEXT: Record<PointWarning, string> = {
  'missing-value': 'Value is empty; not counted in the heatmap or statistics',
  'unreadable-value': 'Value is not a number; not counted in the heatmap or statistics',
  'negative-value': 'Negative value; not drawn in the weighted heatmap',
  'unreadable-date': 'Date could not be read; hidden when a date filter is active',
  'zero-coordinates': 'Coordinates are exactly 0, 0, which often stands for "missing"',
  duplicate: 'Exact duplicate of an earlier row',
};

export const STATUS_TEXT: Record<PointStatus, string> = {
  ready: 'On map',
  unresolved: 'Needs place match',
  invalid: 'Not mappable',
  excluded: 'Left out',
};
