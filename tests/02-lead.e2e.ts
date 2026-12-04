import './setup';
import { test } from '@e2e-dev/web';
import { expect } from 'e2e';
import { useMockProvider } from './mock-provider';

useMockProvider();

test.describe('lead conversation', () => {
  test('sends a message, gets a streamed reply, and reloads it', async ({ app, screen, browser }) => {
    await app.open('/');
    await screen.getByLabel('Message Pi').waitFor();

    await screen.getByLabel('Message Pi').fill('Reply with exactly: pong');
    await screen.getByRole('button', 'Send message').click();

    await expect(screen.getByTestId('assistant-bubble')).toHaveText('pong');
    await browser.reload();

    await expect(screen.getByTestId('assistant-bubble')).toHaveText('pong');
  });

  test('changes reasoning effort and keeps it after reload', async ({ app, screen, browser }) => {
    await app.open('/');
    await screen.getByLabel('Message Pi').waitFor();

    await screen.getByRole('button', { name: /Reasoning effort: Auto/ }).click();
    await screen.getByRole('menuitem', { name: 'High' }).click();
    await expect(screen.getByRole('button', { name: /Reasoning effort: High/ })).toBeVisible();

    await browser.reload();
    await expect(screen.getByRole('button', { name: /Reasoning effort: High/ })).toBeVisible();

    await screen.getByLabel('Message Pi').fill('Reply with exactly: effort-ok');
    await screen.getByRole('button', 'Send message').click();
    await expect(screen.getByTestId('assistant-bubble').last()).toHaveText('effort-ok', { timeout: 60_000 });
  });

  test('keeps the composer direct and wraps a long prompt', async ({ app, browser, screen }) => {
    await browser.setViewport({ width: 1000, height: 800 });
    await app.open('/');
    await screen.getByLabel('Message Pi').waitFor();

    const initialHeight = await browser.evaluate(() => document.querySelector('form.prompt-input textarea')?.clientHeight ?? 0);
    await screen.getByLabel('Message Pi').fill('x'.repeat(2000));
    const layout = await browser.evaluate(() => {
      const form = document.querySelector('form.prompt-input');
      const textarea = form?.querySelector('textarea');
      return {
        inMain: Boolean(form?.closest('main')),
        overflow: textarea ? textarea.scrollWidth - textarea.clientWidth : -1,
        sendInside: Boolean(form?.querySelector('[aria-label="Send message"]')),
        height: textarea?.clientHeight ?? 0,
        modelBorder: getComputedStyle(form?.querySelector('.model-trigger') ?? document.body).borderTopColor,
      };
    });

    expect(layout.inMain).toBe(true);
    expect(layout.height).toBeGreaterThan(initialHeight);
    expect(layout.height).toBeGreaterThan(200);
    expect(layout.overflow).toBeLessThanOrEqual(1);
    expect(layout.sendInside).toBe(true);
    expect(layout.modelBorder).not.toBe('rgba(0, 0, 0, 0)');
    expect(layout.modelBorder).not.toBe('transparent');
  });

  test('scrolls the transcript from the chat gutter', async ({ app, browser, screen }) => {
    await browser.setViewport({ width: 1000, height: 400 });
    await app.open('/');
    await screen.getByLabel('Pi thread').waitFor();

    const moved = await browser.evaluate(() => {
      const scroller = document.querySelector('[aria-label="Pi thread"]');
      const main = document.querySelector('main');
      if (!scroller || !main) return null;
      scroller.scrollTop = scroller.scrollHeight;
      const before = scroller.scrollTop;
      main.dispatchEvent(new WheelEvent('wheel', { deltaY: -120, bubbles: true, cancelable: true }));
      return { before, after: scroller.scrollTop };
    });

    expect(moved).not.toBeNull();
    expect(moved!.after).toBeLessThan(moved!.before);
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
