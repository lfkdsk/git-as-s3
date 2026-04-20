<p align="center">
  <img src="logo.webp" width=200px height=200px alt="git-as-s3" />
</p>

# Git-as-S3

An S3-compatible API proxy for GitHub repositories — treat any repo as an S3 bucket.

## What's new in v2

- Rewritten on **Hono** (runs on Node, Vercel, and Cloudflare Workers).
- **Git Data API** path for files >1 MiB (up to 100 MiB per blob), atomic with conflict retry.
- Full S3 protocol surface:
  - `GET` / `HEAD` / `PUT` / `DELETE` object
  - `ListObjects` and `ListObjectsV2` with `prefix` / `delimiter` / `max-keys` / `continuation-token` / `marker` / `start-after`
  - `CopyObject` via `x-amz-copy-source` (reuses blob SHAs when possible, no byte shuffle)
  - `DeleteObjects` (POST `?delete`, aggregated into a single commit)
- Proper S3 XML error responses (`NoSuchKey`, `AccessDenied`, `SlowDown`, `PreconditionFailed`…)
- Default branch auto-detection (no more `main`-hardcoding).
- Binary-safe: the v1 bug where `download_url` bytes were re-decoded as base64 is fixed.

## Bucket naming

Bucket names use `owner.repo` (GitHub usernames never contain `.`, so this is unambiguous):

```
s3://lfkdsk.git-as-s3-test/
```

The legacy `owner@repo` form is still accepted for backward compatibility.

## Install & run

```bash
git clone https://github.com/lfkdsk/git-as-s3.git
cd git-as-s3
npm install
cp .env .env.local   # edit TOKEN_GITHUB
npm start
```

Env vars:

| Variable | Purpose |
|---|---|
| `TOKEN_GITHUB` | GitHub PAT with `repo` scope |
| `PORT` | Listen port (default `3000`) |
| `AUTH_TOKEN` | Optional Bearer token required on `/s3/*` |
| `LOG_LEVEL` | `pino` log level (default `info`) |

## AWS SDK example

```javascript
import { S3Client, PutObjectCommand, GetObjectCommand } from '@aws-sdk/client-s3';

const s3 = new S3Client({
  endpoint: 'http://localhost:3000/s3/',
  forcePathStyle: true,
  region: 'us-east-1',
  credentials: { accessKeyId: 'dummy', secretAccessKey: 'dummy' },
});

await s3.send(new PutObjectCommand({
  Bucket: 'lfkdsk.git-as-s3-test',
  Key: 'hello.txt',
  Body: 'Hello World',
}));

const out = await s3.send(new GetObjectCommand({
  Bucket: 'lfkdsk.git-as-s3-test',
  Key: 'hello.txt',
}));
console.log(await out.Body.transformToString());
```

## Tests

```bash
npm run test:unit     # pure unit tests, no network
npm run test:compat   # end-to-end via AWS SDK, needs TOKEN_GITHUB + a real repo
```

Set `COMPAT_BUCKET=owner.repo` before running compat tests to choose a target repo.

## Notes

- **No AWS SigV4 validation.** Deploy behind a trusted network or set `AUTH_TOKEN` for a simple Bearer gate.
- Operations commit to the repo's default branch. Each PUT/DELETE is one commit.
- Rate limits and 100 MiB blob ceilings are GitHub's, not ours.

## License

MIT
