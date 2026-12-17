import { describe, expect, it } from 'vitest';
import config from './cloudflare.config';

describe('cloudflare.config', () => {
  it('names the staging Worker in mode staging', () => {
    expect(config({ mode: 'staging', isPreview: false }).worker.name).toBe('devjhwan-studio-staging');
  });

  it.each(['production', undefined])('names the production Worker in mode %s', (mode) => {
    expect(config({ mode, isPreview: false }).worker.name).toBe('devjhwan-studio');
  });
});
