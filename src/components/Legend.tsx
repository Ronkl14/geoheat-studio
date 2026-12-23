import type { Filters } from '../data/filters';
import type { Count } from '../data/stats';
import { CATEGORY_COLORS, OTHER_COLOR, paletteCss } from '../map/palettes';
import type { MapStyle } from '../map/style';

type Props = {
  style: MapStyle;
  weightLabel: string;
  categories: Count[];
  colors: Map<string, string>;
  filters: Filters;
  onToggleCategory: (category: string) => void;
};

export default function Legend({
  style,
  weightLabel,
  categories,
  colors,
  filters,
  onToggleCategory,
}: Props) {
  const showCategories = style.showMarkers && categories.length > 1;
  if (!style.showHeat && !showCategories) return null;
  const others = categories.length - CATEGORY_COLORS.length;
  return (
    <section className="legend material" aria-label="Legend">
      {style.showHeat && (
        <div>
          <h2>{weightLabel}</h2>
          <div
            className="ramp"
            style={{ background: paletteCss(style.palette), opacity: style.opacity }}
            aria-hidden
          />
          <p className="ramp-ends">
            <span>Low</span>
            <span>Densest area</span>
          </p>
        </div>
      )}
      {showCategories && (
        <ul>
          {categories.slice(0, CATEGORY_COLORS.length).map(({ label }) => (
            <li key={label}>
              <button
                aria-pressed={filters.categories?.includes(label) ?? true}
                title="Show or hide this category"
                onClick={() => onToggleCategory(label)}
              >
                <span className="dot" style={{ background: colors.get(label) }} aria-hidden />
                <span dir="auto">{label}</span>
              </button>
            </li>
          ))}
          <li className="other">
            <span className="dot" style={{ background: OTHER_COLOR }} aria-hidden />
            {others > 0 ? `${others} more, or mixed` : 'Mixed categories'}
          </li>
        </ul>
      )}
    </section>
  );
}
