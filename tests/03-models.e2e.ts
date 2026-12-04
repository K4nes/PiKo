import './setup';
import { test } from '@e2e-dev/web';
import { expect } from 'e2e';
import { MOCK_MODEL_ID, startMockProvider, type MockProvider } from './mock-provider';

const model = MOCK_MODEL_ID;
const apiKey = 'mock-key';
let mock: MockProvider | null = null;

test.beforeAll(async () => {
  mock = await startMockProvider();
});

test.afterAll(async () => {
  await mock?.close();
  mock = null;
});

async function fillCustomProvider(screen: any, name: string) {
  if (!mock) throw new Error('Mock provider is not running');
  await screen.getByRole('button', 'Add custom provider').click();
  await screen.getByLabel('Provider name').fill(name);
  await screen.getByLabel('Base URL').fill(mock.baseUrl);
  await screen.getByLabel('API key').fill(apiKey);
}

async function saveCustomProvider(screen: any) {
  await screen.getByRole('button', 'Save provider').click();
  await screen.getByRole('status').filter({ hasText: 'Saved.' }).waitFor();
}

test.describe('models settings', () => {
  test('shows the built-in provider above saved custom providers', async ({ app, screen }) => {
    await app.open('/settings');
    await screen.getByRole('heading', { name: 'Models', level: 1 }).waitFor();

    await fillCustomProvider(screen, 'River');
    await saveCustomProvider(screen);
    await fillCustomProvider(screen, 'Delta');
    await saveCustomProvider(screen);

    await expect(screen.getByText('Built-in', { exact: true }).first()).toBeVisible();
    await expect(screen.getByRole('button', { name: /^OpenRouter/ })).toBeVisible();
    await expect(screen.getByRole('button', { name: /^River/ })).toBeVisible();
    await expect(screen.getByRole('button', { name: /^Delta/ })).toBeVisible();
    await expect(screen.getByRole('button', 'Add custom provider')).toBeVisible();
  });

  test('connects, saves, and refreshes a custom provider', async ({ app, screen }) => {
    await app.open('/settings');
    await screen.getByRole('heading', { name: 'Models', level: 1 }).waitFor();

    await fillCustomProvider(screen, 'River');
    await screen.getByRole('button', 'Test connection').click();
    await screen.getByRole('status').filter({ hasText: 'Connected' }).waitFor();

    await screen.getByRole('button', 'Save provider').click();
    await screen.getByRole('status').filter({ hasText: 'Saved.' }).waitFor();

    await screen.getByRole('button', 'Refresh models').click();
    await screen.getByRole('status').filter({ hasText: 'Refreshed.' }).waitFor();

    await expect(screen.getByRole('status')).toHaveText(/Refreshed\. \d+ models available\./);
    await expect(screen.getByText(model, { exact: true })).toBeVisible();
  });

  test('sets a custom provider model as the default chat model', async ({ app, browser, screen }) => {
    await app.open('/settings');
    await screen.getByRole('heading', { name: 'Models', level: 1 }).waitFor();

    await fillCustomProvider(screen, 'River');
    await saveCustomProvider(screen);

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
  });

  test('removes the second custom provider and keeps the first', async ({ app, screen }) => {
    await app.open('/settings');
    await screen.getByRole('heading', { name: 'Models', level: 1 }).waitFor();

    await fillCustomProvider(screen, 'Alpha');
    await saveCustomProvider(screen);
    await fillCustomProvider(screen, 'Beta');
    await saveCustomProvider(screen);

    await screen.getByRole('button', { name: /^Beta/ }).click();
    await screen.getByRole('button', 'Remove provider').click();
    await screen.getByRole('button', 'Delete provider').click();
    await screen.getByRole('status').filter({ hasText: 'Provider removed' }).waitFor();

    await expect(screen.getByRole('button', { name: /^Beta/ })).toHaveCount(0);
    await expect(screen.getByRole('button', { name: /^Alpha/ })).toBeVisible();
    await expect(screen.getByRole('button', { name: /^OpenRouter/ })).toBeVisible();
  });

  test('renders two custom providers at a phone width', async ({ app, browser, screen }) => {
    await browser.setViewport({ width: 320, height: 800 });
    await app.open('/settings');
    await screen.getByRole('heading', { name: 'Models', level: 1 }).waitFor();

    await fillCustomProvider(screen, 'River');
    await saveCustomProvider(screen);
    await fillCustomProvider(screen, 'Delta');
    await saveCustomProvider(screen);

    const width = await browser.evaluate(() => ({
      viewport: window.innerWidth,
      content: document.documentElement.scrollWidth,
    }));

    expect(width.content).toBeLessThanOrEqual(width.viewport);
  });
});
