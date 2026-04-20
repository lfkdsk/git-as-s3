// S3 ETags are always quoted. We surface the GitHub blob SHA as the ETag
// because it is a stable content-addressable identifier.
function quoteEtag(sha) {
  if (!sha) return '""';
  const bare = sha.replace(/^"|"$/g, '');
  return `"${bare}"`;
}

function unquoteEtag(etag) {
  if (!etag) return '';
  return etag.replace(/^"|"$/g, '');
}

module.exports = { quoteEtag, unquoteEtag };
