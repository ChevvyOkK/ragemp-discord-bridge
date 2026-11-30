import { configDefaults, defineConfig } from 'vitest/config';

// Unit tests: no database, no broker, no Discord.
export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts'],
    exclude: [...configDefaults.exclude, 'tests/integration/**'],
    environment: 'node',
  },
});
