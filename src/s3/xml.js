const { XMLBuilder, XMLParser } = require('fast-xml-parser');

const builder = new XMLBuilder({
  ignoreAttributes: false,
  format: true,
  suppressEmptyNode: false,
});

const parser = new XMLParser({
  ignoreAttributes: false,
  isArray: (name) => name === 'Object' || name === 'Contents' || name === 'CommonPrefixes',
});

function buildListBucketResult({
  bucket, prefix, delimiter, maxKeys, isTruncated,
  contents, commonPrefixes, marker, nextMarker,
  // v2 fields
  v2, continuationToken, nextContinuationToken, startAfter, keyCount,
}) {
  const obj = {
    '?xml': { '@_version': '1.0', '@_encoding': 'UTF-8' },
    ListBucketResult: {
      '@_xmlns': 'http://s3.amazonaws.com/doc/2006-03-01/',
      Name: bucket,
      Prefix: prefix || '',
      ...(v2
        ? {
            ContinuationToken: continuationToken || '',
            ...(startAfter ? { StartAfter: startAfter } : {}),
          }
        : { Marker: marker || '' }),
      MaxKeys: maxKeys,
      ...(delimiter ? { Delimiter: delimiter } : {}),
      IsTruncated: Boolean(isTruncated),
      ...(v2
        ? {
            KeyCount: keyCount ?? contents.length,
            ...(nextContinuationToken ? { NextContinuationToken: nextContinuationToken } : {}),
          }
        : (isTruncated && nextMarker ? { NextMarker: nextMarker } : {})),
      Contents: contents.map((c) => ({
        Key: c.key,
        LastModified: c.lastModified,
        ETag: c.etag,
        Size: c.size,
        StorageClass: 'STANDARD',
      })),
      ...(commonPrefixes && commonPrefixes.length
        ? { CommonPrefixes: commonPrefixes.map((p) => ({ Prefix: p })) }
        : {}),
    },
  };
  return builder.build(obj);
}

function buildDeleteResult({ deleted, errors }) {
  const obj = {
    '?xml': { '@_version': '1.0', '@_encoding': 'UTF-8' },
    DeleteResult: {
      '@_xmlns': 'http://s3.amazonaws.com/doc/2006-03-01/',
      Deleted: (deleted || []).map((d) => ({
        Key: d.key,
        ...(d.versionId ? { VersionId: d.versionId } : {}),
      })),
      Error: (errors || []).map((e) => ({
        Key: e.key,
        Code: e.code,
        Message: e.message,
      })),
    },
  };
  return builder.build(obj);
}

function parseDeleteRequest(xml) {
  const data = parser.parse(xml || '');
  const del = data.Delete || {};
  const objects = del.Object || [];
  return {
    quiet: del.Quiet === true || del.Quiet === 'true',
    objects: objects.map((o) => ({ key: o.Key })),
  };
}

module.exports = { buildListBucketResult, buildDeleteResult, parseDeleteRequest };
