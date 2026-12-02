import type { E2EConfig } from 'e2e';
import { web } from '@e2e-dev/web';
import { createOpenAICompatible } from '@ai-sdk/openai-compatible';

try {
  process.loadEnvFile('.env');
} catch {
  // CI supplies E2E_USER_OWNER_PASSWORD instead.
}

const magpie = createOpenAICompatible({
  name: 'magpie',
  baseURL: process.env.E2E_MODEL_BASE_URL ?? 'http://127.0.0.1:3425/v1',
  apiKey: process.env.MAGPIE_API_KEY ?? 'local',
});

export default {
  workers: 1,
  agents: {
    default: {
      model: magpie('river/deepseek-ai/DeepSeek-V4.1-Flash-1017'),
      system: 'You are a thorough QA agent. Verify every outcome.',
    },
  },
  credentials: {
    owner: { username: 'owner', password: () => process.env.APP_PASSWORD ?? process.env.E2E_USER_OWNER_PASSWORD ?? '' },
  },
  targets: [{
    engine: web(),
    app: {
      url: process.env.APP_URL ?? 'http://127.0.0.1:3000',
      command: {
        executable: 'npm',
        args: ['start'],
        reuseExisting: true,
        startupTimeout: 120_000,
        log: '.e2e/logs/app.log',
      },
    },
  }],
} satisfies E2EConfig;
