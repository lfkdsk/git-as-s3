// Exercises the Hono app end-to-end with a fake Octokit so no network calls
// are made. Covers the high-value paths: GET/HEAD/PUT/DELETE/LIST/error XML.

const { setOctokit } = require('../../src/github/client');
const { invalidate: invalidateBranch } = require('../../src/github/branch');
const { invalidate: invalidateTree } = require('../../src/github/tree');
const { createApp } = require('../../src/app');

function makeFakeRepo(initial = {}) {
  // Flat map path -> { bytes: Buffer, sha: string }
  const files = new Map(
    Object.entries(initial).map(([k, v]) => [k, { bytes: Buffer.from(v), sha: `sha-${k}` }]),
  );
  let headCommit = 'commit-0';
  let headTree = 'tree-0';
  let commitCounter = 0;
  let treeCounter = 0;
  const blobs = new Map(); // sha -> base64 content

  return {
    files,
    rest: {
      users: {
        getAuthenticated: async () => ({ data: { login: 'tester' } }),
      },
      repos: {
        get: async () => ({ data: { default_branch: 'main' } }),
        getContent: async ({ path }) => {
          const entry = files.get(path);
          if (!entry) {
            const err = new Error('Not found');
            err.status = 404;
            throw err;
          }
          return {
            data: {
              type: 'file',
              path,
              sha: entry.sha,
              size: entry.bytes.length,
              encoding: 'base64',
              content: entry.bytes.toString('base64'),
              download_url: `https://example.invalid/${path}`,
            },
          };
        },
        createOrUpdateFileContents: async ({ path, content }) => {
          const bytes = Buffer.from(content, 'base64');
          const sha = `sha-${path}-${Math.random().toString(36).slice(2, 8)}`;
          files.set(path, { bytes, sha });
          return { data: { content: { sha } } };
        },
        deleteFile: async ({ path }) => {
          files.delete(path);
          return { data: {} };
        },
      },
      git: {
        getRef: async () => ({ data: { object: { sha: headCommit } } }),
        getCommit: async () => ({
          data: { tree: { sha: headTree }, committer: { date: '2024-01-01T00:00:00Z' } },
        }),
        getTree: async () => ({
          data: {
            tree: Array.from(files.entries()).map(([path, v]) => ({
              path, type: 'blob', sha: v.sha, size: v.bytes.length,
            })),
            truncated: false,
          },
        }),
        createBlob: async ({ content }) => {
          const sha = `blob-${++commitCounter}`;
          blobs.set(sha, content);
          return { data: { sha } };
        },
        createTree: async ({ tree }) => {
          for (const entry of tree) {
            if (entry.sha == null) {
              files.delete(entry.path);
            } else if (blobs.has(entry.sha)) {
              files.set(entry.path, {
                bytes: Buffer.from(blobs.get(entry.sha), 'base64'),
                sha: entry.sha,
              });
            } else {
              // Reuse existing blob (CopyObject within the same repo).
              const existing = [...files.values()].find((f) => f.sha === entry.sha);
              if (existing) {
                files.set(entry.path, { bytes: existing.bytes, sha: entry.sha });
              }
            }
          }
          headTree = `tree-${++treeCounter}`;
          return { data: { sha: headTree } };
        },
        createCommit: async () => {
          headCommit = `commit-${++commitCounter}`;
          return { data: { sha: headCommit } };
        },
        updateRef: async () => ({ data: {} }),
        getBlob: async ({ file_sha }) => ({
          data: { content: blobs.get(file_sha) || '', encoding: 'base64' },
        }),
      },
    },
  };
}

function setupRepo(init) {
  const fake = makeFakeRepo(init);
  setOctokit(fake);
  invalidateBranch('o', 'r');
  invalidateTree('o', 'r');
  return fake;
}

async function request(app, method, path, { body, headers } = {}) {
  const req = new Request(`http://localhost${path}`, {
    method,
    body: body ?? undefined,
    headers: headers || {},
  });
  return app.fetch(req);
}

let app;
beforeEach(() => { app = createApp(); });

describe('GET object', () => {
  test('returns bytes + ETag', async () => {
    setupRepo({ 'hello.txt': 'Hello World' });
    const res = await request(app, 'GET', '/s3/o.r/hello.txt');
    expect(res.status).toBe(200);
    expect(await res.text()).toBe('Hello World');
    expect(res.headers.get('etag')).toMatch(/^"sha-hello\.txt"$/);
  });

  test('missing key → 404 + S3 XML', async () => {
    setupRepo({});
    const res = await request(app, 'GET', '/s3/o.r/missing.txt');
    expect(res.status).toBe(404);
    expect(res.headers.get('content-type')).toMatch(/xml/);
    const xml = await res.text();
    expect(xml).toContain('<Code>NoSuchKey</Code>');
    expect(xml).toContain('<Key>missing.txt</Key>');
  });

  test('legacy owner@repo bucket', async () => {
    setupRepo({ 'a.bin': 'abc' });
    const res = await request(app, 'GET', '/s3/o@r/a.bin');
    expect(res.status).toBe(200);
    expect(await res.text()).toBe('abc');
  });

  test('Range request', async () => {
    setupRepo({ 'big.txt': 'abcdefghij' });
    const res = await request(app, 'GET', '/s3/o.r/big.txt', { headers: { range: 'bytes=2-5' } });
    expect(res.status).toBe(206);
    expect(await res.text()).toBe('cdef');
    expect(res.headers.get('content-range')).toBe('bytes 2-5/10');
  });

  test('If-None-Match matches → 304', async () => {
    setupRepo({ 'x.txt': 'hi' });
    const res = await request(app, 'GET', '/s3/o.r/x.txt', {
      headers: { 'if-none-match': '"sha-x.txt"' },
    });
    expect(res.status).toBe(304);
  });
});

describe('HEAD object', () => {
  test('returns headers, no body', async () => {
    setupRepo({ 'a.json': '{"k":1}' });
    const res = await request(app, 'HEAD', '/s3/o.r/a.json');
    expect(res.status).toBe(200);
    expect(res.headers.get('content-length')).toBe('7');
    expect(res.headers.get('etag')).toBe('"sha-a.json"');
  });
});

describe('PUT object', () => {
  test('small file via Contents API', async () => {
    const fake = setupRepo({});
    const res = await request(app, 'PUT', '/s3/o.r/up.txt', { body: 'payload' });
    expect(res.status).toBe(200);
    expect(fake.files.get('up.txt').bytes.toString()).toBe('payload');
  });

  test('large file via Git Data API', async () => {
    const fake = setupRepo({});
    const big = Buffer.alloc(2 * 1024 * 1024, 0x61); // 2 MiB of 'a'
    const res = await request(app, 'PUT', '/s3/o.r/large.bin', { body: big });
    expect(res.status).toBe(200);
    expect(fake.files.get('large.bin').bytes.length).toBe(big.length);
  });

  test('binary round-trip (no base64 corruption)', async () => {
    const fake = setupRepo({});
    const bin = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0xff]);
    const put = await request(app, 'PUT', '/s3/o.r/pic.png', { body: bin });
    expect(put.status).toBe(200);
    const get = await request(app, 'GET', '/s3/o.r/pic.png');
    const got = Buffer.from(await get.arrayBuffer());
    expect(got.equals(bin)).toBe(true);
  });

  test('CopyObject via x-amz-copy-source', async () => {
    const fake = setupRepo({ 'src.txt': 'original' });
    const res = await request(app, 'PUT', '/s3/o.r/dst.txt', {
      headers: { 'x-amz-copy-source': '/o.r/src.txt' },
    });
    expect(res.status).toBe(200);
    const xml = await res.text();
    expect(xml).toContain('<CopyObjectResult>');
    expect(fake.files.get('dst.txt').bytes.toString()).toBe('original');
  });
});

describe('DELETE object', () => {
  test('removes file', async () => {
    const fake = setupRepo({ 'gone.txt': 'bye' });
    const res = await request(app, 'DELETE', '/s3/o.r/gone.txt');
    expect(res.status).toBe(204);
    expect(fake.files.has('gone.txt')).toBe(false);
  });

  test('missing key is no-op 204', async () => {
    setupRepo({});
    const res = await request(app, 'DELETE', '/s3/o.r/never.txt');
    expect(res.status).toBe(204);
  });
});

describe('LIST', () => {
  test('v1 returns Contents', async () => {
    setupRepo({ 'a.txt': '1', 'b.txt': '22', 'sub/c.txt': '333' });
    const res = await request(app, 'GET', '/s3/o.r');
    expect(res.status).toBe(200);
    const xml = await res.text();
    expect(xml).toContain('<Key>a.txt</Key>');
    expect(xml).toContain('<Key>b.txt</Key>');
    expect(xml).toContain('<Key>sub/c.txt</Key>');
  });

  test('prefix + delimiter produces CommonPrefixes', async () => {
    setupRepo({ 'root.txt': '1', 'sub/a.txt': '2', 'sub/b.txt': '3', 'other/x.txt': '4' });
    const res = await request(app, 'GET', '/s3/o.r?prefix=&delimiter=/');
    const xml = await res.text();
    expect(xml).toContain('<Key>root.txt</Key>');
    expect(xml).toContain('<Prefix>sub/</Prefix>');
    expect(xml).toContain('<Prefix>other/</Prefix>');
    expect(xml).not.toContain('<Key>sub/a.txt</Key>');
  });

  test('v2 continuation token paginates', async () => {
    setupRepo({ 'a': 'x', 'b': 'x', 'c': 'x', 'd': 'x' });
    const r1 = await request(app, 'GET', '/s3/o.r?list-type=2&max-keys=2');
    const xml1 = await r1.text();
    expect(xml1).toContain('<IsTruncated>true</IsTruncated>');
    const match = xml1.match(/<NextContinuationToken>([^<]+)<\/NextContinuationToken>/);
    expect(match).toBeTruthy();
    const token = match[1];

    const r2 = await request(app, 'GET', `/s3/o.r?list-type=2&max-keys=2&continuation-token=${encodeURIComponent(token)}`);
    const xml2 = await r2.text();
    expect(xml2).toContain('<Key>c</Key>');
    expect(xml2).toContain('<Key>d</Key>');
    expect(xml2).toContain('<IsTruncated>false</IsTruncated>');
  });
});

describe('Multi-delete', () => {
  test('POST ?delete removes many files in one commit', async () => {
    const fake = setupRepo({ 'a.txt': '1', 'b.txt': '2', 'c.txt': '3' });
    const body = `<?xml version="1.0" encoding="UTF-8"?>
<Delete><Object><Key>a.txt</Key></Object><Object><Key>c.txt</Key></Object></Delete>`;
    const res = await request(app, 'POST', '/s3/o.r?delete', { body });
    expect(res.status).toBe(200);
    const xml = await res.text();
    expect(xml).toContain('<DeleteResult');
    expect(xml).toContain('<Key>a.txt</Key>');
    expect(xml).toContain('<Key>c.txt</Key>');
    expect(fake.files.has('a.txt')).toBe(false);
    expect(fake.files.has('b.txt')).toBe(true);
    expect(fake.files.has('c.txt')).toBe(false);
  });
});

describe('Invalid bucket', () => {
  test('returns 400 XML', async () => {
    setupRepo({});
    const res = await request(app, 'GET', '/s3/nosep/x');
    expect(res.status).toBe(400);
    const xml = await res.text();
    expect(xml).toContain('<Code>InvalidBucketName</Code>');
  });
});
