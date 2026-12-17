// @ts-check
import { defineConfig } from 'astro/config';
import react from '@astrojs/react';
import cloudflare from '@astrojs/cloudflare';

// Pages are prerendered to static HTML by default. The Cloudflare adapter is in
// place so individual pages can opt into on-demand (Worker) rendering later.
export default defineConfig({
  output: 'static',
  adapter: cloudflare(),
  integrations: [react()],
});
