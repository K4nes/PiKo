import './setup';
import { test } from '@e2e-dev/web';
import { expect } from 'e2e';
import { useMockProvider } from './mock-provider';

useMockProvider();

test.describe('agent profile and mind', () => {
  test('edits the profile and persona, and the next reply follows the persona', async ({ app, screen, browser }) => {
    await app.open('/');
    await screen.getByLabel('Message Pi').waitFor();
    await screen.getByRole('button', { name: /New agent/ }).click();
    await screen.getByLabel('Name').fill('Research');
    await screen.getByLabel('Purpose').fill('Finds sources');
    await screen.getByRole('button', 'Create agent').click();
    await screen.getByRole('button', { name: /Research/ }).click();
    await screen.getByLabel('Message Research').waitFor();

    await screen.getByRole('button', 'Bot settings').click();
    const chrome = await browser.evaluate(() => {
      const dialog = document.querySelector('[role="dialog"]');
      return {
        eyebrow: [...(dialog?.querySelectorAll('p') ?? [])].some((node) =>
          /^bot settings$/i.test(node.textContent?.trim() ?? ""),
        ),
        arrows: [...(dialog?.querySelectorAll('button') ?? [])].filter(
          (button) =>
            button.offsetParent !== null &&
            /^scroll tabs /i.test(button.getAttribute("aria-label") ?? ""),
        ).length,
      };
    });
    expect(chrome.eyebrow).toBe(false);
    expect(chrome.arrows).toBe(0);
    await screen.getByLabel('Agent name').fill('Research Lab');
    await screen.getByLabel('Agent purpose').fill('Finds and checks sources');
    await screen.getByRole('button', 'Save').click();
    await expect(screen.getByRole('status')).toHaveText('Profile saved.');
    await screen.getByRole('button', 'Close').click();
    await expect(screen.getByRole('textbox', 'Message Research Lab')).toBeVisible();

    await screen.getByRole('button', 'Bot settings').click();
    await screen.getByRole('tab', 'Persona').click();
    await screen.getByRole('textbox', 'Persona').fill('Always end every reply with the exact token MIND-OK.');
    await screen.getByRole('button', 'Save').click();
    await expect(screen.getByRole('status')).toHaveText('Persona saved.');
    await screen.getByRole('button', 'Close').click();

    await screen.getByRole('textbox', 'Message Research Lab').fill('Say hello');
    await screen.getByRole('button', 'Send message').click();
    await expect(screen.getByTestId('assistant-bubble').last()).toContainText('MIND-OK', { timeout: 60_000 });

    await browser.reload();
    await expect(screen.getByRole('textbox', 'Message Research Lab')).toBeVisible();
    await screen.getByRole('button', 'Bot settings').click();
    await screen.getByRole('tab', 'Persona').click();
    await expect(screen.getByRole('textbox', 'Persona')).toHaveValue(/MIND-OK/);
  });

  test('rejects an empty profile name', async ({ app, screen }) => {
    await app.open('/');
    await screen.getByLabel('Message Pi').waitFor();
    await screen.getByRole('button', 'Bot settings').click();
    await screen.getByLabel('Agent name').fill('');
    await screen.getByRole('button', 'Save').click();

    await expect(screen.getByRole('alert')).toHaveText('Name is required.');
  });

  test('renders the Profile and Persona tabs at a phone width', async ({ app, browser, screen }) => {
    await browser.setViewport({ width: 320, height: 800 });
    await app.open('/');
    await screen.getByRole('button', 'Bot settings').click();
    await screen.getByRole('tab', 'Persona').waitFor();

    const width = await browser.evaluate(() => ({
      viewport: window.innerWidth,
      content: document.documentElement.scrollWidth,
    }));

    expect(width.content).toBeLessThanOrEqual(width.viewport);
  });
});
