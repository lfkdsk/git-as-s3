// GitHub usernames use [A-Za-z0-9-], so a `.` is unambiguous between
// owner and repo. We also accept the legacy `@` separator.

function parseBucket(bucket) {
  if (!bucket || typeof bucket !== 'string') {
    throw invalid();
  }
  let sep = -1;
  if (bucket.includes('@')) {
    sep = bucket.indexOf('@');
  } else if (bucket.includes('.')) {
    sep = bucket.indexOf('.');
  }
  if (sep <= 0 || sep === bucket.length - 1) throw invalid();
  const owner = bucket.slice(0, sep);
  const repo = bucket.slice(sep + 1);
  if (!owner || !repo) throw invalid();
  return { owner, repo };
}

function invalid() {
  const err = new Error('Invalid bucket format. Expected owner.repo or owner@repo');
  err.code = 'InvalidBucketName';
  err.status = 400;
  return err;
}

module.exports = { parseBucket };
