import { test } from '@e2e-dev/web';

const baseUrl = process.env.APP_URL ?? 'http://127.0.0.1:5173';

test.beforeEach(async () => {
  const response = await fetch(`${baseUrl}/api/test/reset`, { method: 'POST' });
  if (!response.ok) throw new Error(`Test reset failed: ${response.status}`);
});
