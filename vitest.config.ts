import { defineConfig } from 'vitest/config';

// Kept apart from the Astro config so tests do not start the Cloudflare Worker runtime.
export default defineConfig({
  test: {
    include: ['src/**/*.test.{ts,tsx}', 'cloudflare.config.test.ts'],
  },
});
