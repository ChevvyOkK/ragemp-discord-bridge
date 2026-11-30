import { defineConfig } from 'vitest/config';

// Against real MariaDB and RabbitMQ (docker compose locally, service containers in CI).
export default defineConfig({
  test: {
    include: ['tests/integration/**/*.test.ts'],
    environment: 'node',
    globalSetup: ['tests/integration/global-setup.ts'],
    fileParallelism: false,
    testTimeout: 30000,
  },
});
