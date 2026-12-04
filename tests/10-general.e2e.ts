import './setup';
import { test } from '@e2e-dev/web';
import { expect } from 'e2e';

test.describe('general settings', () => {
  test('hides app name and start page, selects timezone, and toggles motion', async ({ app, browser, screen }) => {
    await app.open('/settings/general');
    await screen.getByRole('heading', { name: 'General', level: 1 }).waitFor();

    await expect(screen.getByLabel('App name')).toHaveCount(0);
    await expect(screen.getByLabel('Start page')).toHaveCount(0);

    await screen.getByLabel('Timezone').selectOption({ value: 'America/New_York' });
    await screen.getByRole('switch', 'Reduce motion').click();
    await screen.getByRole('button', 'Save changes').click();
    await screen.getByRole('status').filter({ hasText: 'General settings saved' }).waitFor();

    expect(await browser.evaluate(() => document.title)).toBe('PiKo');
    await expect(screen.getByText('Node.js')).toBeVisible();
    await expect(screen.getByText(/SQLite/)).toBeVisible();
    expect(await browser.evaluate(() => document.documentElement.dataset.reduceMotion)).toBe('true');

    await browser.reload();
    await expect(screen.getByLabel('Timezone')).toHaveValue('America/New_York');

    await app.open('/');
    await screen.getByLabel('Message Pi').waitFor();
  });

  test('renders General at a phone width', async ({ app, browser, screen }) => {
    await browser.setViewport({ width: 320, height: 800 });
    await app.open('/settings/general');
    await screen.getByRole('heading', { name: 'General', level: 1 }).waitFor();

    const width = await browser.evaluate(() => ({
      viewport: window.innerWidth,
      content: document.documentElement.scrollWidth,
    }));

    expect(width.content).toBeLessThanOrEqual(width.viewport);
  });
});
