import './setup';
import { test } from '@e2e-dev/web';
import { expect } from 'e2e';

test.describe('mobile settings access', () => {
  test('opens settings from the agents drawer account menu', async ({ app, browser, screen }) => {
    await browser.setViewport({ width: 320, height: 800 });
    await app.open('/');
    await screen.getByLabel('Message Pi').waitFor();

    await screen.getByRole('button', 'Agents').click();
    await screen.getByRole('button', 'Account menu').click();
    await screen.getByRole('menuitem', 'Settings').click();
    await screen.getByRole('heading', { name: 'Models', level: 1 }).waitFor();

    expect(await browser.evaluate(() => window.location.pathname)).toBe('/settings');
    const width = await browser.evaluate(() => ({
      viewport: window.innerWidth,
      content: document.documentElement.scrollWidth,
    }));
    expect(width.content).toBeLessThanOrEqual(width.viewport);
  });

  test('aligns bot settings flush-right on mobile without redundant header settings button', async ({ app, browser, screen }) => {
    await browser.setViewport({ width: 320, height: 800 });
    await app.open('/');
    await screen.getByLabel('Message Pi').waitFor();

    await expect(screen.getByRole('button', 'PiKo settings')).toHaveCount(0);
    const headerAlignment = await browser.evaluate(() => {
      const botBtn = document.querySelector('[aria-label="Bot settings"]')?.getBoundingClientRect();
      return {
        botRight: botBtn?.right ?? 0,
        viewport: window.innerWidth,
      };
    });
    expect(headerAlignment.viewport - headerAlignment.botRight).toBeLessThanOrEqual(24);

    await app.open('/settings/general');
    await screen.getByRole('heading', { name: 'Updates', level: 2 }).waitFor();
    await expect(screen.getByRole('button', 'Check updates')).toBeVisible();
  });
});
