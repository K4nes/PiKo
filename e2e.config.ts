import type { E2EConfig } from 'e2e';
import { web } from '@e2e-dev/web';

try {
  process.loadEnvFile('.env');
} catch {
  // CI supplies its own environment.
}

const appUrl = process.env.APP_URL ?? 'http://127.0.0.1:5173';
const appCommand = {
  executable: 'npm',
  args: ['run', 'dev:e2e'],
  reuseExisting: false,
  startupTimeout: 120_000,
  log: '.e2e/logs/app.log',
};

export default {
  workers: 1,
  retries: 0,
  targets: [{
    engine: web(),
    app: {
      url: appUrl,
      // An explicit APP_URL points at an app managed elsewhere (Docker Compose, CI).
      ...(process.env.APP_URL ? {} : { command: appCommand }),
    },
  }],
} satisfies E2EConfig;
