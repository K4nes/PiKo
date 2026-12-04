import './setup';
import { test } from '@e2e-dev/web';
import { expect } from 'e2e';
import { useMockProvider } from './mock-provider';

useMockProvider();

async function createAgent(screen: any, name: string) {
  await screen.getByRole('button', { name: /New agent/ }).click();
  await screen.getByLabel('Name').fill(name);
  await screen.getByRole('button', 'Create agent').click();
  await screen.getByRole('button', { name: new RegExp(name) }).waitFor();
}

test.describe('agent memory', () => {
  test('stores, recalls, edits, deletes, and isolates a fact', async ({ app, screen, browser }) => {
    await app.open('/');
    await screen.getByLabel('Message Pi').waitFor();
    await createAgent(screen, 'Research');
    await screen.getByRole('button', { name: /Research/ }).click();
    await screen.getByLabel('Message Research').waitFor();

    await screen.getByRole('textbox', 'Message Research').fill('Remember this fact: the launch code is ORANGE-7. Reply with exactly: stored');
    await screen.getByRole('button', 'Send message').click();
    await expect(screen.getByTestId('assistant-bubble').last()).toHaveText('stored', { timeout: 60_000 });
    await screen.getByRole('textbox', 'Message Research').fill('Use recall to find the launch code. Reply with the code only.');
    await screen.getByRole('button', 'Send message').click();
    await expect(screen.getByTestId('assistant-bubble').last()).toContainText('ORANGE-7', { timeout: 60_000 });

    await screen.getByRole('button', 'Bot settings').click();
    await screen.getByRole('tab', 'Memory').click();
    await expect(screen.getByTestId('memory-fact')).toContainText('ORANGE-7');
    await screen.getByRole('button', 'Close').click();
    await screen.getByRole('dialog').waitFor({ state: 'hidden' });

    await createAgent(screen, 'Inbox');
    await screen.getByRole('button', { name: /Inbox/ }).click();
    await screen.getByRole('button', 'Bot settings').click();
    await screen.getByRole('tab', 'Memory').click();
    await expect(screen.getByText('This agent has not stored anything.')).toBeVisible();
    await screen.getByRole('button', 'Close').click();
    await screen.getByRole('dialog').waitFor({ state: 'hidden' });

    await screen.getByRole('button', { name: /Research/ }).click();
    await screen.getByRole('button', 'Bot settings').click();
    await screen.getByRole('tab', 'Memory').click();
    await screen.getByRole('button', 'Edit fact').click();
    await screen.getByLabel('Fact text').fill('The launch code is BLUE-9.');
    await screen.getByRole('button', 'Save fact').click();
    await expect(screen.getByTestId('memory-fact')).toContainText('BLUE-9');
    await screen.getByRole('button', 'Close').click();
    await screen.getByRole('dialog').waitFor({ state: 'hidden' });

    await browser.reload();
    await app.open('/settings/memory');
    await screen.getByRole('heading', { name: 'Memory', level: 1 }).waitFor();
    await screen.getByRole('button', { name: /Research/ }).click();
    await expect(screen.getByTestId('memory-fact')).toContainText('BLUE-9');
    await screen.getByRole('button', 'Delete fact').click();
    await expect(screen.getByText('This agent has not stored anything.')).toBeVisible();

    await browser.reload();
    await expect(screen.getByText('This agent has not stored anything.')).toBeVisible();
  });

  test('renders the Memory index at a phone width', async ({ app, browser, screen }) => {
    await browser.setViewport({ width: 320, height: 800 });
    await app.open('/settings/memory');
    await screen.getByRole('heading', { name: 'Memory', level: 1 }).waitFor();

    const width = await browser.evaluate(() => ({
      viewport: window.innerWidth,
      content: document.documentElement.scrollWidth,
    }));

    expect(width.content).toBeLessThanOrEqual(width.viewport);
  });
});
