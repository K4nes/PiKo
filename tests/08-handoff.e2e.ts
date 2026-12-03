import './setup';
import { test } from '@e2e-dev/web';
import { expect } from 'e2e';

test.describe('handoff', () => {
  test('delegates a task, returns a result, and keeps both threads', async ({ app, screen, browser }) => {
    await app.open('/');
    await screen.getByLabel('Message Pi').waitFor();
    await screen.getByRole('button', { name: /New agent/ }).click();
    await screen.getByLabel('Name').fill('Research');
    await screen.getByLabel('Purpose').fill('Finds ryokans');
    await screen.getByRole('button', 'Create agent').click();
    await screen.getByRole('button', { name: /^Research/ }).waitFor();
    await screen.getByRole('button', { name: /^Pi Idle/ }).click();

    await screen.getByLabel('Message Pi').fill(
      'Use the handoff tool to give Research this task: Find three ryokans in Kyoto and reply with their names. Do not do it yourself.',
    );
    await screen.getByRole('button', 'Send message').click();

    await screen.getByTestId('handoff-card').waitFor();
    await screen.getByTestId('result-card').waitFor();
    await expect(screen.getByTestId('result-card')).toBeVisible();

    await browser.reload();
    await screen.getByTestId('handoff-card').waitFor();
    await screen.getByTestId('result-card').waitFor();

    await screen.getByRole('button', { name: /^Research/ }).click();
    await expect(screen.getByText('Task from Pi')).toBeVisible();
    await expect(screen.getByTestId('task-message')).toContainText('Kyoto');
  });

  test('queues a second task for a busy agent', async ({ app, screen }) => {
    await app.open('/');
    await screen.getByLabel('Message Pi').waitFor();
    await screen.getByRole('button', { name: /New agent/ }).click();
    await screen.getByLabel('Name').fill('Inbox');
    await screen.getByLabel('Purpose').fill('Drafts replies');
    await screen.getByRole('button', 'Create agent').click();
    await screen.getByRole('button', { name: /^Inbox/ }).waitFor();
    await screen.getByRole('button', { name: /^Pi Idle/ }).click();

    for (const task of ['Draft a short reply to a customer.', 'Draft a second reply to a different customer.']) {
      await screen.getByLabel('Message Pi').fill(
        `Use the handoff tool to give Inbox this task: ${task} Do not do it yourself.`,
      );
      await screen.getByRole('button', 'Send message').click();
      await screen.getByTestId('handoff-card').last().waitFor();
    }

    await screen.getByText(/Queued|Working/).first().waitFor();
  });
});

test.describe('handoff failure', () => {
  test('marks the branch failed and shows the error in both threads', async ({ app, browser, screen }) => {
    const http = await import('node:http');
    const server = http.createServer((request, response) => {
      if (request.url?.endsWith('/models')) {
        response.setHeader('content-type', 'application/json');
        response.end(JSON.stringify({ data: [{ id: 'failing-model', name: 'Failing model', context_length: 4096 }] }));
        return;
      }
      response.statusCode = 500;
      response.setHeader('content-type', 'application/json');
      response.end(JSON.stringify({ error: { message: 'Model failed.' } }));
    });
    await new Promise<void>((resolve) => server.listen(0, '0.0.0.0', () => resolve()));
    const address = server.address();
    const port = typeof address === 'object' && address ? address.port : 0;
    const appUrl = process.env.APP_URL ?? 'http://127.0.0.1:5173';
    const modelHost = new URL(appUrl).hostname === 'app' ? 'test' : '127.0.0.1';
    const baseUrl = process.env.APP_URL ?? 'http://127.0.0.1:5173';

    try {
      await fetch(`${baseUrl}/api/providers/custom`, {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ baseUrl: `http://${modelHost}:${port}/v1`, key: 'test' }),
      });
      await fetch(`${baseUrl}/api/agents`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          name: 'Research',
          purpose: 'Finds sources',
          modelProvider: 'custom',
          modelId: 'failing-model',
        }),
      });
      await fetch(`${baseUrl}/api/providers/custom`, {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          baseUrl: process.env.MODEL_BASE_URL ?? 'https://api.river.ai/v1',
          key: process.env.MODEL_API_KEY ?? 'local',
        }),
      });
      await fetch(`${baseUrl}/api/models/default`, {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ providerId: 'custom', modelId: 'deepseek-ai/DeepSeek-V4.1-Flash-1017' }),
      });

      await app.open('/');
      await screen.getByLabel('Message Pi').waitFor();
      await screen.getByLabel('Message Pi').fill(
        'Use the handoff tool to give Research this task: Find one ryokan in Kyoto. Do not do it yourself.',
      );
      await screen.getByRole('button', 'Send message').click();

      await screen.getByTestId('result-card').waitFor({ timeout: 60_000 });
      await expect(screen.getByTestId('handoff-card')).toContainText(/FAILED|Failed/i);
      await expect(screen.getByTestId('result-card')).toContainText(/Task failed/i);

      await browser.reload();
      await expect(screen.getByTestId('handoff-card')).toContainText(/FAILED|Failed/i);

      await screen.getByRole('button', { name: /^Research/ }).click();
      await expect(screen.getByText(/Model request failed/)).toBeVisible();
    } finally {
      server.close();
    }
  });
});
