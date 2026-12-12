// Layout of the "gameplay" block of the presentation page: the title and its
// ship are centred as a pair on a desktop, and on a phone the two icons around
// the text sit on their own row above it. The block's text is the same in both
// languages.

import { expect, test, type Locator, type Page } from '@playwright/test';

const LOCALES = ['fr', 'en'] as const;

async function openPresentation(page: Page, locale: string) {
  // Third-party embeds (YouTube) get an empty answer, as in pages.spec.ts.
  await page.route(
    (url) => url.hostname !== 'localhost',
    (route) => route.fulfill({ status: 200, body: '' })
  );
  await page.goto(`/${locale}/boucaniers/presentation`);
  await page.evaluate(() => document.fonts.ready);
}

// The boxes of the images, once they have their real size (they load lazily).
async function loadedBoxes(images: Locator) {
  const all = await images.all();
  for (const image of all) {
    await image.scrollIntoViewIfNeeded();
    await expect(image).toHaveJSProperty('complete', true);
  }
  return Promise.all(all.map(async (image) => (await image.boundingBox())!));
}

// What the reader sees of an element's text, whatever the width of its box.
function textBox(element: Locator) {
  return element.evaluate((node) => {
    const range = document.createRange();
    range.selectNodeContents(node);
    const { x, y, width, height } = range.getBoundingClientRect();
    return { x, y, width, height };
  });
}

const gameplayTitle = (page: Page) => page.getByRole('heading', { name: 'GAMEPLAY SOPHISTIQUÉ' });
const gameplayText = (page: Page) => page.getByText('Le jeu mêle stratégie de placement');

for (const locale of LOCALES) {
  for (const width of [1280, 1920]) {
    test(`/${locale} centres the gameplay title and its ship at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await openPresentation(page, locale);

      const title = gameplayTitle(page);
      const row = title.locator('..');
      const [ship] = await loadedBoxes(row.locator('img'));
      const text = await textBox(title);
      const container = (await row.boundingBox())!;

      // Side by side, and the pair in the middle of the row.
      expect(text.x + text.width).toBeLessThanOrEqual(ship.x);
      const pairCentre = (text.x + ship.x + ship.width) / 2;
      expect(Math.abs(pairCentre - (container.x + container.width / 2))).toBeLessThanOrEqual(5);
    });
  }

  test(`/${locale} puts both icons on their own row above the text on a phone`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await openPresentation(page, locale);

    const text = gameplayText(page);
    const icons = text.locator('..').locator('img').filter({ visible: true });
    await expect(icons).toHaveCount(2);
    const [left, right] = await loadedBoxes(icons);
    const paragraph = (await text.boundingBox())!;

    expect(left.x + left.width).toBeLessThanOrEqual(right.x);
    expect(Math.abs(left.y + left.height / 2 - (right.y + right.height / 2))).toBeLessThanOrEqual(5);
    expect(Math.max(left.y + left.height, right.y + right.height)).toBeLessThanOrEqual(paragraph.y);
    // The text has the whole width to itself.
    const row = (await text.locator('..').boundingBox())!;
    expect(paragraph.width).toBeGreaterThanOrEqual(row.width - 1);
  });

  test(`/${locale} keeps an icon on each side of the text at desktop width`, async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await openPresentation(page, locale);

    const text = gameplayText(page);
    const icons = text.locator('..').locator('img').filter({ visible: true });
    await expect(icons).toHaveCount(2);
    const [left, right] = await loadedBoxes(icons);
    const paragraph = (await text.boundingBox())!;

    expect(left.x + left.width).toBeLessThanOrEqual(paragraph.x);
    expect(right.x).toBeGreaterThanOrEqual(paragraph.x + paragraph.width);
  });
}
