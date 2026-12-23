# GeoHeat Studio

Turn a CSV or Excel file into an interactive heatmap and marker map, in the browser and without writing code.

**[Open the live app](https://geoheat-studio-production.up.railway.app/)** (the hosted version may be older than this repository)

![GeoHeat Studio showing the synthetic demo dataset as a heatmap between the data and summary panels](docs/screenshot.png)

_The bundled demo dataset. All records are synthetic. Map © OpenStreetMap contributors._

## Why

Researchers often have locations in a spreadsheet and need to see where things concentrate. A full GIS takes time to learn, and online map services usually require uploading the data. GeoHeat Studio covers the step in between: open a file, check the columns, look at the map, export the result. It grew out of a tool made for academic research and works with any subject.

## Features

- **Import** CSV, TSV and Excel (`.xlsx`) by button or drag and drop. Delimiter, text encoding and sheet are detected and can be changed. Files are parsed in a cancellable background worker.
- **Column suggestions** based on names and content, with manual override.
- **A data quality report** that accounts for every row: on the map, waiting for a place match, or not mappable, with the reason. Problem rows can be listed and exported.
- **Place names without coordinates**, in any script: look a place up in OpenStreetMap, compare the numbered candidates on the map and confirm one, or type coordinates. Country and state columns narrow the search. The app says so when several places share a name, or when only streets and stations were found. Nothing is placed on the map without confirmation.
- **Weighted or unweighted heatmap** with palette, radius, blur, intensity and opacity.
- **Markers** colored by category, optionally grouped, with details for every record at a spot.
- **Filters** by category and date, and a summary for everything shown or only the visible area.
- **Export** of filtered rows (CSV, with your other columns kept), problem rows (CSV) and the map (PNG, with legend and attribution).

## Supported data

One record per row, with column names in the first non-empty row. Only a location is required.

| Column    | Accepted                                                                                                                     |
| --------- | ---------------------------------------------------------------------------------------------------------------------------- |
| Latitude  | WGS 84 degrees: `51.5074`, `51,5074`, `51.5 N`, `51°30'26"N`                                                                 |
| Longitude | As above, within ±180                                                                                                        |
| Place     | Any text, any script. Used for display, or for matching when a row has no coordinates                                        |
| Region    | State, province or district. Separates places with the same name in one country                                              |
| Country   | A name in one of 29 languages, or a two-letter code: `Israel`, `ישראל`, `IL`                                                 |
| Value     | `1234.5`, `1,234.5`, `1.234,5`, `1 234,5`. The format is inferred from the whole column and can be set                       |
| Category  | Any text                                                                                                                     |
| Date      | Excel dates, `2024`, `2024-03`, `2024-03-18`, `18/03/2024`, `3/18/2024`, `18 March 2024`. Ambiguous day/month order is asked |

Unreadable values are reported and left out. They are never turned into zero.

### Example files

- [`src/demo.csv`](src/demo.csv): 341 synthetic bird survey records, including a few deliberate mistakes
- [`public/examples/geoheat-example.xlsx`](public/examples/geoheat-example.xlsx): the same data as a workbook with two sheets
- [`public/examples/place-names.csv`](public/examples/place-names.csv): place names in several scripts, without coordinates

All three can also be downloaded from **Help** in the app.

## Privacy

Your file is read in the browser and is never uploaded. Two things do reach other servers:

- **Map tiles.** The tile server sees which area you are viewing. Choose the _Land outline_ base map to avoid this.
- **Place searches.** The text in the search box goes to Nominatim when you press Search.

A content security policy in `index.html` restricts the page's connections to its own origin, the tile servers and Nominatim.

## Development

Requires Node.js 20.19+ or 22.12+.

```bash
npm install
npm run dev
```

| Command                                                       | Purpose                                      |
| ------------------------------------------------------------- | -------------------------------------------- |
| `npm run build`                                               | Type check and build into `dist/`            |
| `npm run preview`                                             | Serve the build                              |
| `npm test`                                                    | Unit tests (Node test runner)                |
| `npm run test:e2e`                                            | Browser tests against the build (Playwright) |
| `npm run verify:geocoding`                                    | Accuracy check on recorded real answers      |
| `npm run lint` / `npm run format:check` / `npm run typecheck` | Static checks                                |

Run `npm run build` before `npm run test:e2e`, and `npx playwright install chromium` the first time. The browser tests replace the external services with stubs. They use Chromium; set `BROWSER=firefox` or `BROWSER=webkit` for another browser, as CI does. `npm run verify:geocoding -- --live` queries the real Nominatim, slowly; see the [test files](tests/fixtures/geo/README.md) before using it. The development server listens on localhost only; use `npm run dev -- --host` to open it to your network.

### Deployment

The build is a static site: serve `dist/` from the root of a domain. No server code, environment variables or database are needed.

## Architecture

React 19, TypeScript, Vite and Leaflet, with Papa Parse for CSV and `read-excel-file` for Excel.

```text
file ─▶ services/parse.worker ─▶ Dataset ─▶ data/mapping ─▶ points ─▶ data/filters ─▶ map, summary, export
                                               ▲
                              column mapping + confirmed places
```

- `src/data/`: pure functions without browser APIs, for numbers, dates, coordinates, column detection, mapping, filters and statistics. Most unit tests are here.
- `src/services/`: file parsing, geocoding, CSV export.
- `src/map/`: heat layer, clustering, palettes, base maps, popups, image export.
- `src/hooks/useWorkspace.ts`: the dataset, its mapping and confirmed places. Everything else is derived from these.
- `src/components/`, `src/panels/`: the interface.
- `tests/`, `e2e/`: unit and browser tests.
- `scripts/`: generators for the example data and the land outline.

## Limitations

- The heatmap is a visual aid. It is relative to the densest spot at the current zoom, and is not adjusted for population or survey effort. It is not a statistical estimate.
- Points only: no shapefiles, GeoJSON, polygons or choropleths. Projected coordinates (UTM, national grids) must be converted first.
- Search results are as good as OpenStreetMap's data. Some spellings find nothing or only streets; the app then suggests what to try.
- One location per search. Public Nominatim does not allow bulk geocoding, so this suits tens of places, not thousands. Its limit of one request per second applies to all users of a hosted copy together.
- Nothing is saved between visits. Export the mapped rows to keep matched coordinates; the export can be imported again.
- Files up to 50 MB. No legacy `.xls`, and no two-digit years.
- The first five categories get their own color, the others share one.
- Data that crosses the 180° meridian is shown at both edges of the map.

## Map data and services

- Map data and place search © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL. Tiles and [Nominatim](https://operations.osmfoundation.org/policies/nominatim/) are community-funded and have [usage policies](https://operations.osmfoundation.org/policies/tiles/). For heavy use, configure another provider in `src/map/basemaps.ts` and `src/services/geocode.ts`, and allow its host in the policy in `index.html`.
- Humanitarian style by the [Humanitarian OpenStreetMap Team](https://www.hotosm.org/), hosted by [OpenStreetMap France](https://openstreetmap.fr/).
- Land outline from [Natural Earth](https://www.naturalearthdata.com/), public domain.

## Contributing

Issues and pull requests are welcome. Please describe the problem first for larger changes, add a test for changed behavior, and run the checks above; CI runs the same ones. Never attach real research data to an issue; reduce it to a few invented rows that show the problem.

## License

[MIT](LICENSE). Map data and tiles have their own terms, listed above.
