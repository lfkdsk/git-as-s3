const { parseBucket } = require('../../src/s3/bucket');

describe('parseBucket', () => {
  test('parses owner.repo', () => {
    expect(parseBucket('lfkdsk.git-as-s3')).toEqual({ owner: 'lfkdsk', repo: 'git-as-s3' });
  });

  test('parses legacy owner@repo', () => {
    expect(parseBucket('lfkdsk@git-as-s3')).toEqual({ owner: 'lfkdsk', repo: 'git-as-s3' });
  });

  test('handles repos with dots', () => {
    expect(parseBucket('alice.my.repo.name')).toEqual({ owner: 'alice', repo: 'my.repo.name' });
  });

  test('rejects empty bucket', () => {
    expect(() => parseBucket('')).toThrow();
  });

  test('rejects missing separator', () => {
    expect(() => parseBucket('noseparator')).toThrow();
  });

  test('rejects trailing separator', () => {
    expect(() => parseBucket('owner.')).toThrow();
    expect(() => parseBucket('owner@')).toThrow();
  });

  test('rejects leading separator', () => {
    expect(() => parseBucket('.repo')).toThrow();
  });
});
