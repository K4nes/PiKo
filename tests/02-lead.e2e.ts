import './setup';
import { test } from '@e2e-dev/web';
import { expect } from 'e2e';

test.describe('lead conversation', () => {
  test('sends a message, gets a streamed reply, and reloads it', async ({ app, agent, screen, browser }) => {
    await app.open('/');
    await screen.getByLabel('Message Pi').waitFor();

    await agent.act('Send the message exactly: Reply with exactly: pong');

    await expect(screen.getByTestId('assistant-bubble')).toHaveText('pong');
    await browser.reload();

    await expect(screen.getByTestId('assistant-bubble')).toHaveText('pong');
  });

  test('renders the thread and composer at a phone width', async ({ app, browser, screen }) => {
    await browser.setViewport({ width: 320, height: 800 });
    await app.open('/');
    await screen.getByLabel('Message Pi').waitFor();

    const width = await browser.evaluate(() => ({
      viewport: window.innerWidth,
      content: document.documentElement.scrollWidth,
    }));

    expect(width.content).toBeLessThanOrEqual(width.viewport);
  });
});
