const { parseBucket } = require('../bucket');
const { getFileMeta, putFileSmall } = require('../../github/contents');
const { putFileLarge, copyBlob } = require('../../github/gitdata');
const { invalidate: invalidateTree } = require('../../github/tree');
const { quoteEtag, unquoteEtag } = require('../etag');
const { sendError } = require('../errors');
const config = require('../../config');

function parseCopySource(header) {
  // "/bucket/key" or "bucket/key"
  const trimmed = header.replace(/^\//, '');
  const slash = trimmed.indexOf('/');
  if (slash <= 0) return null;
  return {
    bucket: decodeURIComponent(trimmed.slice(0, slash)),
    key: decodeURIComponent(trimmed.slice(slash + 1)),
  };
}

async function putObject(c) {
  const key = c.req.param('key');
  try {
    const { owner, repo } = parseBucket(c.req.param('bucket'));

    const copySource = c.req.header('x-amz-copy-source');
    if (copySource) {
      const parsed = parseCopySource(copySource);
      if (!parsed) {
        const err = new Error('Invalid x-amz-copy-source');
        err.code = 'InvalidRequest';
        throw err;
      }
      const src = parseBucket(parsed.bucket);
      const srcMeta = await getFileMeta(src.owner, src.repo, parsed.key);
      await copyBlob({
        srcOwner: src.owner, srcRepo: src.repo, srcSha: srcMeta.sha,
        dstOwner: owner, dstRepo: repo, dstPath: key,
        message: `Copy ${parsed.bucket}/${parsed.key} -> ${key}`,
      });
      invalidateTree(owner, repo);
      c.header('Content-Type', 'application/xml');
      const lastModified = new Date().toISOString();
      const etag = quoteEtag(srcMeta.sha);
      return c.body(
        `<?xml version="1.0" encoding="UTF-8"?>\n<CopyObjectResult><LastModified>${lastModified}</LastModified><ETag>${etag}</ETag></CopyObjectResult>`,
        200,
      );
    }

    const body = Buffer.from(await c.req.arrayBuffer());

    if (body.length > config.maxObjectSize) {
      const err = new Error(`Object exceeds max size ${config.maxObjectSize}`);
      err.code = 'EntityTooLarge';
      throw err;
    }

    let resultSha;

    if (body.length <= config.contentsApiLimit) {
      let existingSha;
      try {
        const meta = await getFileMeta(owner, repo, key);
        existingSha = meta.sha;
      } catch (err) {
        if (err.status !== 404) throw err;
      }
      const result = await putFileSmall(owner, repo, key, body, { sha: existingSha });
      resultSha = result.content.sha;
    } else {
      resultSha = await putFileLarge(owner, repo, key, body);
    }

    invalidateTree(owner, repo);
    c.header('ETag', quoteEtag(resultSha));
    return c.body(null, 200);
  } catch (err) {
    return sendError(c, err, { key });
  }
}

module.exports = { putObject };
