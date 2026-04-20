const { quoteEtag, unquoteEtag } = require('../../src/s3/etag');

describe('etag', () => {
  test('quotes bare sha', () => {
    expect(quoteEtag('abc123')).toBe('"abc123"');
  });

  test('does not double quote', () => {
    expect(quoteEtag('"abc123"')).toBe('"abc123"');
  });

  test('unquotes', () => {
    expect(unquoteEtag('"abc123"')).toBe('abc123');
    expect(unquoteEtag('abc123')).toBe('abc123');
  });

  test('empty input', () => {
    expect(quoteEtag('')).toBe('""');
    expect(unquoteEtag('')).toBe('');
  });
});
