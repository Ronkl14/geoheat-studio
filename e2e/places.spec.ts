import { readFile } from 'node:fs/promises';
import { download, expect, mappedRows, openFile, openTab, replayGeocoder, test } from './fixtures';

const fixture = (name: string) => readFile(`tests/fixtures/geo/${name}`);

/** Leaflet keeps the view in the page only, so positions are read from the exported rows. */
async function exportedRows(page: Parameters<typeof mappedRows>[0]) {
  const { content } = await download(page, 'Mapped rows');
  return content
    .toString()
    .replace(/^\ufeff/, '')
    .trim()
    .split('\r\n')
    .slice(1);
}

test('a Hebrew file is read, previewed right to left and matched @mobile', async ({ page }) => {
  const requests = await replayGeocoder(page);
  await openFile(page, 'ישראל.csv', await fixture('israel-hebrew.csv'));
  await expect(page.getByLabel('Place name', { exact: true })).toHaveValue('עיר');
  await expect(page.getByLabel('Country')).toHaveValue('מדינה');
  await expect(page.getByLabel('Value (weight)')).toHaveValue('כמות');
  await openTab(page, 'Data');
  await expect(page.getByRole('region', { name: 'Dataset preview' }).locator('table')).toHaveCSS(
    'direction',
    'rtl',
  );

  await openTab(page, 'Places');
  // 24 towns, plus Tel Aviv-Yafo written with two kinds of hyphen. The other repeats are merged.
  await expect(page.getByText('25 places left to match.')).toBeVisible();
  await page.getByLabel('Place in your data').selectOption({ label: 'באר יעקב, Israel (2 rows)' });
  await expect(page.getByLabel('Country to search in')).toHaveValue('il');
  await page.getByRole('button', { name: 'Search', exact: true }).click();
  await expect(page.getByText('1 location found.')).toBeVisible();
  await expect(page.locator('.pin')).toHaveCount(1);
  await page.locator('.candidates button').click();
  await expect(mappedRows(page)).toHaveText('2');
  await expect(page.locator('.pin')).toHaveCount(0);

  await page.getByLabel('Place in your data').selectOption({ label: 'באר שבע, ישראל (1 row)' });
  await page.getByRole('button', { name: 'Search', exact: true }).click();
  await page.locator('.candidates button').click();
  await expect(mappedRows(page)).toHaveText('3');

  expect(requests.map((url) => url.searchParams.get('countrycodes'))).toEqual(['il', 'il']);
  const rows = await exportedRows(page);
  const position = (name: string) => {
    const line = rows.find((row) => row.startsWith(`"${name}"`))!;
    return line.split('","').slice(3, 5).map(Number);
  };
  expect(position('באר יעקב')[0]).toBeCloseTo(31.94, 1);
  expect(position('באר שבע')[0]).toBeCloseTo(31.25, 1);
});

test('towns of one name in different regions are matched separately', async ({ page }) => {
  await replayGeocoder(page);
  await openFile(
    page,
    'springfield.csv',
    'city,state,country\nSpringfield,Illinois,United States\nSpringfield,MO,USA\nSpringfield,,US',
  );
  await openTab(page, 'Places');
  await expect(page.getByText('3 places left to match.')).toBeVisible();
  await page.getByLabel('After each choice, search the next place').check();
  await page.getByRole('button', { name: 'Search', exact: true }).click();
  await page.getByRole('button', { name: /Illinois/ }).click();
  await expect(mappedRows(page)).toHaveText('1');
  await page.getByRole('button', { name: /Missouri/ }).click();
  await expect(mappedRows(page)).toHaveText('2');
  // Without a state, the app must say that the name alone does not decide.
  await expect(page.getByText('Several places have this name')).toBeVisible();
  expect(await page.locator('.candidates button').count()).toBeGreaterThan(5);
  await expect(mappedRows(page)).toHaveText('2');
});

test('streets with the name of a town are not presented as the town', async ({ page }) => {
  const requests = await replayGeocoder(page);
  await openFile(page, 'modiin.csv', "city,visitors\nModi'in,5");
  await openTab(page, 'Places');
  await page.getByRole('button', { name: 'Search', exact: true }).click();
  await expect(page.getByText('No town called')).toBeVisible();
  await page.getByRole('button', { name: /Search.*Modiin/ }).click();
  await expect(page.getByText('1 location found.')).toBeVisible();
  await page.getByRole('button', { name: /Modiin-Maccabim-Reut/ }).click();
  await expect(mappedRows(page)).toHaveText('1');
  expect(requests).toHaveLength(2);
});

test('a chosen country carries over to places without one, visibly', async ({ page }) => {
  await openFile(page, 'cities.csv', 'city\nHaifa\nSafed');
  await openTab(page, 'Places');
  await page.getByLabel('Country to search in').selectOption('il');
  await expect(page.getByText('Your rows name no country. Israel is used')).toBeVisible();
  await page.getByLabel('Place in your data').selectOption({ label: 'Safed (1 row)' });
  await expect(page.getByLabel('Country to search in')).toHaveValue('il');
});

test.describe('failures', () => {
  test.use({ allowFailedRequests: true });

  test('an import without a connection does not blame the file', async ({ page, context }) => {
    await context.setOffline(true);
    await openFile(page, 'a.csv', 'lat,lon\n1,1');
    await expect(page.getByRole('alert')).toContainText('Check your connection');
    await context.setOffline(false);
    await openFile(page, 'a.csv', 'lat,lon\n1,1');
    await expect(mappedRows(page)).toHaveText('1');
    await expect(page.getByRole('alert')).toHaveCount(0);
  });

  test('recovers after a network failure and a rate limit', async ({ page }) => {
    let mode: 'offline' | 'limited' | 'ok' = 'offline';
    let sent = 0;
    await page.route('https://nominatim.openstreetmap.org/**', (route) => {
      sent++;
      const headers = { 'access-control-allow-origin': '*' };
      if (mode === 'offline') return route.abort('internetdisconnected');
      if (mode === 'limited') return route.fulfill({ status: 429, headers, body: 'slow down' });
      return route.fulfill({
        headers,
        json: [{ display_name: 'Haifa, Israel', lat: '32.8', lon: '35', addresstype: 'city' }],
      });
    });
    await openFile(page, 'x.csv', 'city\nHaifa\nAcre');
    await openTab(page, 'Places');
    const search = page.getByRole('button', { name: 'Search', exact: true });
    await search.click();
    await expect(page.getByRole('alert')).toContainText('could not be reached');
    mode = 'ok';
    await search.click();
    await page.getByRole('button', { name: /Haifa/ }).click();
    await expect(mappedRows(page)).toHaveText('1');
    mode = 'limited';
    await search.click();
    await expect(page.getByRole('alert')).toContainText('limiting requests');
    const before = sent;
    await search.click();
    await expect(page.getByRole('alert')).toContainText('Try again in');
    expect(sent, 'nothing is sent while the service asks for a pause').toBe(before);
  });
});

test('replacing a dataset leaves nothing of the previous one behind', async ({ page }) => {
  await replayGeocoder(page);
  await openFile(page, 'names.csv', 'city,country,kind\nHaifa,Israel,a\nParis,France,b');
  await openTab(page, 'Places');
  await page.getByLabel('Place in your data').selectOption({ label: 'Haifa, Israel (1 row)' });
  await page.getByRole('button', { name: 'Search', exact: true }).click();
  await expect(page.locator('.pin').first()).toBeVisible();

  // Replaced while search results are on the map.
  await openFile(page, 'israel-english.csv', await fixture('israel-english.csv'));
  await expect(mappedRows(page)).toHaveText('72');
  await expect(page.locator('.pin')).toHaveCount(0);
  await openTab(page, 'Filter');
  await page.locator('.checks').getByLabel('Health').uncheck();
  await expect(mappedRows(page)).not.toHaveText('72');
  await openTab(page, 'Summary');
  await expect(page.locator('.insights')).toContainText('Transport');

  await openFile(page, 'other.csv', 'site,lat,lon,sort\nA,10,20,x\nB,11,21,y\nB,11,21,y');
  await expect(mappedRows(page)).toHaveText('3');
  await expect(page.locator('.document-count')).not.toContainText('of');
  await expect(page.locator('.insights')).not.toContainText('Transport');
  await expect(page.getByRole('region', { name: 'Legend' })).not.toContainText('Transport');
  await expect(page.locator('.leaflet-heat-pane canvas')).toHaveCount(1);
  await expect(page.getByRole('tab', { name: 'Places' })).toHaveCount(0);
});

test('choosing another category column clears the filter on the old one', async ({ page }) => {
  await openFile(page, 'two.csv', 'lat,lon,group,team\n1,1,a,x\n2,2,b,y\n3,3,b,x');
  await expect(mappedRows(page)).toHaveText('3');
  await openTab(page, 'Filter');
  await page.locator('.checks').getByLabel(/^a/).uncheck();
  await expect(mappedRows(page)).toHaveText('2');
  await openTab(page, 'Columns');
  await page.getByLabel('Category').selectOption('team');
  await expect(mappedRows(page)).toHaveText('3');
});

test('the page asks before a reload discards matched places', async ({ page }) => {
  await replayGeocoder(page);
  await openFile(page, 'x.csv', 'city,country\nHaifa,Israel');
  await openTab(page, 'Places');
  await page.getByRole('button', { name: 'Search', exact: true }).click();
  await page.locator('.candidates button').first().click();
  await expect(mappedRows(page)).toHaveText('1');
  const dialog = page.waitForEvent('dialog');
  void page.reload().catch(() => {});
  const question = await dialog;
  expect(question.type()).toBe('beforeunload');
  await question.dismiss();
  await expect(mappedRows(page)).toHaveText('1');
});
