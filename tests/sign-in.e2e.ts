import { test } from '@e2e-dev/web';
import { credentials, expect } from 'e2e';

test.describe('sign in', () => {
  test('the owner reaches the lead chat', async ({ app, agent, screen }) => {
    const owner = credentials.user('owner');

    await app.open('/');
    await agent.act('fill the Password field with {password} and press Enter', {
      params: { password: owner.password },
    });

    await expect(screen.getByLabel('Message')).toBeVisible();
  });
});
