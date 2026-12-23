# QA and design report

23 December 2026. Second round of work on the branch `upgrade/geoheat-studio-1.0`, starting from commit `82311a8`.

## Summary

- Real place searches worked for all ten countries. The first run exposed real weaknesses: 76 of 91 searches behaved as expected. After the fixes, **91 of 91 do, on the same recorded real answers**.
- With the final logic, no search presents a wrong place as certain. The first run did so once, for `Modi'in`. Nothing is ever put on the map without the user's confirmation.
- The interface was redesigned around the map, and checked in screenshots at five sizes.
- The browser tests cover Chromium, and in CI also Firefox and WebKit.
- **Recommendation:** ready to merge after the short manual check in section 13. One decision is the owner's: whether to keep relying on the public Nominatim service (section 5).

## 1. Method

| Kind of check              | What it used                                                                                                                                                  |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Accuracy, live             | One run of 91 searches against the real Nominatim, one at a time, 1.6 seconds apart. Answers were recorded                                                    |
| Accuracy, replay           | The same real answers through the app's final code: `npm run verify:geocoding`, and part of the unit tests                                                    |
| Live smoke test            | The built app in Chromium with nothing replaced: three searches and 88 map tiles                                                                              |
| Unit tests                 | Import, encodings, countries, names, dates, mapping, search logic                                                                                             |
| Browser tests              | The production build. **Tiles are stubs, and place searches are recorded or invented answers**, so these prove the app's behavior, not the services' accuracy |
| Visual review              | Screenshots with real tiles at 1920×1080, 1440×900, 1280×800, 768×1024 and 390×844                                                                            |
| Accessibility              | axe-core 4 on 9 states at two sizes, calculated contrast, a keyboard-only pass                                                                                |
| Memory, speed, large files | Scripted runs in Chromium                                                                                                                                     |

Expected coordinates come from GeoNames, not from OpenStreetMap, a separate source. Be'er Ya'akov uses the town's published coordinates. The tolerance is at city level, because sources disagree on where the center of a city is.

## 2. Countries, languages and inputs

- **Countries:** Israel, United States, United Kingdom, France, Germany, Hungary, Japan, India, Brazil, Australia.
- **Writing:** English, Hebrew, French, German, Hungarian, Japanese, Hindi and Portuguese names; accents present and missing; transliterations.
- **Cases:** with and without country, with a state, ambiguous names, invented names, duplicates, missing values, invalid coordinates, and rows with and without coordinates in one file.
- **Files:** CSV in UTF-8 with and without a byte order mark, CSV in windows-1255, and Excel. They are kept in [`tests/fixtures/geo`](tests/fixtures/geo/README.md). All records in them are invented.

## 3. Israeli data

All 24 requested cities were searched in Hebrew and in English, plus spelling variants: 60 searches in total.

- **Hebrew:** every city was found, at most 2.1 km from the reference.
- **English:** every city was found, except `Modi'in` without a country. OpenStreetMap answers that with ten streets called Modi'in. The app reports that no town was found and offers a search for "Modiin", which finds the city.
- **Be'er Ya'akov and Be'er Sheva** are told apart in both languages: 31.944, 34.840 and 31.246, 34.793.
- **Country forms:** `Israel`, `ישראל` and `IL` all limit the search in the same way.
- **Import:** Hebrew headers are recognized. Old Hebrew files are detected by their encoding, and the app says so. Hebrew quotation marks, the maqaf and invisible direction marks no longer split one city into several.
- **Display:** the preview runs right to left, and mixed Hebrew and English lines stay in order. A Hebrew map image was exported with real tiles and looked correct.

No rule in the app is specific to Israel. Recognizing Hebrew encoding works like the existing detection for other files.

## 4. Expected and actual places

"Ambiguous" means the app told the user that several places share the name, which was the intended result in every such case. The first candidate is shown. For all 80 clear matches, the distance to the reference has a median of 0.5 km and a maximum of 6.7 km (Tokyo, a very large area).

<details>
<summary>All 91 searches</summary>

| Input location             | Country context | Expected area                           | Returned location                                                                                           | Actual coordinates | Verification                                                         | Result                             |
| -------------------------- | --------------- | --------------------------------------- | ----------------------------------------------------------------------------------------------------------- | ------------------ | -------------------------------------------------------------------- | ---------------------------------- |
| ירושלים                    | ישראל           | Jerusalem, Israel                       | Jerusalem, Jerusalem Subdistrict, Jerusalem District, Israel (city)                                         | 31.7788, 35.2258   | 1.4 km from GeoNames 281184                                          | Pass                               |
| תל אביב                    | ישראל           | Tel Aviv, Israel                        | Tel-Aviv, Tel Aviv Subdistrict, Tel-Aviv District, Israel (city)                                            | 32.0853, 34.7818   | 0.5 km from GeoNames 293397                                          | Pass                               |
| חיפה                       | ישראל           | Haifa, Israel                           | Haifa, Haifa Subdistrict, Haifa District, Israel (city)                                                     | 32.8191, 34.9984   | 0.9 km from GeoNames 294801                                          | Pass                               |
| באר שבע                    | ישראל           | Be'er Sheva, Israel                     | Be’er-Sheva, Beersheba Subdistrict, South District, Israel (city)                                           | 31.2457, 34.7925   | 0.7 km from GeoNames 295530                                          | Pass                               |
| באר יעקב                   | ישראל           | Be'er Ya'akov, Israel                   | Beer Yaakov, Ramla Subdistrict, Center District, Israel (town)                                              | 31.9444, 34.8399   | 0.1 km from Published town coordinates (not in the GeoNames extract) | Pass                               |
| רחובות                     | ישראל           | Rehovot, Israel                         | Rehovot, Rehovot Subdistrict, Center District, Israel (town)                                                | 31.8953, 34.8106   | 0.2 km from GeoNames 293725                                          | Pass                               |
| ראשון לציון                | ישראל           | Rishon LeZion, Israel                   | Rishon LeZion, Rehovot Subdistrict, Center District, Israel (town)                                          | 31.9636, 34.8101   | 2.1 km from GeoNames 293703                                          | Pass                               |
| פתח תקווה                  | ישראל           | Petah Tikva, Israel                     | Petah Tikva, Petah Tikva Subdistrict, Center District, Israel (town)                                        | 32.0878, 34.8860   | 0.2 km from GeoNames 293918                                          | Pass                               |
| רמת גן                     | ישראל           | Ramat Gan, Israel                       | רמת גן, Tel Aviv Subdistrict, Tel-Aviv District, Israel (town)                                              | 32.0706, 34.8276   | 2.1 km from GeoNames 293788                                          | Pass                               |
| אשדוד                      | ישראל           | Ashdod, Israel                          | Ashdod, Ashkelon Subdistrict, South District, Israel (town)                                                 | 31.7977, 34.6530   | 0.7 km from GeoNames 295629                                          | Pass                               |
| אשקלון                     | ישראל           | Ashkelon, Israel                        | Ashkelon, Ashkelon Subdistrict, South District, Israel (town)                                               | 31.6653, 34.5650   | 0.8 km from GeoNames 295620                                          | Pass                               |
| נתניה                      | ישראל           | Netanya, Israel                         | Netanya, HaSharon Subdistrict, Center District, Israel (town)                                               | 32.3286, 34.8566   | 0.6 km from GeoNames 294071                                          | Pass                               |
| אילת                       | ישראל           | Eilat, Israel                           | Eilat, Beersheba Subdistrict, South District, Israel (city)                                                 | 29.5569, 34.9498   | 0.2 km from GeoNames 295277                                          | Pass                               |
| טבריה                      | ישראל           | Tiberias, Israel                        | Tiberias, Kinneret Subdistrict, North District, Israel (town)                                               | 32.7939, 35.5329   | 0.2 km from GeoNames 293322                                          | Pass                               |
| צפת                        | ישראל           | Safed, Israel                           | Safed, Safed Subdistrict, North District, Israel (town)                                                     | 32.9646, 35.5025   | 0.6 km from GeoNames 293100                                          | Pass                               |
| קריית שמונה                | ישראל           | Kiryat Shmona, Israel                   | Kiryat Shmona, Safed Subdistrict, North District, Israel (town)                                             | 33.2075, 35.5708   | 0.1 km from GeoNames 293825                                          | Pass                               |
| מודיעין                    | ישראל           | Modi'in, Israel                         | Modiin-Maccabim-Reut, Ramla Subdistrict, Center District, Israel (town)                                     | 31.9086, 35.0069   | 1.8 km from GeoNames 282926                                          | Pass                               |
| שדרות                      | ישראל           | Sderot, Israel                          | Sderot, Ashkelon Subdistrict, South District, Israel (town)                                                 | 31.5265, 34.5970   | 0.2 km from GeoNames 293619                                          | Pass                               |
| הרצליה                     | ישראל           | Herzliya, Israel                        | Herzliya, Tel Aviv Subdistrict, Tel-Aviv District, Israel (town)                                            | 32.1656, 34.8469   | 2.0 km from GeoNames 294778                                          | Pass                               |
| נס ציונה                   | ישראל           | Ness Ziona, Israel                      | Nes Ziona, Rehovot Subdistrict, Center District, Israel (town)                                              | 31.9296, 34.7991   | 0.0 km from GeoNames 294074                                          | Pass                               |
| גבעתיים                    | ישראל           | Givatayim, Israel                       | Givatayim, Tel Aviv Subdistrict, Tel-Aviv District, Israel (town)                                           | 32.0730, 34.8113   | 0.1 km from GeoNames 294999                                          | Pass                               |
| מצפה רמון                  | ישראל           | Mitzpe Ramon, Israel                    | Mizpe Ramon, Beersheba Subdistrict, South District, Israel (town)                                           | 30.6120, 34.8012   | 0.3 km from GeoNames 294166                                          | Pass                               |
| כפר סבא                    | ישראל           | Kfar Saba, Israel                       | Kfar Saba, Petah Tikva Subdistrict, Center District, Israel (town)                                          | 32.1773, 34.9075   | 0.3 km from GeoNames 294514                                          | Pass                               |
| רעננה                      | ישראל           | Ra'anana, Israel                        | Raanana, Petah Tikva Subdistrict, Center District, Israel (town)                                            | 32.1860, 34.8678   | 0.6 km from GeoNames 293807                                          | Pass                               |
| Jerusalem                  | None            | Jerusalem, Israel                       | Jerusalem, Jerusalem Subdistrict, Jerusalem District, Israel (city)                                         | 31.7788, 35.2258   | 1.4 km from GeoNames 281184                                          | Pass                               |
| Tel Aviv                   | None            | Tel Aviv, Israel                        | Tel-Aviv, Tel Aviv Subdistrict, Tel-Aviv District, Israel (city)                                            | 32.0853, 34.7818   | 0.5 km from GeoNames 293397                                          | Pass                               |
| Haifa                      | None            | Haifa, Israel                           | Haifa, Haifa Subdistrict, Haifa District, Israel (city)                                                     | 32.8191, 34.9984   | 0.9 km from GeoNames 294801                                          | Pass                               |
| Be'er Sheva                | None            | Be'er Sheva, Israel                     | Be’er-Sheva, Beersheba Subdistrict, South District, Israel (city)                                           | 31.2457, 34.7925   | 0.7 km from GeoNames 295530                                          | Pass                               |
| Be'er Ya'akov              | None            | Be'er Ya'akov, Israel                   | Beer Yaakov, Ramla Subdistrict, Center District, Israel (town)                                              | 31.9444, 34.8399   | 0.1 km from Published town coordinates (not in the GeoNames extract) | Pass                               |
| Rehovot                    | None            | Rehovot, Israel                         | Rehovot, Rehovot Subdistrict, Center District, Israel (town)                                                | 31.8953, 34.8106   | 0.2 km from GeoNames 293725                                          | Pass                               |
| Rishon LeZion              | None            | Rishon LeZion, Israel                   | Rishon LeZion, Rehovot Subdistrict, Center District, Israel (town)                                          | 31.9636, 34.8101   | 2.1 km from GeoNames 293703                                          | Pass                               |
| Petah Tikva                | None            | Petah Tikva, Israel                     | Petah Tikva, Petah Tikva Subdistrict, Center District, Israel (town)                                        | 32.0878, 34.8860   | 0.2 km from GeoNames 293918                                          | Pass                               |
| Ramat Gan                  | None            | Ramat Gan, Israel                       | Ramat Gan, Tel Aviv Subdistrict, Tel-Aviv District, Israel (town)                                           | 32.0687, 34.8247   | 2.0 km from GeoNames 293788                                          | Pass                               |
| Ashdod                     | None            | Ashdod, Israel                          | Ashdod, Ashkelon Subdistrict, South District, Israel (town)                                                 | 31.7977, 34.6530   | 0.7 km from GeoNames 295629                                          | Pass                               |
| Ashkelon                   | None            | Ashkelon, Israel                        | Ashkelon, Ashkelon Subdistrict, South District, Israel (town)                                               | 31.6653, 34.5650   | 0.8 km from GeoNames 295620                                          | Pass                               |
| Netanya                    | None            | Netanya, Israel                         | Netanya, HaSharon Subdistrict, Center District, Israel (town)                                               | 32.3286, 34.8566   | 0.6 km from GeoNames 294071                                          | Pass                               |
| Eilat                      | None            | Eilat, Israel                           | Eilat, Beersheba Subdistrict, South District, Israel (city)                                                 | 29.5569, 34.9498   | 0.2 km from GeoNames 295277                                          | Pass                               |
| Tiberias                   | None            | Tiberias, Israel                        | Tiberias, Kinneret Subdistrict, North District, Israel (town)                                               | 32.7939, 35.5329   | 0.2 km from GeoNames 293322                                          | Pass                               |
| Safed                      | None            | Safed, Israel                           | Safed, Safed Subdistrict, North District, Israel (town)                                                     | 32.9646, 35.5025   | 0.6 km from GeoNames 293100                                          | Pass                               |
| Kiryat Shmona              | None            | Kiryat Shmona, Israel                   | Kiryat Shmona, Safed Subdistrict, North District, Israel (town)                                             | 33.2075, 35.5708   | 0.1 km from GeoNames 293825                                          | Pass                               |
| Modi'in                    | None            | Modi'in, Israel                         | Modiin, Kerem Avraham, מקור ברוך, Jerusalem, Jerusalem Subdistrict, Jerusalem District, Israel (pedestrian) | 31.7892, 35.2133   | 22.1 km from GeoNames 282926                                         | Pass: reported as “no town found”  |
| Sderot                     | None            | Sderot, Israel                          | Sderot, Ashkelon Subdistrict, South District, Israel (town)                                                 | 31.5265, 34.5970   | 0.2 km from GeoNames 293619                                          | Pass                               |
| Herzliya                   | None            | Herzliya, Israel                        | Herzliya, Tel Aviv Subdistrict, Tel-Aviv District, Israel (town)                                            | 32.1656, 34.8469   | 2.0 km from GeoNames 294778                                          | Pass                               |
| Ness Ziona                 | None            | Ness Ziona, Israel                      | Ness Ziona, Rehovot Subdistrict, Center District, Israel (town)                                             | 31.9232, 34.7967   | 0.7 km from GeoNames 294074                                          | Pass                               |
| Givatayim                  | None            | Givatayim, Israel                       | Givatayim, Tel Aviv Subdistrict, Tel-Aviv District, Israel (town)                                           | 32.0701, 34.8099   | 0.3 km from GeoNames 294999                                          | Pass                               |
| Mitzpe Ramon               | None            | Mitzpe Ramon, Israel                    | Mitzpe Ramon, Mizpe Ramon, Beersheba Subdistrict, South District, Israel (town)                             | 30.6124, 34.8019   | 0.3 km from GeoNames 294166                                          | Pass                               |
| Kfar Saba                  | None            | Kfar Saba, Israel                       | Kfar Saba, Petah Tikva Subdistrict, Center District, Israel (town)                                          | 32.1773, 34.9075   | 0.3 km from GeoNames 294514                                          | Pass                               |
| Ra'anana                   | None            | Ra'anana, Israel                        | Raanana, Petah Tikva Subdistrict, Center District, Israel (town)                                            | 32.1860, 34.8678   | 0.6 km from GeoNames 293807                                          | Pass                               |
| Tel Aviv-Yafo              | None            | Tel Aviv, Israel                        | Tel-Aviv, Tel Aviv Subdistrict, Tel-Aviv District, Israel (city)                                            | 32.0853, 34.7818   | 0.5 km from GeoNames 293397                                          | Pass                               |
| תל אביב יפו                | None            | Tel Aviv, Israel                        | Tel-Aviv, Tel Aviv Subdistrict, Tel-Aviv District, Israel (city)                                            | 32.0853, 34.7818   | 0.5 km from GeoNames 293397                                          | Pass                               |
| תל אביב-יפו                | None            | Tel Aviv, Israel                        | Tel-Aviv, Tel Aviv Subdistrict, Tel-Aviv District, Israel (city)                                            | 32.0853, 34.7818   | 0.5 km from GeoNames 293397                                          | Pass                               |
| Beer Sheva                 | None            | Be'er Sheva, Israel                     | Be’er-Sheva, Beersheba Subdistrict, South District, Israel (city)                                           | 31.2457, 34.7925   | 0.7 km from GeoNames 295530                                          | Pass                               |
| Beersheba                  | None            | Be'er Sheva, Israel                     | Be’er-Sheva, Beersheba Subdistrict, South District, Israel (city)                                           | 31.2457, 34.7925   | 0.7 km from GeoNames 295530                                          | Pass                               |
| Petach Tikva               | Israel          | Petah Tikva, Israel                     | Petah Tikva, Petah Tikva Subdistrict, Center District, Israel (town)                                        | 32.0878, 34.8860   | 0.2 km from GeoNames 293918                                          | Pass                               |
| פתח תקוה                   | None            | Petah Tikva, Israel                     | Petah Tikva, Petah Tikva Subdistrict, Center District, Israel (town)                                        | 32.0878, 34.8860   | 0.2 km from GeoNames 293918                                          | Pass                               |
| Tzfat                      | None            | Safed, Israel                           | Safed, Safed Subdistrict, North District, Israel (town)                                                     | 32.9646, 35.5025   | 0.6 km from GeoNames 293100                                          | Pass                               |
| Beer Yaakov                | None            | Be'er Ya'akov, Israel                   | Beer Yaakov, Ramla Subdistrict, Center District, Israel (town)                                              | 31.9444, 34.8399   | 0.1 km from Published town coordinates (not in the GeoNames extract) | Pass                               |
| Modiin                     | None            | Modi'in, Israel                         | Modiin-Maccabim-Reut, Ramla Subdistrict, Center District, Israel (town)                                     | 31.9086, 35.0069   | 1.8 km from GeoNames 282926                                          | Pass                               |
| Haifa                      | IL              | Haifa, Israel                           | Haifa, Haifa Subdistrict, Haifa District, Israel (city)                                                     | 32.8191, 34.9984   | 0.9 km from GeoNames 294801                                          | Pass                               |
| Haifa                      | Israel          | Haifa, Israel                           | Haifa, Haifa Subdistrict, Haifa District, Israel (city)                                                     | 32.8191, 34.9984   | 0.9 km from GeoNames 294801                                          | Pass                               |
| Paris, Texas               | United States   | Paris, Texas, United States             | Paris, Lamar County, Texas, United States (town)                                                            | 33.6618, -95.5555  | 0.1 km from GeoNames 4717560                                         | Pass                               |
| Springfield, Illinois      | United States   | Springfield, Illinois, United States    | Springfield, Sangamon County, Illinois, United States (city)                                                | 39.7990, -89.6440  | 0.3 km from GeoNames 4250542                                         | Pass                               |
| Springfield, MO            | USA             | Springfield, Missouri, United States    | Springfield, Greene County, Missouri, United States (city)                                                  | 37.2082, -93.2923  | 1.0 km from GeoNames 4409896                                         | Pass                               |
| Springfield                | United States   | One of many in the United States        | Springfield, Sangamon County, Illinois, United States (city)                                                | 39.7990, -89.6440  | All candidates compared                                              | Ambiguous, flagged (10 candidates) |
| Portland                   | US              | Portland, Oregon or Portland, Maine     | Portland, Multnomah County, Oregon, United States (city)                                                    | 45.5202, -122.6742 | 0.4 km from GeoNames 5746545                                         | Ambiguous, flagged (10 candidates) |
| Cambridge                  | United Kingdom  | Cambridge, England                      | Cambridge, Cambridgeshire, Cambridgeshire and Peterborough, England, United Kingdom (city)                  | 52.1976, 0.1392    | 1.6 km from GeoNames 2653941                                         | Pass                               |
| Cambridge                  | None            | England or Massachusetts                | Cambridge, Cambridgeshire, Cambridgeshire and Peterborough, England, United Kingdom (city)                  | 52.1976, 0.1392    | 1.6 km from GeoNames 2653941                                         | Ambiguous, flagged (9 candidates)  |
| Newcastle upon Tyne        | UK              | Newcastle upon Tyne, England            | Newcastle upon Tyne, Tyne and Wear, North East, England, United Kingdom (city)                              | 54.9738, -1.6132   | 0.1 km from GeoNames 2641673                                         | Pass                               |
| Caerdydd                   | GB              | Cardiff, Wales                          | Cardiff, Wales, United Kingdom (city)                                                                       | 51.4817, -3.1792   | 0.2 km from GeoNames 2653822                                         | Pass                               |
| Paris                      | France          | Paris, France                           | Paris, Ile-de-France, Metropolitan France, France (city)                                                    | 48.8535, 2.3484    | 0.0 km from GeoNames 2988507                                         | Pass                               |
| Paris                      | None            | Paris, France or Paris, Texas           | Paris, Ile-de-France, Metropolitan France, France (city)                                                    | 48.8535, 2.3484    | 0.0 km from GeoNames 2988507                                         | Ambiguous, flagged (2 candidates)  |
| Saint-Étienne              | France          | Saint-Étienne, France                   | Saint-Étienne, Loire, Auvergne-Rhône-Alpes, Metropolitan France, France (city)                              | 45.4401, 4.3873    | 0.7 km from GeoNames 2980291                                         | Ambiguous, flagged (3 candidates)  |
| Orleans                    | FR              | Orléans, France                         | Orléans, Loiret, Centre-Val de Loire, Metropolitan France, France (city)                                    | 47.9031, 1.9085    | 0.3 km from GeoNames 2989317                                         | Pass                               |
| München                    | Deutschland     | Munich, Germany                         | Munich, Bavaria, Germany (city)                                                                             | 48.1371, 11.5754   | 0.0 km from GeoNames 2867714                                         | Pass                               |
| Muenchen                   | Germany         | Munich, Germany                         | Munich, Bavaria, Germany (city)                                                                             | 48.1371, 11.5754   | 0.0 km from GeoNames 2867714                                         | Pass                               |
| Frankfurt                  | Germany         | Frankfurt am Main or Frankfurt (Oder)   | Frankfurt, Hesse, Germany (city)                                                                            | 50.1106, 8.6821    | 0.6 km from GeoNames 2925533                                         | Ambiguous, flagged (2 candidates)  |
| Győr                       | Magyarország    | Győr, Hungary                           | Gyor, Győri járás, Győr-Moson-Sopron, Transdanubia, Hungary (city)                                          | 47.6835, 17.6343   | 0.1 km from GeoNames 3052009                                         | Pass                               |
| Szekesfehervar             | Hungary         | Székesfehérvár, Hungary                 | Székesfehérvár, Székesfehérvári járás, Fejér, Transdanubia, Hungary (city)                                  | 47.1910, 18.4108   | 0.1 km from GeoNames 3044774                                         | Pass                               |
| 東京                       | 日本            | Tokyo, Japan                            | Tokyo, Japan (province)                                                                                     | 35.6769, 139.7639  | 6.7 km from GeoNames 1850147                                         | Pass                               |
| 大阪市                     | 日本            | Osaka, Japan                            | Osaka, Osaka Prefecture, Japan (city)                                                                       | 34.6938, 135.5015  | 0.1 km from GeoNames 1853909                                         | Pass                               |
| Kyoto                      | Japan           | Kyoto, Japan                            | Kyoto, Kyoto Prefecture, Japan (city)                                                                       | 35.0116, 135.7681  | 1.7 km from GeoNames 1857910                                         | Pass                               |
| मुंबई                      | भारत            | Mumbai, India                           | Mumbai, Mumbai Suburban District, Maharashtra, India (city)                                                 | 19.0550, 72.8692   | 2.4 km from GeoNames 1275339                                         | Pass                               |
| Bombay                     | India           | Mumbai, India                           | Mumbai, Mumbai Suburban District, Maharashtra, India (city)                                                 | 19.0550, 72.8692   | 2.4 km from GeoNames 1275339                                         | Pass                               |
| Hyderabad                  | None            | Hyderabad, India or Hyderabad, Pakistan | Hyderabad, Bahadurpura mandal, Hyderabad, Telangana, India (city)                                           | 17.3606, 78.4741   | 3.2 km from GeoNames 1269843                                         | Ambiguous, flagged (3 candidates)  |
| São Paulo                  | Brasil          | São Paulo, Brazil                       | São Paulo, Southeast Region, Brazil (municipality)                                                          | -23.5507, -46.6334 | 0.4 km from GeoNames 3448439                                         | Pass                               |
| Sao Jose dos Campos        | Brazil          | São José dos Campos, Brazil             | São José dos Campos, São Paulo, Southeast Region, Brazil (city)                                             | -23.1868, -45.8855 | 0.8 km from GeoNames 3448636                                         | Pass                               |
| Sydney                     | Australia       | Sydney, Australia                       | Sydney, New South Wales, Australia (city)                                                                   | -33.8698, 151.2083 | 0.2 km from GeoNames 2147714                                         | Pass                               |
| Newcastle, New South Wales | Australia       | Newcastle, New South Wales, Australia   | Newcastle, Newcastle-Maitland, New South Wales, Australia (city)                                            | -32.9273, 151.7813 | 0.3 km from GeoNames 2155472                                         | Pass                               |
| Perth                      | None            | Perth, Australia or Perth, Scotland     | Perth, Western Australia, Australia (city)                                                                  | -31.9559, 115.8606 | 0.4 km from GeoNames 2063523                                         | Ambiguous, flagged (6 candidates)  |
| Xyzzyville Qwert           | Germany         | None: invented name                     | Nothing                                                                                                     |                    | Invented name                                                        | Pass: nothing found                |
| עיר שלא קיימת בכלל         | ישראל           | None: invented name                     | Nothing                                                                                                     |                    | Invented name                                                        | Pass: nothing found                |

</details>

Recorded on 23 December 2026. Results © OpenStreetMap contributors, ODbL. Reference coordinates: GeoNames, CC BY 4.0.

### Inaccuracies found, and what was done

| Finding in the first live run                                                          | Resolution                                                                                       |
| -------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| `Modi'in` listed streets as if they were the city                                      | The app separates towns from other results, says when no town was found, and suggests a spelling |
| 12 clear searches looked ambiguous, because OpenStreetMap lists one town twice         | Entries for the same town are merged when they are close together and in the same country        |
| `Frankfurt` in Germany did not mention Frankfurt (Oder)                                | Similar names now count when judging ambiguity                                                   |
| `Haifa, IL` was sent as plain text                                                     | Recognized countries limit the search. The user can change the country                           |
| State columns were ignored, so every Springfield in the United States shared one match | A region column is recognized, searched with, and keeps such places apart                        |

Two expectations were changed after seeing the data. `Modi'in` was expected to be found, and is now expected to be reported as not found. `Saint-Étienne` was expected to be clear, but another French village also carries that name, so asking is right.

## 5. External services

| Service                         | Status                                                                                                          |
| ------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| OpenStreetMap tiles             | Work, on screen and in the exported image                                                                       |
| Nominatim (place search)        | Works in English, in Hebrew and for names that do not exist                                                     |
| Humanitarian tiles (OSM France) | Work, on screen and in the exported image                                                                       |
| Failures                        | No connection, a rate limit and a timeout were simulated. The app explains each, and the search can be repeated |

During the accuracy work, one extra request was answered with the unusual status 629. Live requests were stopped at that point, except for the three in the smoke test.

**Policies.** The [Nominatim](https://operations.osmfoundation.org/policies/nominatim/) and [tile](https://operations.osmfoundation.org/policies/tiles/) policies were read in their published source on GitHub. The app follows the technical rules: searches only when the user presses the button (or chose to continue to the next place after each decision), at most one per 1.1 seconds, cached, no auto-complete, and visible attribution.

**Decision for the owner.** Please read the Nominatim policy yourself. It allows public use only where the developer has deliberately decided to rely on it and is responsible for following it. Three points matter here:

- The limit of one request per second applies to **all visitors of the site together**. The app can only enforce it for each visitor.
- An app should be able to switch provider on request without a software update. Here that needs a new build.
- The service is meant for moderate use. If the site becomes popular, use a commercial provider, your own Nominatim, or a small caching proxy.

## 6. What was real and what was replaced

| Area                          | Real service                       | Recorded real answers | Invented answers             |
| ----------------------------- | ---------------------------------- | --------------------- | ---------------------------- |
| Accuracy of the 91 searches   | First run, with the original logic | Final logic           |                              |
| Search and confirm in the app | 3 searches                         | 5 browser tests       | Late, failed and odd answers |
| Tiles                         | Smoke test, screenshots, export    |                       | All browser tests            |

The final logic was not run live again across all 91 searches, to spare the service.

## 7. Bugs found and fixed

Besides the search problems in section 4:

| Bug                                                                                       | Regression test          |
| ----------------------------------------------------------------------------------------- | ------------------------ |
| Choosing a base map scrolled the whole page: 10 pixels on a desktop, 327 on a phone       | Yes                      |
| Opening the table on a phone could raise an error inside Leaflet (a redraw after removal) | Yes                      |
| "Fit to data" cut off places when the data spans the world and the map is small           | Yes                      |
| Changing the category or date column kept an old, invisible filter                        | Yes                      |
| An import without a connection blamed the file                                            | Yes                      |
| Reloading silently discarded matched places. The browser now asks first                   | Yes                      |
| Searching continued to send requests after the service asked for a pause                  | Yes                      |
| Opening a panel left the data partly outside the map                                      | Yes                      |
| Hungarian and Japanese dates were not read                                                | Yes                      |
| The legend covered data in medium windows                                                 | Seen in screenshots only |
| The table's toolbar overlapped itself on tablets                                          | Seen in screenshots only |

## 8. Design

The map now takes the whole window between two docked panels. The left one prepares the data (Data, Columns, Places), the right one explores it (Summary, Filter, Style). Both can be closed. On phones they become sheets under the map, opened from a bottom bar.

- One set of design values for color, type, spacing, corners, shadows, motion and focus, in `src/styles.css`.
- One accent color. Everything else is neutral, so that the data carries the color. The system font is used; nothing from Apple is bundled.
- Settings appear as grouped rows. Details show up when they matter, such as text encoding for CSV files only.
- Search candidates are numbered in the list and on the map.
- The map refits when space changes, unless the user has moved it.

There is no dark mode. It would need its own map style and heatmap colors, and half a dark mode is worse than none.

| Size      | Before                            | After                                |
| --------- | --------------------------------- | ------------------------------------ |
| 1920×1080 | [before](docs/qa/before/1920.png) | [after](docs/qa/after/demo-1920.png) |
| 1440×900  | [before](docs/qa/before/1440.png) | [after](docs/qa/after/demo-1440.png) |
| 1280×800  | [before](docs/qa/before/1280.png) | [after](docs/qa/after/demo-1280.png) |
| 768×1024  | [before](docs/qa/before/768.png)  | [after](docs/qa/after/demo-768.png)  |
| 390×844   | [before](docs/qa/before/390.png)  | [after](docs/qa/after/demo-390.png)  |

Other states, each also as a `-390` phone version: [empty](docs/qa/after/empty-1440.png), [import and preview](docs/qa/after/preview-1440.png), [columns](docs/qa/after/columns-1440.png), [ambiguous place](docs/qa/after/ambiguous-1440.png), [no town found](docs/qa/after/notown-1440.png), [error](docs/qa/after/error-1440.png), [filters](docs/qa/after/filter-1440.png), [style](docs/qa/after/style-1440.png), [table](docs/qa/after/table-1440.png), [help](docs/qa/after/help-1440.png).

## 9. Browsers

The same browser tests, run on GitHub:

| Engine       | Desktop layout | Emulated phone      | Result    |
| ------------ | -------------- | ------------------- | --------- |
| Chromium 153 | 30 tests       | 7 tests (Pixel 7)   | 37 passed |
| Firefox 155  | 30 tests       | Not run             | 30 passed |
| WebKit 26.6  | 30 tests       | 7 tests (iPhone 14) | 37 passed |

The first Firefox run failed three tests on console messages only: Leaflet reads two properties that Firefox deprecates, and Firefox words a failed request differently. The tests now accept exactly those messages. The visual review was done in Chromium only.

WebKit is the engine of Safari, but this is not a test in Safari. The phone layouts are emulated. No physical phone or tablet was used.

## 10. Accessibility

- **Automated check:** the only findings were a skipped heading level and controls partly covered by the open export menu. The heading order is fixed. The second is how menus normally work, and closing the menu uncovers the controls.
- **Contrast:** calculated for text on panels and on translucent surfaces, with the darkest heatmap color behind them. The lightest gray missed the 4.5 to 1 target on two backgrounds, and was darkened.
- **Keyboard:** all controls were reached with Tab and showed a visible focus ring. Tabs follow the arrow, Home and End keys, and dialogs close with Escape.
- **Targets:** text buttons are at least 24 pixels high, and phone controls 40 to 44.
- **Motion:** animations are switched off when the system asks for reduced motion.
- **Not tested:** screen readers. Roles, names and announcements are in place, but nobody has listened to them. The map itself remains mostly visual; the table is the alternative.

## 11. Performance

Measured in Chromium in a virtual machine, so treat these as rough.

| Measurement                                | Result                            |
| ------------------------------------------ | --------------------------------- |
| Import 10,000 / 100,000 rows until shown   | 0.2 s / 1.5 s                     |
| Pan a map of 100,000 rows                  | No task over 50 ms                |
| Zoom a map of 100,000 rows                 | One task of about 250 ms          |
| Filter 100,000 rows                        | 0.3 s                             |
| Memory after 8 more imports of 20,000 rows | 25.3 MB, then 25.5 MB: no leak    |
| Large file followed at once by a small one | The small one is shown, correctly |
| Main script (gzip)                         | 159 kB (154 kB before)            |

## 12. Remaining limitations

- Results depend on OpenStreetMap. Unusual spellings can still find nothing.
- Countries are recognized in 29 languages. Three-letter codes such as ISR are not, and are added to the search text instead.
- One search per place. This suits tens of places, not thousands.
- Matched places are lost when the page closes, unless the rows are exported. The browser asks first.
- The interface itself is in English only.

## 13. Check by hand before merging

1. Open a real file of yours, and compare the row counts.
2. Try the app once in Safari, and on a real phone.
3. Decide about Nominatim (section 5).

## 14. Readiness

| Check                               | Result                                                                        |
| ----------------------------------- | ----------------------------------------------------------------------------- |
| Lint, formatting, type check, build | Pass, locally and in CI                                                       |
| Unit tests                          | 63 of 63, locally and in CI                                                   |
| Browser tests                       | Chromium 37 of 37, locally and in CI. Firefox and WebKit in CI, see section 9 |
| `npm run verify:geocoding`          | 91 of 91, on recorded real answers                                            |

**Recommendation: ready to merge** once the three points above are done. This work was not merged or deployed.
