import type { Count } from '../data/stats.ts';

type Palette = { label: string; colors: readonly [number, string][] };

export const palettes = {
  plasma: {
    label: 'Plasma',
    colors: [
      [0.2, '#0d0887'],
      [0.4, '#7e03a8'],
      [0.6, '#cc4778'],
      [0.8, '#f89540'],
      [1, '#f0f921'],
    ],
  },
  viridis: {
    label: 'Viridis (color-blind safe)',
    colors: [
      [0.2, '#440154'],
      [0.4, '#3b528b'],
      [0.6, '#21918c'],
      [0.8, '#5ec962'],
      [1, '#fde725'],
    ],
  },
  ocean: {
    label: 'Ocean',
    colors: [
      [0.2, '#02275d'],
      [0.4, '#1266b0'],
      [0.6, '#00a3e0'],
      [0.8, '#48d9da'],
      [1, '#ffffff'],
    ],
  },
  fire: {
    label: 'Fire',
    colors: [
      [0.2, '#45150c'],
      [0.4, '#9c210b'],
      [0.6, '#ff6b00'],
      [0.8, '#ffc14d'],
      [1, '#fff5b0'],
    ],
  },
  emerald: {
    label: 'Emerald',
    colors: [
      [0.2, '#09392b'],
      [0.4, '#177b54'],
      [0.6, '#30b574'],
      [0.8, '#8af29e'],
      [1, '#f3ffba'],
    ],
  },
} as const satisfies Record<string, Palette>;
export type PaletteName = keyof typeof palettes;

/** CSS gradient with the same color stops as the heatmap. */
export function paletteCss(name: PaletteName): string {
  const [[, first], ...rest] = palettes[name].colors;
  return `linear-gradient(to right, ${first} 0%, ${rest.map(([at, color]) => `${color} ${((at - 0.2) / 0.8) * 100}%`).join(', ')})`;
}

/**
 * Five hues that stay distinguishable from each other in every pairing, including for the common
 * forms of color blindness. Further categories share one neutral color instead of near-duplicates.
 */
export const CATEGORY_COLORS = ['#1f6fd0', '#e8792b', '#0aa57f', '#b23a9a', '#8a6d00'];
export const OTHER_COLOR = '#5d6b78';
export const SINGLE_COLOR = '#0f6e63';

/** Colors follow the category's rank in the whole dataset, so filtering never recolors the map. */
export function assignCategoryColors(categories: Count[]): Map<string, string> {
  if (categories.length <= 1)
    return new Map(categories.map(({ label }) => [label, SINGLE_COLOR] as const));
  return new Map(
    categories.map(({ label }, index) => [label, CATEGORY_COLORS[index] ?? OTHER_COLOR] as const),
  );
}
