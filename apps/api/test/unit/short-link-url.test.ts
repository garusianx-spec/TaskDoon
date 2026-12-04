import { describe, expect, it } from 'vitest';
import { normalizeShortLinkUrl } from '@taskin/contracts';

describe('short link URL validation', () => {
  it('normalizes HTTP(S) URLs and preserves queries and fragments', () => {
    expect(normalizeShortLinkUrl(' HTTPS://Example.test/راهنما?q=one%20two#here ')).toBe(
      'https://example.test/%D8%B1%D8%A7%D9%87%D9%86%D9%85%D8%A7?q=one%20two#here',
    );
    expect(normalizeShortLinkUrl('http://example.test')).toBe('http://example.test/');
  });

  it.each([
    '/relative',
    '//example.test',
    'data:text/html,test',
    'https://user:pass@example.test',
    'https://example.test/a b',
    'https://example.test/\\foo',
    'https://',
    `https://example.test/${'س'.repeat(400)}`,
  ])('rejects an invalid or oversized destination', (url) => {
    expect(normalizeShortLinkUrl(url)).toBeNull();
  });
});
