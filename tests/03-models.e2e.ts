import './setup';
import { test } from '@e2e-dev/web';
import { expect } from 'e2e';

const model = 'river/deepseek-ai/DeepSeek-V4.1-Flash-1017';

test.describe('models settings', () => {
  test('connects Custom, chooses the default, and Pi uses it', async ({ app, agent, screen }) => {
    await app.open('/settings');
    await screen.getByRole('heading', { name: 'Models', level: 1 }).waitFor();

    await screen.getByRole('button', { name: /OpenRouter/ }).click();
    await screen.getByRole('button', 'Test').click();
    await expect(screen.getByRole('status')).toHaveText(/API key required/);

    await screen.getByRole('button', { name: /Custom/ }).click();
    await screen.getByLabel('Base URL').fill('http://127.0.0.1:3425/v1');
    await screen.getByLabel('API key').fill('local');
    await screen.getByRole('button', 'Test').click();
    await expect(screen.getByRole('status')).toHaveText(/Connected/);
    await screen.getByRole('button', 'Save connection').click();
    await screen.getByRole('status').filter({ hasText: 'Connected' }).waitFor();

    const select = screen.getByRole('combobox', 'Chat model');
    await select.selectOption({ label: `custom / ${model}` });
    await screen.getByRole('status').filter({ hasText: 'Default chat model saved' }).waitFor();

    await app.open('/');
    await screen.getByLabel('Message Pi').waitFor();
    await agent.act('Send the message exactly: Reply with exactly: default-model-ok');
    await expect(screen.getByTestId('assistant-bubble')).toHaveText('default-model-ok');
  });

  test('renders Models at a phone width', async ({ app, browser, screen }) => {
    await browser.setViewport({ width: 320, height: 800 });
    await app.open('/settings');
    await screen.getByRole('heading', { name: 'Models', level: 1 }).waitFor();

    const width = await browser.evaluate(() => ({
      viewport: window.innerWidth,
      content: document.documentElement.scrollWidth,
    }));

    expect(width.content).toBeLessThanOrEqual(width.viewport);
  });
});
