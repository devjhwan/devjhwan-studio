// Worker settings read by the Astro Cloudflare adapter and by `cf deploy`.
// The adapter adds the entrypoint and the static-assets binding itself.
// Account id and API token are never stored here: the deploy workflow passes
// them as CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN.
import { defineConfig } from 'cf/config';

export default defineConfig({
  worker: {
    name: 'devjhwan-studio',
    compatibilityDate: '2026-12-10',
  },
});
