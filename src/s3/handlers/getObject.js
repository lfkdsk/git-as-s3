const mime = require('mime-types');
const { parseBucket } = require('../bucket');
const { getFileBytes } = require('../../github/contents');
const { quoteEtag } = require('../etag');
const { sendError } = require('../errors');

async function getObject(c) {
  const key = c.req.param('key');
  try {
    const { owner, repo } = parseBucket(c.req.param('bucket'));
    const { meta, bytes } = await getFileBytes(owner, repo, key);

    const etag = quoteEtag(meta.sha);
    const ifNoneMatch = c.req.header('if-none-match');
    if (ifNoneMatch && ifNoneMatch.replace(/^"|"$/g, '') === meta.sha) {
      c.header('ETag', etag);
      return c.body(null, 304);
    }

    const contentType = mime.lookup(key) || 'application/octet-stream';
    c.header('Content-Type', contentType);
    c.header('Content-Length', String(bytes.length));
    c.header('ETag', etag);
    c.header('Accept-Ranges', 'bytes');

    const range = c.req.header('range');
    const rangeMatch = range && range.match(/^bytes=(\d*)-(\d*)$/);
    if (rangeMatch) {
      const [, startStr, endStr] = rangeMatch;
      let start, end;
      if (startStr === '') {
        // Suffix: last N bytes.
        const n = Number(endStr);
        start = Math.max(0, bytes.length - n);
        end = bytes.length - 1;
      } else {
        start = Number(startStr);
        end = endStr === '' ? bytes.length - 1 : Math.min(Number(endStr), bytes.length - 1);
      }
      if (start > end || start >= bytes.length) {
        c.header('Content-Range', `bytes */${bytes.length}`);
        return c.body(null, 416);
      }
      const slice = bytes.subarray(start, end + 1);
      c.header('Content-Range', `bytes ${start}-${end}/${bytes.length}`);
      c.header('Content-Length', String(slice.length));
      return c.body(slice, 206);
    }

    return c.body(bytes, 200);
  } catch (err) {
    return sendError(c, err, { key });
  }
}

module.exports = { getObject };
