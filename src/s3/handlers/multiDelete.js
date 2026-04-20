const { parseBucket } = require('../bucket');
const { commitChanges } = require('../../github/gitdata');
const { getFileMeta } = require('../../github/contents');
const { invalidate: invalidateTree } = require('../../github/tree');
const { buildDeleteResult, parseDeleteRequest } = require('../xml');
const { sendError, mapError } = require('../errors');

async function multiDelete(c) {
  try {
    const { owner, repo } = parseBucket(c.req.param('bucket'));
    const bodyBuf = Buffer.from(await c.req.arrayBuffer());
    const body = bodyBuf.toString('utf8');
    const { objects, quiet } = parseDeleteRequest(body);

    const deleted = [];
    const errors = [];
    const changes = [];

    // Verify every key exists (to produce per-key error vs. blanket delete).
    for (const { key } of objects) {
      try {
        await getFileMeta(owner, repo, key);
        changes.push({ path: key, sha: null });
        deleted.push({ key });
      } catch (err) {
        const { code, message } = mapError(err);
        if (code === 'NoSuchKey') {
          // S3 returns success for missing keys; include in Deleted.
          deleted.push({ key });
        } else {
          errors.push({ key, code, message: message || err.message });
        }
      }
    }

    if (changes.length > 0) {
      try {
        await commitChanges({
          owner, repo, changes,
          message: `Multi-delete ${changes.length} object(s)`,
        });
        invalidateTree(owner, repo);
      } catch (err) {
        const { code, message } = mapError(err);
        // Mark all attempted as failed.
        const failedKeys = new Set(changes.map((c) => c.path));
        for (let i = deleted.length - 1; i >= 0; i--) {
          if (failedKeys.has(deleted[i].key)) {
            errors.push({ key: deleted[i].key, code, message: message || err.message });
            deleted.splice(i, 1);
          }
        }
      }
    }

    const xml = buildDeleteResult({
      deleted: quiet ? [] : deleted,
      errors,
    });
    c.header('Content-Type', 'application/xml');
    return c.body(xml, 200);
  } catch (err) {
    return sendError(c, err);
  }
}

module.exports = { multiDelete };
