const { buildListBucketResult, buildDeleteResult, parseDeleteRequest } = require('../../src/s3/xml');
const { s3ErrorXml } = require('../../src/s3/errors');

describe('xml builders', () => {
  test('ListBucketResult v1 contains Marker, no ContinuationToken', () => {
    const xml = buildListBucketResult({
      bucket: 'o.r',
      prefix: '',
      delimiter: '',
      maxKeys: 1000,
      isTruncated: false,
      contents: [
        { key: 'a.txt', size: 3, etag: '"s1"', lastModified: '2024-01-01T00:00:00Z' },
      ],
      commonPrefixes: [],
      marker: '',
    });
    expect(xml).toContain('<ListBucketResult');
    expect(xml).toContain('<Key>a.txt</Key>');
    expect(xml).toContain('<Marker>');
    expect(xml).not.toContain('<ContinuationToken>');
  });

  test('ListBucketResult v2 contains ContinuationToken + KeyCount', () => {
    const xml = buildListBucketResult({
      bucket: 'o.r',
      prefix: 'p/',
      delimiter: '/',
      maxKeys: 2,
      isTruncated: true,
      contents: [],
      commonPrefixes: ['p/a/', 'p/b/'],
      v2: true,
      continuationToken: '',
      nextContinuationToken: 'abc',
      keyCount: 2,
    });
    expect(xml).toContain('<ContinuationToken>');
    expect(xml).toContain('<NextContinuationToken>abc</NextContinuationToken>');
    expect(xml).toContain('<KeyCount>2</KeyCount>');
    expect(xml).toContain('<Prefix>p/a/</Prefix>');
  });

  test('DeleteResult roundtrip', () => {
    const xml = buildDeleteResult({
      deleted: [{ key: 'a' }, { key: 'b' }],
      errors: [{ key: 'c', code: 'AccessDenied', message: 'nope' }],
    });
    expect(xml).toContain('<Deleted>');
    expect(xml).toContain('<Key>a</Key>');
    expect(xml).toContain('<Error>');
    expect(xml).toContain('<Code>AccessDenied</Code>');
  });

  test('parseDeleteRequest', () => {
    const body = `<?xml version="1.0" encoding="UTF-8"?>
<Delete><Object><Key>a.txt</Key></Object><Object><Key>b.txt</Key></Object><Quiet>true</Quiet></Delete>`;
    const parsed = parseDeleteRequest(body);
    expect(parsed.quiet).toBe(true);
    expect(parsed.objects.map((o) => o.key)).toEqual(['a.txt', 'b.txt']);
  });

  test('s3ErrorXml', () => {
    const xml = s3ErrorXml({ code: 'NoSuchKey', key: 'missing.txt' });
    expect(xml).toContain('<Code>NoSuchKey</Code>');
    expect(xml).toContain('<Key>missing.txt</Key>');
  });
});
