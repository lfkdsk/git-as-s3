const { XMLBuilder } = require('fast-xml-parser');

const builder = new XMLBuilder({
  ignoreAttributes: false,
  format: true,
  suppressEmptyNode: false,
});

const ERRORS = {
  NoSuchKey: { http: 404, message: 'The specified key does not exist.' },
  NoSuchBucket: { http: 404, message: 'The specified bucket does not exist.' },
  InvalidBucketName: { http: 400, message: 'The specified bucket is not valid.' },
  InvalidRequest: { http: 400, message: 'Invalid Request.' },
  AccessDenied: { http: 403, message: 'Access Denied.' },
  SlowDown: { http: 503, message: 'Please reduce your request rate.' },
  PreconditionFailed: { http: 412, message: 'At least one of the preconditions you specified did not hold.' },
  EntityTooLarge: { http: 413, message: 'Your proposed upload exceeds the maximum allowed object size.' },
  InternalError: { http: 500, message: 'We encountered an internal error. Please try again.' },
};

function s3ErrorXml({ code, message, key, resource, requestId }) {
  const spec = ERRORS[code] || ERRORS.InternalError;
  const obj = {
    '?xml': { '@_version': '1.0', '@_encoding': 'UTF-8' },
    Error: {
      Code: code,
      Message: message || spec.message,
      ...(key ? { Key: key } : {}),
      ...(resource ? { Resource: resource } : {}),
      RequestId: requestId || 'git-as-s3',
    },
  };
  return builder.build(obj);
}

// Translates Octokit/fetch errors and manually-tagged errors into S3 codes.
function mapError(err) {
  if (err && err.code && ERRORS[err.code]) {
    return { code: err.code, status: ERRORS[err.code].http, message: err.message };
  }
  const status = err?.status || err?.response?.status;
  if (status === 404) return { code: 'NoSuchKey', status: 404 };
  if (status === 401) return { code: 'AccessDenied', status: 403 };
  if (status === 403) {
    // Rate limit?
    const msg = err?.message || '';
    if (/rate limit/i.test(msg) || /secondary rate/i.test(msg)) {
      return { code: 'SlowDown', status: 503 };
    }
    return { code: 'AccessDenied', status: 403 };
  }
  if (status === 422) return { code: 'PreconditionFailed', status: 412 };
  if (status === 413) return { code: 'EntityTooLarge', status: 413 };
  return { code: 'InternalError', status: 500, message: err?.message };
}

function sendError(c, err, { key, resource } = {}) {
  const { code, status, message } = mapError(err);
  const xml = s3ErrorXml({ code, message, key, resource });
  c.header('Content-Type', 'application/xml');
  return c.body(xml, status);
}

module.exports = { ERRORS, s3ErrorXml, mapError, sendError };
