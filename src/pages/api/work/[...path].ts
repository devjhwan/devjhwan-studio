import type { APIRoute } from 'astro';
import { env } from 'cloudflare:workers';
import { relay } from '../../../lib/work/relay';

// Rendered by the Worker on each request; every other page stays prerendered.
export const prerender = false;

export const ALL: APIRoute = ({ request }) =>
  relay(request, { token: env.MAO_READ_TOKEN, fetch, log: (message) => console.error(message) });
