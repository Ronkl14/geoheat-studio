# Geographic test files

| File                                      | Contents                                                                                                                |
| ----------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| `israel-hebrew.csv`                       | Hebrew headers and names, UTF-8 without a byte order mark, spelling and punctuation variants, invisible direction marks |
| `israel-hebrew-windows-1255.csv`          | The same kind of data in the old Hebrew Windows code page                                                               |
| `israel-english.csv`                      | 72 rows with coordinates, UTF-8 with a byte order mark                                                                  |
| `israel-mixed.xlsx`                       | Right-to-left workbook with two sheets, mixing coordinates and place names                                              |
| `international.csv`, `international.xlsx` | Ten countries: native names, accents, regions, ambiguous names, duplicates, invalid and missing values                  |
| `cases.json`                              | 91 searches with the expected town, a tolerance in km and the expected verdict                                          |
| `nominatim.json`                          | Real answers of the public Nominatim service to those searches, recorded on 2026-12-23 and shortened                    |

All records (values, categories, dates) are invented. Only the towns are real.

`cases.json` expects coordinates that do not come from OpenStreetMap: they are from [GeoNames](https://www.geonames.org/) (CC BY 4.0), except Be'er Ya'akov, which uses the town's published coordinates. `nominatim.json` is © OpenStreetMap contributors, [ODbL](https://www.openstreetmap.org/copyright).

`npm run verify:geocoding` replays the recording through the app's own code and prints a table. Add `-- --live` to query the real service, one request at a time, and renew the recording. That sends about 90 requests, so use it only when the search logic changes.
