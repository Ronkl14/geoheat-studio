import { test as base, expect, type Page } from '@playwright/test';

const TILE = `<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256"><rect width="256" height="256" fill="#d7e3ea" stroke="#c3d2da"/></svg>`;

/** Replaces the external services, and fails a test on any console problem or unexpected request. */
export const test = base.extend<{ external: string[] }>({
  external: [
    async ({ page }, use) => {
      const problems: string[] = [];
      const external: string[] = [];
      page.on('pageerror', (error) => problems.push(error.message));
      page.on('console', (message) => {
        if (['error', 'warning'].includes(message.type())) problems.push(message.text());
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
  await page.getByRole('tab', { name: 'Data' }).click();
  await page.getByLabel('Data file').setInputFiles({
    name,
    mimeType: 'application/octet-stream',
    buffer: Buffer.from(content),
  });
}

/** Number shown for "Mapped rows" in the summary. */
export const mappedRows = (page: Page) =>
  page.locator('.figures div', { hasText: 'Mapped rows' }).locator('dd');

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
