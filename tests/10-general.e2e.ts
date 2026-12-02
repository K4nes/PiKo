import './setup';
import { test } from '@e2e-dev/web';
import { expect } from 'e2e';

test.describe('general settings', () => {
  test('changes the app name, timezone, start page, and motion', async ({ app, browser, screen }) => {
    await app.open('/settings/general');
    await screen.getByRole('heading', { name: 'General', level: 1 }).waitFor();

    await screen.getByLabel('App name').fill('Orbit');
    await screen.getByLabel('Timezone').fill('America/New_York');
    await screen.getByRole('switch', 'Reduce motion').click();
    await screen.getByRole('button', 'Save changes').click();
    await screen.getByRole('status').filter({ hasText: 'General settings saved' }).waitFor();

    expect(await browser.evaluate(() => document.title)).toBe('Orbit');
    await expect(screen.getByText('Cloudflare Workers')).toBeVisible();
    await expect(screen.getByText('Durable Object SQLite')).toBeVisible();
    expect(await browser.evaluate(() => document.documentElement.dataset.reduceMotion)).toBe('true');

    await app.open('/');
    await screen.getByLabel('Message Pi').waitFor();
    await screen.getByLabel('Message Pi').fill('What IANA timezone appears in your system prompt? Reply with only the timezone name.');
    await screen.getByRole('button', 'Send message').click();
    await expect(screen.getByTestId('assistant-bubble').last()).toContainText('America/New_York');

    await app.open('/settings/general');
    await screen.getByLabel('Start page').selectOption({ label: 'Settings' });
    await screen.getByRole('button', 'Save changes').click();
    await screen.getByRole('status').filter({ hasText: 'General settings saved' }).waitFor();
    await app.open('/');
    await screen.getByRole('heading', { name: 'Models', level: 1 }).waitFor();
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
