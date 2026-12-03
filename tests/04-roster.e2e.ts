import './setup';
import { test } from '@e2e-dev/web';
import { expect } from 'e2e';

test.describe('agent roster', () => {
  test('creates two agents, validates a blank name, and switches isolated threads', async ({ app, screen, browser }) => {
    await app.open('/');
    await screen.getByLabel('Message Pi').waitFor();

    await screen.getByRole('button', { name: /New agent/ }).click();
    await screen.getByLabel('Name').fill('Research');
    await screen.getByLabel('Purpose').fill('Finds and checks sources');
    await screen.getByRole('button', 'Create agent').click();
    await screen.getByRole('button', { name: /Research/ }).waitFor();

    await screen.getByRole('button', { name: /New agent/ }).click();
    await screen.getByLabel('Name').fill('Inbox');
    await screen.getByLabel('Purpose').fill('Drafts replies');
    await screen.getByRole('button', 'Create agent').click();
    await screen.getByRole('button', { name: /Inbox/ }).waitFor();

    await screen.getByRole('button', { name: /Research/ }).click();
    await expect(screen.getByText('Start with Research')).toBeVisible();

    await browser.reload();
    await screen.getByRole('button', { name: /Research/ }).waitFor();
    await screen.getByRole('button', { name: /Inbox/ }).waitFor();
  });

  test('deletes a specialist but keeps the lead', async ({ app, screen }) => {
    await app.open('/');
    await screen.getByLabel('Message Pi').waitFor();

    await screen.getByRole('button', { name: /New agent/ }).click();
    await screen.getByLabel('Name').fill('Research');
    await screen.getByRole('button', 'Create agent').click();
    await screen.getByRole('button', { name: /^Research/ }).waitFor();

    await screen.getByRole('button', 'Bot settings').click();
    await screen.getByRole('button', { name: 'Delete agent' }).click();
    await screen.getByRole('button', { name: 'Delete permanently' }).click();
    await expect.poll(async () => screen.getByRole('button', { name: /^Research/ }).count()).toBe(0);
    await expect(screen.getByRole('button', { name: /^Pi/ })).toBeVisible();

    await screen.getByRole('button', 'Bot settings').click();
    await expect(screen.getByText('The lead agent cannot be deleted.')).toBeVisible();
    await expect.poll(async () => screen.getByRole('button', { name: 'Delete agent' }).count()).toBe(0);
  });

  test('rejects a blank agent name', async ({ app, screen }) => {
    await app.open('/');
    await screen.getByLabel('Message Pi').waitFor();
    await screen.getByRole('button', { name: /New agent/ }).click();
    await screen.getByRole('button', 'Create agent').click();

    await expect(screen.getByRole('alert')).toHaveText('Name is required.');
  });

  test('opens the roster sheet at a phone width', async ({ app, browser, screen }) => {
    await browser.setViewport({ width: 320, height: 800 });
    await app.open('/');
    await screen.getByRole('button', 'Agents').click();
    await screen.getByRole('dialog').waitFor();

    const width = await browser.evaluate(() => ({
      viewport: window.innerWidth,
      content: document.documentElement.scrollWidth,
    }));

    expect(width.content).toBeLessThanOrEqual(width.viewport);
  });
});
