if (process.env.NODE_ENV !== 'production') {
  try { require('dotenv').config(); } catch (_) {}
}

const config = {
  port: Number(process.env.PORT || 3000),
  githubToken: process.env.TOKEN_GITHUB || process.env.GITHUB_TOKEN || '',
  authToken: process.env.AUTH_TOKEN || '',
  // Files smaller than this go through the Contents API; larger ones use
  // the Git Data API (blob + tree + commit).
  contentsApiLimit: 1024 * 1024,
  // Cap for a single GitHub blob upload. Hard limit from GitHub is 100 MiB.
  maxObjectSize: 100 * 1024 * 1024,
  // Cache TTL for default-branch lookups.
  branchCacheTtlMs: 5 * 60 * 1000,
  // Cache TTL for recursive tree listings.
  treeCacheTtlMs: 30 * 1000,
  // Retries for ref-update conflicts (422) on concurrent PUT/DELETE.
  refRetryAttempts: 5,
};

module.exports = config;
