import './setup';
import { test } from '@e2e-dev/web';
import { expect } from 'e2e';
import { useMockProvider } from './mock-provider';

useMockProvider();

const baseUrl = process.env.APP_URL ?? 'http://127.0.0.1:5173';

test.describe('lead creates agents', () => {
  test('creates a Research agent from an explicit request', async ({ app, screen, browser }) => {
    await app.open('/');
    await screen.getByLabel('Message Pi').waitFor();

    await screen.getByLabel('Message Pi').fill('Create a new agent named Research for travel planning.');
    await screen.getByRole('button', 'Send message').click();

    await screen.getByRole('button', { name: /^Research/ }).waitFor();
    await screen.getByRole('button', { name: /step/ }).first().click();
    await expect(screen.getByTestId('tool-card').first()).toContainText('create_agent');
    await screen.getByRole('button', { name: /^Research/ }).click();
    await expect(screen.getByText('Start with Research')).toBeVisible();

    await browser.reload();
    await screen.getByRole('button', { name: /^Research/ }).waitFor();

    const state = (await (await fetch(`${baseUrl}/api/state`)).json()) as {
      agents: { name: string; lead: boolean; avatar: string; faceShape: string; faceColor: string; eyeColor: string; skin: string | null }[];
    };
    const lead = state.agents.find((agent) => agent.lead)!;
    const created = state.agents.find((agent) => agent.name === 'Research')!;
    const style = (agent: typeof lead) => [agent.avatar, agent.faceShape, agent.faceColor, agent.eyeColor, agent.skin].join('|');
    expect(style(created)).not.toBe(style(lead));
  });

  test('does not create an agent from an ordinary chat', async ({ app, screen }) => {
    const before = (await (await fetch(`${baseUrl}/api/state`)).json()) as { agents: unknown[] };
    await app.open('/');
    await screen.getByLabel('Message Pi').waitFor();

    await screen.getByLabel('Message Pi').fill('What is a good name for a research agent? Reply in one short sentence.');
    await screen.getByRole('button', 'Send message').click();
    await screen.getByTestId('assistant-bubble').last().waitFor();

    const after = (await (await fetch(`${baseUrl}/api/state`)).json()) as { agents: unknown[] };
    expect(after.agents.length).toBe(before.agents.length);
  });
});
