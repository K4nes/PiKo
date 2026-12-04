import './setup';
import { test } from '@e2e-dev/web';
import { expect } from 'e2e';
import { useMockProvider } from './mock-provider';

useMockProvider();

test.describe('workspace tools', () => {
  test('runs bash and read, then answers from the file', async ({ app, screen }) => {
    await app.open('/');
    await screen.getByLabel('Message Pi').waitFor();

    await screen.getByLabel('Message Pi').fill(
      'Use the bash tool to run exactly: printf TOOL-E2E > tool.txt. Then use the read tool to read tool.txt. Reply with exactly: TOOL-E2E',
    );
    await screen.getByRole('button', 'Send message').click();

    await expect(screen.getByTestId('assistant-bubble').last()).toHaveText('TOOL-E2E', { timeout: 60_000 });
    await screen.getByRole('button', { name: /step/ }).first().click();
    await expect(screen.getByTestId('tool-card').filter({ hasText: 'bash' })).toBeVisible({ timeout: 10_000 });
    await expect(screen.getByTestId('tool-card').filter({ hasText: 'read' })).toBeVisible({ timeout: 10_000 });
  });

  test('keeps live tool calls inside Working instead of a separate Steps block', async ({ app, screen }) => {
    await app.open('/');
    await screen.getByLabel('Message Pi').waitFor();

    await screen.getByLabel('Message Pi').fill(
      'Use the bash tool to run exactly: sleep 8; echo recovered. Then reply with exactly: recovered',
    );
    await screen.getByRole('button', 'Send message').click();

    const tool = screen.getByTestId('tool-card').first();
    await tool.waitFor({ timeout: 60_000 });
    await expect(tool).toContainText('sleep 8');
    await expect.poll(async () => screen.getByRole('button', { name: /^\d+ steps?$/ }).count()).toBe(0);

    await expect(screen.getByTestId('assistant-bubble').last()).toHaveText('recovered', { timeout: 60_000 });
    await expect.poll(async () => screen.getByRole('button', { name: /^\d+ steps?$/ }).count()).toBe(1);
  });

  test('renders workspace tool output at a phone width', async ({ app, browser, screen }) => {
    await browser.setViewport({ width: 320, height: 800 });
    await app.open('/');
    await screen.getByLabel('Message Pi').waitFor();
    await screen.getByLabel('Message Pi').fill('Use the list_agents tool, then reply with exactly: LIST-OK');
    await screen.getByRole('button', 'Send message').click();
    await expect(screen.getByTestId('assistant-bubble').last()).toHaveText('LIST-OK', { timeout: 60_000 });

    const width = await browser.evaluate(() => ({
      viewport: window.innerWidth,
      content: document.documentElement.scrollWidth,
    }));
    expect(width.content).toBeLessThanOrEqual(width.viewport);
  });
});
