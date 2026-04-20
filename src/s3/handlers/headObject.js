const mime = require('mime-types');
const { parseBucket } = require('../bucket');
const { getFileMeta } = require('../../github/contents');
const { quoteEtag } = require('../etag');
const { sendError } = require('../errors');

async function headObject(c) {
  const key = c.req.param('key');
  try {
    const { owner, repo } = parseBucket(c.req.param('bucket'));
    const meta = await getFileMeta(owner, repo, key);

    const contentType = mime.lookup(key) || 'application/octet-stream';
    c.header('Content-Type', contentType);
    c.header('Content-Length', String(meta.size || 0));
    c.header('ETag', quoteEtag(meta.sha));
    c.header('Accept-Ranges', 'bytes');
    return c.body(null, 200);
  } catch (err) {
    return sendError(c, err, { key });
  }
}

module.exports = { headObject };
