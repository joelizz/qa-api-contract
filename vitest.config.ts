import { resolve } from 'node:path';
import { defineConfig } from 'vitest/config';
import { appDir } from './scripts/app-dir.mjs';

// Pact reports anonymous usage to its maintainers unless this is set.
const env = { PACT_DO_NOT_TRACK: 'true' };

export default defineConfig({
  test: {
    projects: [
      { test: { name: 'schema', include: ['tests/schema/**/*.test.ts'] } },
      {
        // The Pact consumer is the real HTTP client of the web page, not a copy of it.
        resolve: { alias: { '@web/api': resolve(appDir, 'web/src/api.ts') } },
        test: { name: 'pact-consumer', include: ['tests/pact/consumer.test.ts'], env },
      },
      {
        test: {
          name: 'pact-provider',
          include: ['tests/pact/provider.test.ts'],
          testTimeout: 60_000,
          env,
        },
      },
    ],
  },
});
