import { readFile } from 'node:fs/promises';
import { download, expect, heatCoverage, mappedRows, openFile, openTab, test } from './fixtures';

const VALID = `city,lat,lon,cases,species,date
Lisbon,38.72,-9.14,12,Fox,2023-04-01
Paris,48.86,2.35,30,Dog,2024-05-02
Paris,48.86,2.35,3,Fox,2024-05-09
Haifa,32.79,34.99,7,Dog,2024-06-03`;

test('the demo dataset is shown on the first visit @mobile', async ({ page }) => {
  await expect(page.getByText('You are viewing synthetic demo data.')).toBeVisible();
  await expect(mappedRows(page)).toHaveText('337');
  await expect.poll(() => heatCoverage(page)).toBeGreaterThan(0.01);
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
});

test('imports a CSV file and suggests the columns @mobile', async ({ page, external }) => {
  await openFile(page, 'cases.csv', VALID);
  await expect(page.getByRole('tab', { name: 'Columns' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByLabel('Latitude')).toHaveValue('lat');
  await expect(page.getByLabel('Value (weight)')).toHaveValue('cases');
  await expect(page.getByLabel('Category')).toHaveValue('species');
  await expect(page.getByText('What happened to your 4 rows')).toBeVisible();
  await expect(mappedRows(page)).toHaveText('4');
  await openTab(page, 'Summary');
  await expect(page.locator('.stats')).toContainText('52');
  expect(
    external.filter((url) => !/tile\.openstreetmap\.org\/\d+\/\d+\/\d+\.png$/.test(url)),
  ).toEqual([]);
});

test('accepts a dropped file', async ({ page }) => {
  const transfer = await page.evaluateHandle((content) => {
    const data = new DataTransfer();
    data.items.add(new File([content], 'dropped.csv'));
    return data;
  }, VALID);
  await page.dispatchEvent('.map', 'dragover', { dataTransfer: transfer });
  await expect(page.getByText('Drop the file to open it')).toBeVisible();
  await page.dispatchEvent('.map', 'drop', { dataTransfer: transfer });
  await expect(mappedRows(page)).toHaveText('4');
  await expect(page.getByText('Drop the file to open it')).toBeHidden();
});

test('imports an Excel file and switches sheets', async ({ page }) => {
  await openFile(page, 'survey.xlsx', await readFile('public/examples/geoheat-example.xlsx'));
  // The demo has the same number of rows, so wait for the import itself.
  await expect(page.getByRole('tab', { name: 'Columns' })).toHaveAttribute('aria-selected', 'true');
  await expect(mappedRows(page)).toHaveText('337');
  await openTab(page, 'Data');
  await expect(page.getByText('The workbook has 2 sheets.')).toBeVisible();
  await expect(page.getByLabel('Sheet')).toHaveValue('Survey');
  await page.getByLabel('Sheet').selectOption('About');
  await expect(page.getByRole('alert')).toContainText('Only one row was found');
  await expect(mappedRows(page), 'a failed import keeps the current data').toHaveText('337');
});

test('explains problems in a partly invalid file', async ({ page }) => {
  await openFile(
    page,
    'messy.csv',
    'site,lat,lon,count,count\nA,10,20,5,1\nB,95,20,5,1\nC,abc,20,5,1\n\nD,11,,5,1\nE,12,21,many,1\nA,10,20,5,1\n,,,1,1',
  );
  await expect(mappedRows(page)).toHaveText('3');
  const quality = page.locator('.quality');
  await expect(quality).toContainText('Latitude is beyond ±90');
  await expect(quality).toContainText('is not a readable coordinate');
  await expect(quality).toContainText('Latitude or longitude is empty');
  await expect(quality).toContainText('Value is not a number');
  await quality.getByRole('button', { name: 'Show these rows' }).first().click();
  await expect(page.locator('.records tbody tr')).toHaveCount(4);
  await expect(page.locator('.records tbody tr').nth(2)).toContainText('6', { useInnerText: true });
  await page.getByLabel('Leave out exact duplicate rows').check();
  await expect(mappedRows(page)).toHaveText('2');
  await openTab(page, 'Data');
  await expect(page.getByText('The column name "count" is repeated.')).toBeVisible();

  const problems = await download(page, 'Rows not on the map');
  expect(problems.name).toBe('messy-problems.csv');
  expect(problems.content.toString()).toContain('Latitude is beyond ±90');
});

test('rejects unusable files and keeps the current data', async ({ page }) => {
  for (const [name, content, message] of [
    ['photo.png', 'x', 'not supported'],
    ['old.xls', 'x', 'Save As'],
    ['empty.csv', '', 'empty'],
    ['broken.xlsx', 'PK\u0003\u0004nope', 'could not be read'],
  ] as const) {
    await openFile(page, name, content);
    await expect(page.getByRole('alert')).toContainText(message);
  }
  await expect(mappedRows(page)).toHaveText('337');
});

test('maps columns by hand', async ({ page }) => {
  await openFile(
    page,
    'codes.csv',
    'a;b;c;d\n151,2;-33,9;1.234;03/04/2024\n153,0;-27,5;2,5;05/06/2024',
  );
  await expect(page.getByRole('heading', { name: 'No rows on the map yet' })).toBeVisible();
  await page.getByText('Coordinates', { exact: true }).click();
  await page.getByLabel('Latitude').selectOption('a');
  await page.getByLabel('Longitude').selectOption('b');
  await page.getByRole('button', { name: 'Swap latitude and longitude' }).click();
  await expect(mappedRows(page)).toHaveText('2');
  await page.getByLabel('Value (weight)').selectOption('c');
  await expect(page.locator('.stats')).toContainText('1,236.5');
  await page.getByLabel('Date or year').selectOption('d');
  await expect(page.getByText('Only the year is used')).toBeVisible();
  await page.getByLabel('Date order').selectOption('dmy');
  await expect(page.getByText('Only the year is used')).toBeHidden();
});

test('filters by category and date @mobile', async ({ page }) => {
  await openFile(page, 'cases.csv', VALID);
  await expect(mappedRows(page)).toHaveText('4');
  await openTab(page, 'Filter');
  await page.locator('.checks').getByLabel('Dog').uncheck();
  await expect(mappedRows(page)).toHaveText('2');
  await page.getByLabel('Year', { exact: true }).selectOption('2024');
  await expect(mappedRows(page)).toHaveText('1');
  const { content } = await download(page, 'Mapped rows');
  expect(content.toString().trim().split('\r\n')).toHaveLength(2);
  await page.locator('.checks').getByLabel('Fox').uncheck();
  await expect(page.getByText('No rows match the filters')).toBeVisible();
  await page.locator('.map-message').getByRole('button', { name: 'Clear filters' }).click();
  await expect(mappedRows(page)).toHaveText('4');
  await page.getByLabel('From').fill('2024-06-01');
  await expect(mappedRows(page)).toHaveText('1');
});

test('the legend toggles categories and the summary follows the visible area', async ({ page }) => {
  const legend = page.getByRole('region', { name: 'Legend' });
  await legend.getByRole('button', { name: 'Waterbirds' }).click();
  await expect(legend.getByRole('button', { name: 'Waterbirds' })).toHaveAttribute(
    'aria-pressed',
    'false',
  );
  await expect(mappedRows(page)).not.toHaveText('337');
  await legend.getByRole('button', { name: 'Waterbirds' }).click();
  await expect(mappedRows(page)).toHaveText('337');
  await page.getByLabel('Visible area only').check();
  const summary = page.locator('.figures dd').first();
  await expect(summary).toHaveText('337');
  await openTab(page, 'Style');
  await page.getByLabel('Group nearby markers').check();
  await page.locator('.cluster').first().click();
  await openTab(page, 'Summary');
  await page.getByLabel('Visible area only').check();
  await expect(summary).not.toHaveText('337');
  await expect(mappedRows(page)).toHaveText('337');
});

test('changes the appearance and resets it', async ({ page }) => {
  await openTab(page, 'Style');
  await expect.poll(() => heatCoverage(page)).toBeGreaterThan(0);
  const before = await heatCoverage(page);
  await page.getByRole('slider', { name: 'Radius' }).fill('50');
  await expect.poll(() => heatCoverage(page)).toBeGreaterThan(before * 1.5);
  await page.getByLabel('Show heatmap').uncheck();
  await expect(page.locator('.leaflet-heat-pane canvas')).toHaveCount(0);
  await expect(page.locator('.cluster')).toHaveCount(0);
  await page.getByLabel('Group nearby markers').check();
  await expect(page.locator('.cluster').first()).toBeVisible();
  for (const basemap of ['Standard', 'Humanitarian', 'Land outline']) {
    await page.locator('.choices label', { hasText: basemap }).click();
    await expect(page.locator('.map')).toHaveClass(/leaflet-container/);
  }
  await expect(page.locator('.leaflet-tile-pane canvas')).toBeVisible();
  const outline = await download(page, 'Map image');
  expect(outline.content.length).toBeGreaterThan(50_000);
  await expect(page.locator('.leaflet-tile')).toHaveCount(0);
  await page.getByRole('button', { name: 'Reset appearance' }).click();
  await expect(page.getByRole('slider', { name: 'Radius' })).toHaveValue('18');
  await expect(page.locator('.cluster')).toHaveCount(0);
});

test('shows a record on the map, with file content as plain text', async ({ page }) => {
  await openFile(
    page,
    'x.csv',
    'place,lat,lon,note\n<img src=x onerror=alert(1)>,10,20,<b>bold</b>\nB,11,21,ok',
  );
  await page.getByRole('button', { name: 'Table' }).click();
  await page.getByRole('button', { name: 'Show row 2' }).click();
  const popup = page.locator('.leaflet-popup');
  await expect(popup).toContainText('<img src=x onerror=alert(1)>');
  await expect(popup).toContainText('<b>bold</b>');
  await expect(popup.locator('img, dd b')).toHaveCount(0);
});

test('clicking a marker lists every record at that spot', async ({ page }) => {
  await openFile(page, 'same.csv', 'place,lat,lon,count\nA,10,20,1\nB,10,20,2');
  await expect(mappedRows(page)).toHaveText('2');
  const box = (await page.locator('.map').boundingBox())!;
  // A single location is centered in the area between the legend and the map controls.
  await page.mouse.click(box.x + box.width / 2 + (220 - 64) / 2, box.y + box.height / 2 - 6);
  await expect(page.locator('.popup-count')).toHaveText('2 records');
});

test('matches place names only after confirmation', async ({ page }) => {
  const queries: string[] = [];
  await page.route('https://nominatim.openstreetmap.org/**', async (route) => {
    const query = new URL(route.request().url()).searchParams.get('q')!;
    queries.push(query);
    // The country is recognized, so it limits the search instead of joining the text.
    if (query.startsWith('Slow')) await new Promise((resolve) => setTimeout(resolve, 1500));
    const results = {
      Cambridge: [
        { display_name: 'Cambridge, England', lat: '52.2', lon: '0.12', addresstype: 'city' },
        {
          display_name: 'Cambridge, Massachusetts',
          lat: '42.37',
          lon: '-71.1',
          addresstype: 'city',
        },
      ],
      'Slow, X': [{ display_name: 'Wrong answer', lat: '1', lon: '1' }],
    }[query];
    await route
      .fulfill({ json: results ?? [], headers: { 'access-control-allow-origin': '*' } })
      .catch(() => {}); // The page cancelled the request.
  });
  await openFile(page, 'names.csv', 'city,country\nCambridge,\nCambridge,\nSlow,X\nAtlantis,');
  await expect(page.getByRole('heading', { name: '3 places to match' })).toBeVisible();
  await page.getByRole('button', { name: 'Match places', exact: true }).last().click();
  expect(queries, 'nothing is searched without a click').toEqual([]);

  await page.getByRole('button', { name: 'Search', exact: true }).click();
  await expect(page.getByText('Several places have this name')).toBeVisible();
  await expect(mappedRows(page)).toHaveText('0');
  await page.getByRole('button', { name: /Massachusetts/ }).click();
  await expect(mappedRows(page)).toHaveText('2');
  await expect(page.getByText('2 places left to match.')).toBeVisible();

  // An answer for a previous place must never be offered for the next one.
  await page.getByLabel('Place in your data').selectOption({ label: 'Slow, X (1 row)' });
  await page.getByRole('button', { name: 'Search', exact: true }).click();
  await expect.poll(() => queries).toContain('Slow, X');
  await page.getByLabel('Place in your data').selectOption({ label: 'Atlantis (1 row)' });
  await page.waitForTimeout(1700);
  await expect(page.getByText('Wrong answer')).toHaveCount(0);

  await page.getByRole('button', { name: 'Search', exact: true }).click();
  await expect(page.getByText('Nothing found for “Atlantis”')).toBeVisible();
  await page.getByText('Enter coordinates instead').click();
  await page.getByLabel('Latitude').fill('95');
  await page.getByLabel('Longitude').fill('5 W');
  await expect(page.getByText('Latitude must be within')).toBeVisible();
  await page.getByLabel('Latitude').fill('36.5');
  await page.getByRole('button', { name: 'Use for this row' }).click();
  await expect(mappedRows(page)).toHaveText('3');

  const { content } = await download(page, 'Mapped rows');
  expect(content.toString()).toContain('Cambridge, Massachusetts');
  await page.getByRole('button', { name: 'Undo match' }).first().click();
  await expect(mappedRows(page)).toHaveText('1');
});

test('exports the map as an image', async ({ page }) => {
  await expect(page.locator('.leaflet-tile-loaded').first()).toBeVisible();
  const { name, content } = await download(page, 'Map image');
  expect(name).toBe('Synthetic-bird-survey-map.png');
  expect(content.subarray(1, 4).toString()).toBe('PNG');
  expect(content.length).toBeGreaterThan(50_000);
});

test('removes a dataset and loads the demo again', async ({ page }) => {
  await openFile(page, 'cases.csv', VALID);
  await expect(mappedRows(page)).toHaveText('4');
  await openTab(page, 'Data');
  await page.getByRole('button', { name: 'Remove dataset' }).click();
  await expect(page.getByText('No data yet')).toBeVisible();
  await expect(page.getByRole('tab')).toHaveCount(0);
  await page.locator('.map-message').getByRole('button', { name: 'Load the demo dataset' }).click();
  await expect(mappedRows(page)).toHaveText('337');
});

test('a large file stays responsive', async ({ page }) => {
  const rows = Array.from(
    { length: 50_000 },
    (_, i) =>
      `${((i * 7919) % 120000) / 1000 - 60},${((i * 104729) % 340000) / 1000 - 170},${i % 50}`,
  );
  await openFile(page, 'large.csv', ['lat,lon,value', ...rows].join('\n'));
  await expect(mappedRows(page)).toHaveText('50,000');
  await openTab(page, 'Style');
  // Thousands of markers are grouped even though grouping is off by default.
  await expect(page.locator('.cluster').first()).toBeVisible();
  await page.getByRole('slider', { name: 'Radius' }).fill('30');
  await expect.poll(() => heatCoverage(page)).toBeGreaterThan(0.05);
});

test('keyboard: tabs, export menu and help dialog', async ({ page }) => {
  await page.getByRole('tab', { name: 'Data' }).focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('tab', { name: 'Columns' })).toBeFocused();
  await expect(page.getByLabel('Latitude', { exact: true })).toBeVisible();
  await page.keyboard.press('End');
  await expect(page.getByRole('tab', { name: 'Places' })).toBeFocused();
  await page.getByRole('button', { name: 'Export' }).press('Enter');
  await expect(page.getByRole('button', { name: 'Map image' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'Map image' })).toBeHidden();
  await page.getByRole('button', { name: 'Help' }).click();
  await expect(page.getByRole('dialog', { name: 'Mapping your own data' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('panels and the table take turns, and keep the data in view @mobile', async ({ page }) => {
  await openFile(page, 'cases.csv', VALID);
  await expect(mappedRows(page)).toHaveText('4');
  await openTab(page, 'Columns');
  await page.getByRole('button', { name: 'Table', exact: true }).click();
  await expect(page.locator('.records tbody tr')).toHaveCount(4);
  await expect(page.locator('.records')).toBeInViewport({ ratio: 0.9 });
  await page.waitForTimeout(300); // A late redraw of removed markers would throw here.
  if (await page.locator('.bottom-bar').isVisible()) {
    await expect(page.locator('.side.left')).toBeHidden();
    await openTab(page, 'Filter');
    await expect(page.locator('.records')).toBeHidden();
  }
  // The view was not moved by hand, so the data is fitted again to the space that is left.
  const heat = () =>
    page.locator('.leaflet-heat-pane canvas').evaluate((c) => (c as HTMLCanvasElement).toDataURL());
  await page.waitForTimeout(300);
  const refitted = await heat();
  await page.getByRole('button', { name: 'Fit to data' }).click();
  await page.waitForTimeout(500);
  expect(await heat(), 'the data was already fitted').toBe(refitted);
});

test('resizing keeps a view that was moved by hand', async ({ page }) => {
  await openFile(page, 'cases.csv', VALID);
  await expect(mappedRows(page)).toHaveText('4');
  const scale = page.locator('.leaflet-control-scale-line');
  const fitted = await scale.textContent();
  await page.getByRole('button', { name: 'Zoom in' }).click();
  await expect(scale).not.toHaveText(fitted!);
  const zoomed = await scale.textContent();
  await page.getByRole('button', { name: 'Explore panel' }).click();
  await page.waitForTimeout(300);
  await expect(scale).toHaveText(zoomed!);
});

test('data around the world fits on a small map @mobile', async ({ page }) => {
  await openFile(page, 'world.csv', 'lat,lon\n61.2,-149.9\n-33.9,151.2');
  await expect(mappedRows(page)).toHaveText('2');
  await openTab(page, 'Summary');
  await page.getByRole('button', { name: 'Fit to data' }).click();
  await page.getByLabel('Visible area only').check();
  await expect(page.locator('.figures dd').first()).toHaveText('2');
});

test('no control makes the page itself scroll @mobile', async ({ page }) => {
  const header = page.locator('header').first();
  for (const tab of ['Style', 'Filter', 'Columns', 'Data']) {
    await openTab(page, tab);
    const inputs = page.locator('.panel:visible').locator('input, select, button');
    for (let i = 0; i < (await inputs.count()); i++) await inputs.nth(i).focus();
    expect((await header.boundingBox())!.y, tab).toBe(0);
  }
  const size = page.viewportSize()!;
  const scrollable = await page.evaluate(() => document.documentElement.scrollHeight);
  expect(scrollable).toBeLessThanOrEqual(size.height);
});
