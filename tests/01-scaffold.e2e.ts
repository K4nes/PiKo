import './setup';
import { test } from '@e2e-dev/web';
import { expect } from 'e2e';

test.describe('auth shell', () => {
  test('renders the sign-in page', async ({ app, screen }) => {
    await app.open('/login');

    await expect(screen.getByRole('heading', 'Sign in to PiKo')).toBeVisible();
    await expect.poll(async () => {
      if (await screen.getByLabel('Password').count()) return true;
      return (await screen.getByText('Continue locally', { visible: true }).count()) > 0;
    }).toBe(true);
  });

  test('renders the shell at a phone width', async ({ app, browser, screen }) => {
    await browser.setViewport({ width: 320, height: 800 });
    await app.open('/');
    await screen.getByTestId('app-shell').waitFor();

    const width = await browser.evaluate(() => ({
      viewport: window.innerWidth,
      content: document.documentElement.scrollWidth,
    }));

    expect(width.content).toBeLessThanOrEqual(width.viewport);
  });

  test('renders the shell at desktop width', async ({ app, screen }) => {
    await app.open('/');
    await screen.getByTestId('app-shell').waitFor();

    await expect(screen.getByLabel('Search agents')).toBeVisible();
  });
});
