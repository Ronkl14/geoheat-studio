import { readFile } from 'node:fs/promises';
import { test as base, expect, type Page } from '@playwright/test';

const TILE = `<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256"><rect width="256" height="256" fill="#d7e3ea" stroke="#c3d2da"/></svg>`;

/** How Chromium and WebKit, and Firefox, log a request that failed. */
const FAILED_REQUEST = /^Failed to load resource|Reason: CORS request did not succeed/;
/** Leaflet 1.9 copies every property of a mouse event, including two that Firefox deprecates. */
const LEAFLET_IN_FIREFOX = /MouseEvent\.moz(Pressure|InputSource) is deprecated/;

type Fixtures = { external: string[]; allowFailedRequests: boolean };
/** Replaces the external services, and fails a test on any console problem or unexpected request. */
export const test = base.extend<Fixtures>({
  /** For tests that cause failures on purpose, which the browser itself logs as errors. */
  allowFailedRequests: [false, { option: true }],
  external: [
    async ({ page, allowFailedRequests }, use) => {
      const problems: string[] = [];
      const external: string[] = [];
      page.on('pageerror', (error) => problems.push(error.message));
      page.on('console', (message) => {
        const text = message.text();
        if (allowFailedRequests && FAILED_REQUEST.test(text)) return;
        if (LEAFLET_IN_FIREFOX.test(text)) return;
        if (['error', 'warning'].includes(message.type())) problems.push(text);
      });
      page.on('request', (request) => {
        const url = new URL(request.url());
        if (url.protocol.startsWith('http') && url.hostname !== 'localhost')
          external.push(request.url());
      });
      await page.route(/tile\.openstreetmap\.(org|fr)/, (route) =>
        route.fulfill({
          contentType: 'image/svg+xml',
          headers: { 'access-control-allow-origin': '*' },
          body: TILE,
        }),
      );
      await page.goto('/');
      await use(external);
      expect(problems).toEqual([]);
    },
    { auto: true },
  ],
});
export { expect };

export async function openFile(page: Page, name: string, content: string | Buffer) {
  await page.getByLabel('Data file').setInputFiles({
    name,
    mimeType: 'application/octet-stream',
    buffer: Buffer.from(content),
  });
}

/** Number of rows on the map, as shown in the toolbar. */
export const mappedRows = (page: Page) => page.locator('.document-count b');

/** Opens a tab, and first the panel that holds it when that is closed, as on phones. */
export async function openTab(page: Page, name: string) {
  const isSetup = ['Data', 'Columns', 'Places'].includes(name);
  if (!(await page.locator(isSetup ? '.side.left' : '.side.right').isVisible())) {
    const phone = page.locator('.bottom-bar');
    if (await phone.isVisible())
      await phone.getByRole('button', { name: isSetup ? 'Data' : 'Explore' }).click();
    else await page.getByRole('button', { name: isSetup ? 'Data panel' : 'Explore panel' }).click();
  }
  await page.getByRole('tab', { name }).click();
}

/** Answers place searches with real responses recorded by `npm run verify:geocoding -- --live`. */
export async function replayGeocoder(page: Page, extra: Record<string, unknown[]> = {}) {
  const { answers } = JSON.parse(await readFile('tests/fixtures/geo/nominatim.json', 'utf8')) as {
    answers: Record<string, unknown[]>;
  };
  const requests: URL[] = [];
  await page.route('https://nominatim.openstreetmap.org/**', (route) => {
    const url = route.request().url();
    requests.push(new URL(url));
    const json = extra[new URL(url).searchParams.get('q')!] ?? answers[url];
    if (!json) throw new Error(`No recorded answer for ${url}`);
    return route.fulfill({ json, headers: { 'access-control-allow-origin': '*' } });
  });
  return requests;
}

/** Share of heatmap pixels that are clearly visible. */
export const heatCoverage = (page: Page) =>
  page.evaluate(async () => {
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const canvas = document.querySelector<HTMLCanvasElement>('.leaflet-heat-pane canvas');
    if (!canvas) return 0;
    const { data } = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height);
    let visible = 0;
    for (let i = 3; i < data.length; i += 4) if (data[i] > 100) visible++;
    return visible / (data.length / 4);
  });

export async function download(page: Page, item: string) {
  await page.getByRole('button', { name: 'Export' }).click();
  const [file] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: item }).click(),
  ]);
  const chunks: Buffer[] = [];
  for await (const chunk of await file.createReadStream()) chunks.push(chunk as Buffer);
  return { name: file.suggestedFilename(), content: Buffer.concat(chunks) };
}
