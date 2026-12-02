import './setup';
import { test } from '@e2e-dev/web';
import { expect } from 'e2e';

test.describe('access shell', () => {
  test('renders the Cloudflare sign-in page', async ({ app, screen }) => {
    await app.open('/login');

    await expect(screen.getByRole('heading', 'Sign in to Pi')).toBeVisible();
    await expect(screen.getByRole('link', 'Continue with Cloudflare')).toBeVisible();
  });

  test('renders the denied login page', async ({ app, screen }) => {
    await app.open('/login?denied=1');

    await expect(screen.getByRole('heading', 'Access denied')).toBeVisible();
    await expect(screen.getByRole('link', 'Try another account')).toBeVisible();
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
