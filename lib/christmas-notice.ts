// Shown until the last day to order for Christmas delivery, then hidden.
// The site is a static export, so the date is checked in the browser.

/** Last moment to order: 19 December 2026, end of day in Paris (UTC+1 in winter). */
export const CHRISTMAS_ORDER_DEADLINE = new Date('2026-12-19T23:59:59+01:00');

export function isChristmasNoticeVisible(now: Date): boolean {
  return now.getTime() <= CHRISTMAS_ORDER_DEADLINE.getTime();
}
