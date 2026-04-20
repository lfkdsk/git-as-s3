// End-to-end S3 compatibility test using the AWS SDK v3 against a running
// instance of git-as-s3. Requires:
//   - env TOKEN_GITHUB (a PAT with repo scope)
//   - env COMPAT_BUCKET  (e.g. "lfkdsk.git-as-s3-test"; repo must already exist)
//   - env COMPAT_URL    (default http://localhost:3000/s3/)
// If COMPAT_BUCKET is not set, the tests are skipped.

const crypto = require('crypto');
const {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  ListObjectsCommand,
  ListObjectsV2Command,
  DeleteObjectCommand,
  DeleteObjectsCommand,
  CopyObjectCommand,
} = require('@aws-sdk/client-s3');

const BUCKET = process.env.COMPAT_BUCKET;
const ENDPOINT = process.env.COMPAT_URL || 'http://localhost:3000/s3/';

const describeMaybe = BUCKET ? describe : describe.skip;

describeMaybe('S3 compatibility (live)', () => {
  const s3 = new S3Client({
    endpoint: ENDPOINT,
    forcePathStyle: true,
    region: 'us-east-1',
    credentials: { accessKeyId: 'dummy', secretAccessKey: 'dummy' },
  });

  const prefix = `compat-${Date.now()}/`;
  const key = (name) => `${prefix}${name}`;

  jest.setTimeout(120_000);

  afterAll(async () => {
    // best-effort cleanup
    try {
      const { Contents } = await s3.send(new ListObjectsV2Command({ Bucket: BUCKET, Prefix: prefix }));
      for (const o of Contents || []) {
        await s3.send(new DeleteObjectCommand({ Bucket: BUCKET, Key: o.Key }));
      }
    } catch (_) {}
  });

  test('small file round-trip', async () => {
    const body = 'Hello compat';
    await s3.send(new PutObjectCommand({ Bucket: BUCKET, Key: key('hello.txt'), Body: body }));
    const { Body } = await s3.send(new GetObjectCommand({ Bucket: BUCKET, Key: key('hello.txt') }));
    expect(await Body.transformToString()).toBe(body);
  });

  test('head returns content-length and etag', async () => {
    const out = await s3.send(new HeadObjectCommand({ Bucket: BUCKET, Key: key('hello.txt') }));
    expect(out.ContentLength).toBeGreaterThan(0);
    expect(out.ETag).toBeTruthy();
  });

  test('binary png-like bytes round-trip byte-for-byte', async () => {
    const bin = Buffer.concat([
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      crypto.randomBytes(512),
    ]);
    await s3.send(new PutObjectCommand({ Bucket: BUCKET, Key: key('pic.png'), Body: bin }));
    const { Body } = await s3.send(new GetObjectCommand({ Bucket: BUCKET, Key: key('pic.png') }));
    const got = Buffer.from(await Body.transformToByteArray());
    expect(got.equals(bin)).toBe(true);
  });

  test('large (2 MiB) round-trip via Git Data API', async () => {
    const bytes = crypto.randomBytes(2 * 1024 * 1024);
    await s3.send(new PutObjectCommand({ Bucket: BUCKET, Key: key('large.bin'), Body: bytes }));
    const { Body } = await s3.send(new GetObjectCommand({ Bucket: BUCKET, Key: key('large.bin') }));
    const got = Buffer.from(await Body.transformToByteArray());
    expect(got.length).toBe(bytes.length);
    expect(crypto.createHash('sha256').update(got).digest('hex'))
      .toBe(crypto.createHash('sha256').update(bytes).digest('hex'));
  });

  test('list with prefix/delimiter', async () => {
    await Promise.all([
      s3.send(new PutObjectCommand({ Bucket: BUCKET, Key: key('sub/a.txt'), Body: 'a' })),
      s3.send(new PutObjectCommand({ Bucket: BUCKET, Key: key('sub/b.txt'), Body: 'b' })),
    ]);
    const out = await s3.send(new ListObjectsV2Command({
      Bucket: BUCKET, Prefix: prefix, Delimiter: '/',
    }));
    const cp = (out.CommonPrefixes || []).map((p) => p.Prefix);
    expect(cp).toContain(`${prefix}sub/`);
  });

  test('copy object', async () => {
    await s3.send(new CopyObjectCommand({
      Bucket: BUCKET, Key: key('copied.txt'),
      CopySource: `/${BUCKET}/${encodeURIComponent(key('hello.txt'))}`,
    }));
    const { Body } = await s3.send(new GetObjectCommand({ Bucket: BUCKET, Key: key('copied.txt') }));
    expect(await Body.transformToString()).toBe('Hello compat');
  });

  test('multi-delete', async () => {
    const res = await s3.send(new DeleteObjectsCommand({
      Bucket: BUCKET,
      Delete: { Objects: [{ Key: key('sub/a.txt') }, { Key: key('sub/b.txt') }] },
    }));
    expect(res.Deleted?.length).toBeGreaterThanOrEqual(2);
  });

  test('NoSuchKey 404', async () => {
    await expect(
      s3.send(new GetObjectCommand({ Bucket: BUCKET, Key: key('missing.txt') })),
    ).rejects.toMatchObject({ name: 'NoSuchKey' });
  });
});
