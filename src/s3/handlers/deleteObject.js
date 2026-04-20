const { parseBucket } = require('../bucket');
const { deleteFile } = require('../../github/contents');
const { invalidate: invalidateTree } = require('../../github/tree');
const { sendError } = require('../errors');

async function deleteObject(c) {
  const key = c.req.param('key');
  try {
    const { owner, repo } = parseBucket(c.req.param('bucket'));
    try {
      await deleteFile(owner, repo, key);
    } catch (err) {
      // Deleting a non-existent key is a no-op in S3.
      if (err.status !== 404) throw err;
    }
    invalidateTree(owner, repo);
    return c.body(null, 204);
  } catch (err) {
    return sendError(c, err, { key });
  }
}

module.exports = { deleteObject };
