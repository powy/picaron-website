// The YouTube videos load only on click, through YouTube's privacy-enhanced
// player: before the click no request leaves the site for YouTube or Google,
// so no YouTube cookie can be set (CNIL). The cookie page describes this.

import { expect, test } from '@playwright/test';

const VIDEOS = [
  { path: '/boucaniers/presentation', id: 'mgGl2aW1Lug' },
  { path: '/boucaniers/comment-jouer', id: 'K2zVEDCRtc8' },
];

for (const { path, id } of VIDEOS) {
  test(`fr${path} loads its YouTube video only on click, without cookies`, async ({ page }) => {
    const outside: string[] = [];
    // Offline and deterministic: outside requests are recorded, then answered empty.
    await page.route(
      (url) => url.hostname !== 'localhost',
      (route) => {
        outside.push(new URL(route.request().url()).hostname);
        return route.fulfill({ status: 200, body: '' });
      }
    );

    await page.goto(`/fr${path}`);
    await page.waitForLoadState('load');
    expect(outside.filter((host) => /youtube|google|doubleclick|ytimg/.test(host))).toEqual([]);
    await expect(page.locator('iframe')).toHaveCount(0);

    await page.getByRole('button', { name: /Lire la vidéo/ }).first().click();
    await expect(page.locator('iframe')).toHaveAttribute('src', new RegExp(`^https://www\\.youtube-nocookie\\.com/embed/${id}\\?`));
  });
}
