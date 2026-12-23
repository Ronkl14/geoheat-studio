# GeoHeat Studio upgrade report

23 December 2026. Baseline: commit `ee7c944`. Version 0.1.0 → 0.2.0.

_This describes the first round of work. The interface, the place search and the test coverage changed again afterwards: see [QA_AND_DESIGN_REPORT.md](QA_AND_DESIGN_REPORT.md)._

## 1. Initial audit

The project was small and tidy, and the baseline build, lint, formatting, type check and 8 unit tests all passed. The live site served the same JavaScript bundle as a local build of that commit. The problems below were not covered by those tests. Items marked ✔ were reproduced on the original code; the others were found by reading it.

| Severity | Finding                                                                                                                                                            |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Critical | ✔ The heatmap was almost invisible. `maxZoom: 12` made `leaflet.heat` divide weights by up to 256 at country-level zoom. The project's own preview image shows it. |
| Critical | A search result could be applied to the wrong place: selecting another place while a search was running left the old answers attached to the new selection.        |
| High     | ✔ `1,234` was read as 1.234; `1,234,567` and `n/a` silently became 0.                                                                                              |
| High     | ✔ Excel dates used local time: 1 January 2024 became 2023 in American time zones, and was displayed as a long raw date string.                                     |
| High     | ✔ Single-column CSV files were rejected, and files not in UTF-8 were silently garbled.                                                                             |
| High     | ✔ About 125,000 or more rows could crash the map (`Math.max(...values)`; reproduced with 200,000).                                                                 |
| High     | Changing any column, even an optional one, discarded all places matched by hand.                                                                                   |
| High     | 13 vulnerable packages: 2 critical, 1 high, 10 moderate (Vite, Papa Parse and others).                                                                             |
| Medium   | The export dropped all unmapped columns, included rows without coordinates, and did not neutralize spreadsheet formulas.                                           |
| Medium   | The map jumped on every filter change. Records at identical coordinates hid each other.                                                                            |
| Medium   | Names such as `decimalLatitude` or `Collection_Date` were not recognized.                                                                                          |
| Medium   | ✔ `read-excel-file` 5 rejected whole workbooks that contain an empty inline string.                                                                                |
| Low      | The "dark" base map was the Humanitarian style. No empty state, favicon, CI or license.                                                                            |

## 2. What changed

**Import.** Background worker with cancel; delimiter, encoding and sheet detection with manual override; drop anywhere; specific error messages. Repeated or missing column names are repaired and reported. A failed import keeps the current data.

**Data.** Number format and date order are inferred from whole columns. When nothing settles the question, the app says so; for dates it uses only the year until the user chooses. Degrees-minutes-seconds and hemisphere letters are read. Swapped and projected coordinates are recognized. Missing values stay missing.

**Data quality report.** Accounts for every row, with reasons, a table of the affected rows and an export of them.

**Places.** Candidates are tied to one place and the search is cancelled when it changes. Answers are cached, and requests are spaced at least 1.1 seconds apart. Added: editable search text, manual coordinates, undo.

**Map.** New heat layer with a color scale that adapts to data and zoom; intensity and opacity; unweighted mode; colors by category; optional grouping; all records at a spot in one popup; a bundled land outline as a base map that makes no outside requests.

**Analysis and export.** Multi-category and date-range filters, interactive legend, summary for all rows or the visible area, PNG export.

**Interface.** Redesigned around the map, with one light theme, labeled controls, keyboard support, and a layout for phones.

**Demo.** 341 synthetic records with five deliberate problems, clearly labeled, plus downloadable examples and a help dialog.

## 3. Decisions and trade-offs

- **Own heat layer instead of `leaflet.heat`.** The plugin caused the invisible heatmap, relies on a global variable, and can redraw after removal. The replacement is about 170 lines. The cost is maintaining it.
- **Relative color scale.** Colors are relative to the densest spot at the current zoom, so they cannot be compared across datasets. The app states this.
- **Own clustering instead of `leaflet.markercluster`.** Small, testable, and the image export can draw it. Grouping is off by default because badges cover the heatmap; it turns on by itself above 2,500 markers in view.
- **Five category colors.** Checked for color-blind separation in every pairing. Further categories share a neutral color.
- **Changed on purpose:** duplicate column names no longer block an import; the CSV export contains only mapped rows and has additional columns; the default base map is muted; the development server listens on localhost only.

## 4. Dependencies

| Change                   | Package                                                                                      |
| ------------------------ | -------------------------------------------------------------------------------------------- |
| Removed                  | `leaflet.heat`                                                                               |
| Upgraded                 | `read-excel-file` 5 → 9, `papaparse` → 5.7.2, `vite` → 7.3.8, vulnerable transitive packages |
| Added (development only) | `@playwright/test`                                                                           |
| Moved to development     | `@types/leaflet`                                                                             |

`npm audit` reports 0 vulnerabilities (13 before).

## 5. Tests executed

All run on the final code, in Node 22 and Chromium on Linux.

| Check                                       | Result                                                   |
| ------------------------------------------- | -------------------------------------------------------- |
| `npm run lint`, `format:check`, `typecheck` | Pass                                                     |
| `npm test`                                  | 45 of 45 pass                                            |
| `npm run build`                             | Pass                                                     |
| `npm run test:e2e`                          | 20 of 20 pass (17 desktop, 3 repeated in a phone layout) |
| Development server, from an empty cache     | Loads and imports an Excel file                          |

The browser tests run against the production build and fail on any console warning or error. They cover all ten requested workflows, plus drag and drop, 50,000 rows, HTML in cells, late search answers, keyboard use and image export. They found three defects of this upgrade that were then fixed: the heat layer in the wrong pane, unclear names of form controls, and a page reload in development. A fourth, the map spilling over the page after a base map change, was found by looking at a screenshot and now has a test. An occasional unit test failure under load exposed a fifth: place searches could be sent closer together than intended. The limiter was fixed and has a test.

**Not tested:**

- **Real map tiles and place searches.** OpenStreetMap's servers refused requests from the test environment, so the tests use stubs. Their responses do carry the cross-origin header that image export needs. The Humanitarian tile server was not contacted at all.
- Firefox, Safari and physical phones.
- Screen readers. Labels, roles and keyboard use were checked, but this is not an accessibility audit.
- The CI workflow, which has not run on GitHub yet.

## 6. Before and after

|                         | Before                 | After                                  |
| ----------------------- | ---------------------- | -------------------------------------- |
| Heatmap at country zoom | Nearly invisible       | Readable at every zoom                 |
| Demo                    | 10 rows                | 341 rows with realistic problems       |
| `1,234` / `n/a`         | 1.234 / 0              | 1234 / missing, reported               |
| Rows left out           | A count                | Reason, table and export               |
| Filters                 | One category, one year | Several categories, date range         |
| Exports                 | Normalized CSV         | Mapped CSV, problem CSV, PNG           |
| Unit / browser tests    | 8 / 0                  | 45 / 20                                |
| Known vulnerabilities   | 13                     | 0                                      |
| Main bundle (gzip)      | 141 kB                 | 154 kB, plus a worker loaded on import |

## 7. Remaining limitations

See "Limitations" in the README. In short: points only, one place search at a time, nothing saved between visits. The land outline (about 260 kB compressed) is coarse when zoomed in, and downloads only when chosen.

**License.** The repository had none. MIT was added at the owner's request.

## 8. Recommended next steps

1. Save and reopen a workspace as a local file.
2. Import and export GeoJSON.
3. Accept a single "latitude, longitude" column.
4. Marker size by value.

## 9. Deployment readiness

Still a static site with the same build command and output folder, and no new environment variables or start command. It is ready to deploy once the checks below pass. New in `index.html` is a content security policy: a new tile, search or analytics host must be added there, or the browser will block it.

## 10. Manual checks

1. Run `npm install && npm run build && npm run preview`, then open the printed address.
2. Confirm that real tiles load for Muted, OpenStreetMap standard and Humanitarian (Style tab).
3. Under Places, search for Valletta, confirm a result, and check that it appears on the map.
4. Export a map image with real tiles.
5. Import one of your real files and compare the row counts and totals with the original.
6. Repeat 2 to 4 in Safari or Firefox, and on a phone.
