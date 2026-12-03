import './setup';
import { test } from '@e2e-dev/web';
import { expect } from 'e2e';

const model = 'deepseek-ai/DeepSeek-V4.1-Flash-1017';
const baseUrl = process.env.MODEL_BASE_URL ?? 'https://api.river.ai/v1';
const apiKey = process.env.MODEL_API_KEY ?? 'local';

test.describe('models settings', () => {
  test('connects a named Custom provider, chooses the default, and the lead uses it', async ({ app, screen, browser }) => {
    await app.open('/settings');
    await screen.getByRole('heading', { name: 'Models', level: 1 }).waitFor();

    await screen.getByRole('button', { name: /OpenRouter/ }).click();
    await screen.getByRole('button', 'Test connection').click();
    await expect(screen.getByRole('status')).toHaveText(/API key required/);

    await screen.getByRole('button', { name: /River|Custom/ }).click();
    await screen.getByLabel('Provider name').fill('River');
    await screen.getByLabel('Base URL').fill(baseUrl);
    await screen.getByLabel('API key').fill(apiKey);
    await screen.getByRole('button', 'Test connection').click();
    await expect(screen.getByRole('status')).toHaveText(/Connected/);
    await screen.getByRole('button', 'Save only').click();
    await screen.getByRole('status').filter({ hasText: 'Saved.' }).waitFor();

    await screen.getByRole('button', { name: /OpenRouter/ }).click();
    await expect(screen.getByText('No models yet. Test the connection and save it to fetch the catalog.')).toBeVisible();
    await screen.getByRole('button', { name: /River|Custom/ }).click();

    const select = screen.getByRole('combobox', 'Chat model');
    await select.click();
    await select.fill('deepseek');
    const settingsFocus = await browser.evaluate(() => ({
      role: document.activeElement?.getAttribute("role"),
      expanded: document.activeElement?.getAttribute("aria-expanded"),
    }));
    expect(settingsFocus.role).toBe('combobox');
    expect(settingsFocus.expanded).toBe('true');
    await screen.getByRole('option', { name: `River / ${model}` }).click();
    await screen.getByRole('status').filter({ hasText: 'Default chat model saved' }).waitFor();
    expect(await screen.getByRole('textbox', { name: 'Search models' }).count()).toBe(0);

    await app.open('/');
    await screen.getByLabel('Message Pi').waitFor();
    const modelPicker = screen.getByRole('combobox', 'Model');
    await expect(modelPicker).toHaveValue(`River / ${model}`);
    await modelPicker.click();
    await modelPicker.fill('deepseek');
    const composerFocus = await browser.evaluate(() => ({
      role: document.activeElement?.getAttribute("role"),
      expanded: document.activeElement?.getAttribute("aria-expanded"),
    }));
    expect(composerFocus.role).toBe('combobox');
    expect(composerFocus.expanded).toBe('true');
    await screen.getByRole('option', { name: `River / ${model}` }).click();
    await browser.reload();
    await expect(screen.getByRole('combobox', 'Model')).toHaveValue(`River / ${model}`);
    await screen.getByLabel('Message Pi').fill('Reply with exactly: default-model-ok');
    await screen.getByRole('button', 'Send message').click();
    await expect(screen.getByTestId('assistant-bubble').last()).toHaveText('default-model-ok', { timeout: 60_000 });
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
