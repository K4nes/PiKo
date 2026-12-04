import './setup';
import { test } from '@e2e-dev/web';
import { expect } from 'e2e';
import { useMockProvider } from './mock-provider';

useMockProvider();

const baseUrl = process.env.APP_URL ?? 'http://127.0.0.1:5173';

async function state() {
  return (await (await fetch(`${baseUrl}/api/state`)).json()) as {
    agents: { id: string; name: string }[];
    tasks: { id: string; rootTaskId: string; recipientAgentId: string; status: string; instruction: string }[];
    entries: { id: string; kind: string; data: Record<string, unknown> }[];
  };
}

async function createAgent(screen: any, name: string, purpose: string) {
  await screen.getByRole('button', { name: /New agent/ }).click();
  await screen.getByLabel('Name').fill(name);
  await screen.getByLabel('Purpose').fill(purpose);
  await screen.getByRole('button', 'Create agent').click();
  await screen.getByRole('dialog').waitFor({ state: 'hidden' });
  await screen.getByRole('button', { name: new RegExp(`^${name}`) }).waitFor();
}

async function waitFor(predicate: () => Promise<boolean>, timeout = 45_000) {
  const started = Date.now();
  while (Date.now() - started < timeout) {
    if (await predicate()) return;
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
  throw new Error('condition did not become true');
}

test.describe('chains', () => {
  test('runs a task across two hops and keeps the chain after reload', async ({ app, screen, browser }) => {
    await app.open('/');
    await screen.getByLabel('Message Pi').waitFor();
    await createAgent(screen, 'Research', 'Finds sources');
    await createAgent(screen, 'Inbox', 'Drafts replies');
    await screen.getByRole('button', { name: /^Pi Idle/ }).click();

    await screen.getByLabel('Message Pi').fill(
      'Use the handoff tool to give Research this task: Hand off this task to Inbox with the instruction to reply with exactly CHAIN-OK. Do not do it yourself.',
    );
    await screen.getByRole('button', 'Send message').click();
    await screen.getByTestId('chain-bar').waitFor();

    await waitFor(async () => {
      const current = await state();
      const inbox = current.agents.find((agent) => agent.name === 'Inbox');
      return current.tasks.some((task) => task.recipientAgentId === inbox?.id);
    });

    const current = await state();
    const research = current.agents.find((agent) => agent.name === 'Research');
    const inbox = current.agents.find((agent) => agent.name === 'Inbox');
    const chainTasks = current.tasks.filter((task) => task.recipientAgentId === research?.id || task.recipientAgentId === inbox?.id);
    expect(chainTasks.length).toBeGreaterThanOrEqual(2);
    expect(chainTasks.every((task) => task.rootTaskId === chainTasks[0]!.rootTaskId)).toBe(true);

    await screen.getByRole('button', { name: 'Open Inbox thread' }).click();
    await expect(screen.getByTestId('task-message')).toBeVisible();
    await screen.getByRole('button', { name: /^Research Idle/ }).click();
    await expect(screen.getByTestId('task-message')).toBeVisible();

    await browser.reload();
    await screen.getByRole('button', { name: /^Pi Idle/ }).click();
    await screen.getByTestId('chain-bar').waitFor();
  });

  test('refuses a handoff back to an agent that already received the task', async ({ app, screen }) => {
    await app.open('/');
    await screen.getByLabel('Message Pi').waitFor();
    await createAgent(screen, 'Reviewer', 'Reviews work');
    await screen.getByRole('button', { name: /^Pi Idle/ }).click();

    await screen.getByLabel('Message Pi').fill(
      'Use the handoff tool to give Reviewer this task: Try to hand this task back to Pi. Report the handoff error. Do not do it yourself.',
    );
    await screen.getByRole('button', 'Send message').click();

    await waitFor(async () => {
      const current = await state();
      const reviewer = current.agents.find((agent) => agent.name === 'Reviewer');
      return current.tasks.some((task) => task.recipientAgentId === reviewer?.id && task.status === 'done');
    });

    await screen.getByRole('button', { name: 'Open Reviewer thread' }).click();
    await screen.getByRole('button', { name: /step/ }).first().click();
    await expect(screen.getByTestId('tool-card').filter({ hasText: /already received/ })).toBeVisible();
  });

  test('stops a running chain', async ({ app, screen }) => {
    await app.open('/');
    await screen.getByLabel('Message Pi').waitFor();
    await createAgent(screen, 'Writer', 'Writes guides');
    await screen.getByRole('button', { name: /^Pi Idle/ }).click();

    await screen.getByLabel('Message Pi').fill(
      'Use the handoff tool to give Writer this task: Write a detailed 1200-word guide to ryokan etiquette. Do not do it yourself.',
    );
    await screen.getByRole('button', 'Send message').click();
    await screen.getByTestId('chain-bar').waitFor();
    await screen.getByRole('button', { name: 'Stop chain' }).click();

    await screen.getByText('Chain stopped').waitFor({ timeout: 60_000 });
  });

  test('renders the chain bar at a phone width', async ({ app, browser, screen }) => {
    await browser.setViewport({ width: 320, height: 800 });
    await app.open('/');
    await screen.getByRole('button', 'Agents').click();
    await screen.getByRole('button', { name: /New agent/ }).click();
    await screen.getByLabel('Name').fill('PhoneAgent');
    await screen.getByLabel('Purpose').fill('Finds sources');
    await screen.getByRole('button', 'Create agent').click();
    await screen.getByRole('dialog').waitFor({ state: 'hidden' });
    await screen.getByRole('button', 'Agents').click();
    await screen.getByRole('button', { name: /^Pi Idle/ }).click();
    await screen.getByLabel('Message Pi').fill(
      'Use the handoff tool to give PhoneAgent this task: Reply with exactly PHONE-OK. Do not do it yourself.',
    );
    await screen.getByRole('button', 'Send message').click();
    await screen.getByTestId('chain-bar').waitFor();

    const width = await browser.evaluate(() => ({
      viewport: window.innerWidth,
      content: document.documentElement.scrollWidth,
    }));

    expect(width.content).toBeLessThanOrEqual(width.viewport);
  });
});
