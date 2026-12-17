// The Worker bindings this site reads, as `import { env } from 'cloudflare:workers'` sees them.
declare module 'cloudflare:workers' {
  export const env: {
    /** Read-scope MAO token for the /api/work relay; a Worker secret set by the deploy workflow. */
    MAO_READ_TOKEN?: string;
  };
}
