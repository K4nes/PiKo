import './setup';
import { test } from '@e2e-dev/web';
import { expect } from 'e2e';

test.describe('mobile settings access', () => {
  test('opens settings from the agents drawer', async ({ app, browser, screen }) => {
    await browser.setViewport({ width: 320, height: 800 });
    await app.open('/');
    await screen.getByLabel('Message Pi').waitFor();

    await screen.getByRole('button', 'Agents').click();
    await screen.getByRole('button', 'Settings').click();
    await screen.getByRole('heading', { name: 'Models', level: 1 }).waitFor();

    expect(await browser.evaluate(() => window.location.pathname)).toBe('/settings');
    const width = await browser.evaluate(() => ({
      viewport: window.innerWidth,
      content: document.documentElement.scrollWidth,
    }));
    expect(width.content).toBeLessThanOrEqual(width.viewport);
  });

  test('opens settings from the mobile header', async ({ app, browser, screen }) => {
    await browser.setViewport({ width: 320, height: 800 });
    await app.open('/');
    await screen.getByLabel('Message Pi').waitFor();

    await screen.getByRole('button', 'PiKo settings').click();
    await screen.getByRole('heading', { name: 'Models', level: 1 }).waitFor();

    expect(await browser.evaluate(() => window.location.pathname)).toBe('/settings');
    const width = await browser.evaluate(() => ({
      viewport: window.innerWidth,
      content: document.documentElement.scrollWidth,
    }));
    expect(width.content).toBeLessThanOrEqual(width.viewport);
  });
});
