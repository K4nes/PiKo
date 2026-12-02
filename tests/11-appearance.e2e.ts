import './setup';
import { test } from '@e2e-dev/web';
import { expect } from 'e2e';

test.describe('appearance settings', () => {
  test('switches mode and theme, and persists both', async ({ app, browser, screen }) => {
    await app.open('/settings/appearance');
    await screen.getByRole('heading', { name: 'Appearance', level: 1 }).waitFor();

    await screen.getByRole('button', { name: 'Light' }).click();
    await screen.getByRole('status').filter({ hasText: 'Appearance saved' }).waitFor();
    expect(await browser.evaluate(() => document.documentElement.dataset.mode)).toBe('light');
    const lightGround = await browser.evaluate(() =>
      getComputedStyle(document.documentElement).getPropertyValue('--color-ground').trim(),
    );
    expect(lightGround.toLowerCase()).toContain('f7f5f0');

    await screen.getByRole('button', { name: 'Theme Tokyo' }).click();
    await screen.getByRole('status').filter({ hasText: 'Appearance saved' }).waitFor();
    expect(await browser.evaluate(() => document.documentElement.dataset.family)).toBe('tokyo');

    await browser.reload();
    await screen.getByRole('button', { name: 'Theme Tokyo', pressed: true }).waitFor();
    expect(await browser.evaluate(() => document.documentElement.dataset.mode)).toBe('light');

    const cards = await screen.getByRole('button', { name: /^Theme / }).count();
    expect(cards).toBe(12);

    await screen.getByRole('button', { name: 'Dark' }).click();
    await screen.getByRole('status').filter({ hasText: 'Appearance saved' }).waitFor();
    expect(await browser.evaluate(() => document.documentElement.dataset.mode)).toBe('dark');

    await screen.getByRole('button', { name: 'System' }).click();
    await screen.getByRole('status').filter({ hasText: 'Appearance saved' }).waitFor();
    expect(await browser.evaluate(() => document.documentElement.dataset.mode)).toBe('system');
  });

  test('renders Appearance at a phone width', async ({ app, browser, screen }) => {
    await browser.setViewport({ width: 320, height: 800 });
    await app.open('/settings/appearance');
    await screen.getByRole('heading', { name: 'Appearance', level: 1 }).waitFor();

    const width = await browser.evaluate(() => ({
      viewport: window.innerWidth,
      content: document.documentElement.scrollWidth,
    }));

    expect(width.content).toBeLessThanOrEqual(width.viewport);
  });
});
