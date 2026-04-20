const { parseBucket } = require('../bucket');
const { listAll } = require('../../github/tree');
const { quoteEtag } = require('../etag');
const { buildListBucketResult } = require('../xml');
const { sendError } = require('../errors');

function encodeToken(key) {
  return Buffer.from(key, 'utf8').toString('base64');
}
function decodeToken(token) {
  try { return Buffer.from(token, 'base64').toString('utf8'); } catch { return ''; }
}

// Implements both ListObjects (v1) and ListObjectsV2.
async function listObjects(c) {
  const bucketName = c.req.param('bucket');
  try {
    const { owner, repo } = parseBucket(bucketName);

    const url = new URL(c.req.url);
    const qp = url.searchParams;
    const v2 = qp.get('list-type') === '2';

    const prefix = qp.get('prefix') || '';
    const delimiter = qp.get('delimiter') || '';
    const encodingType = qp.get('encoding-type') || '';
    const maxKeys = Math.min(Number(qp.get('max-keys') || 1000), 1000);

    let startKey = '';
    if (v2) {
      const token = qp.get('continuation-token');
      if (token) startKey = decodeToken(token);
      else if (qp.get('start-after')) startKey = qp.get('start-after');
    } else {
      startKey = qp.get('marker') || '';
    }

    const { files, truncated, pushedAt } = await listAll(owner, repo);

    let filtered = files.filter((f) => !prefix || f.key.startsWith(prefix));
    if (startKey) {
      filtered = filtered.filter((f) => f.key > startKey);
    }
    filtered.sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));

    const contents = [];
    const commonPrefixesSet = new Set();

    for (const f of filtered) {
      if (delimiter) {
        const rest = f.key.slice(prefix.length);
        const idx = rest.indexOf(delimiter);
        if (idx !== -1) {
          const cp = prefix + rest.slice(0, idx + delimiter.length);
          commonPrefixesSet.add(cp);
          continue;
        }
      }
      contents.push(f);
    }

    const commonPrefixes = Array.from(commonPrefixesSet).sort();

    // Paginate: contents + commonPrefixes combined, capped at maxKeys.
    // Contents count toward KeyCount; CommonPrefixes also do in v2.
    const allItems = [
      ...contents.map((f) => ({ type: 'file', value: f })),
      ...commonPrefixes.map((p) => ({ type: 'prefix', value: p })),
    ];
    const page = allItems.slice(0, maxKeys);
    const isTruncated = allItems.length > maxKeys;
    const nextItem = isTruncated ? allItems[maxKeys] : null;

    const pageContents = page.filter((i) => i.type === 'file').map((i) => {
      const f = i.value;
      const key = encodingType === 'url' ? encodeURIComponent(f.key) : f.key;
      return {
        key,
        size: f.size,
        etag: quoteEtag(f.sha),
        lastModified: pushedAt || new Date(0).toISOString(),
      };
    });
    const pagePrefixes = page.filter((i) => i.type === 'prefix').map((i) =>
      encodingType === 'url' ? encodeURIComponent(i.value) : i.value,
    );

    let nextMarker, nextContinuationToken;
    if (isTruncated) {
      const last = page[page.length - 1];
      const lastKey = last?.type === 'file' ? last.value.key : last?.value;
      if (!v2) nextMarker = lastKey;
      else nextContinuationToken = encodeToken(lastKey || '');
    }

    const xml = buildListBucketResult({
      bucket: bucketName,
      prefix,
      delimiter,
      maxKeys,
      isTruncated: isTruncated || truncated,
      contents: pageContents,
      commonPrefixes: pagePrefixes,
      v2,
      continuationToken: v2 ? qp.get('continuation-token') || '' : undefined,
      nextContinuationToken,
      startAfter: v2 ? qp.get('start-after') || undefined : undefined,
      marker: !v2 ? qp.get('marker') || '' : undefined,
      nextMarker,
      keyCount: v2 ? page.length : undefined,
    });

    c.header('Content-Type', 'application/xml');
    return c.body(xml, 200);
  } catch (err) {
    return sendError(c, err);
  }
}

module.exports = { listObjects };
