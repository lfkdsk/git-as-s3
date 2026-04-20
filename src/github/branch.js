const { getOctokit } = require('./client');
const config = require('../config');

const cache = new Map();

function cacheKey(owner, repo) {
  return `${owner}/${repo}`;
}

async function getDefaultBranch(owner, repo) {
  const key = cacheKey(owner, repo);
  const entry = cache.get(key);
  if (entry && entry.expires > Date.now()) {
    return entry.value;
  }
  const { data } = await getOctokit().rest.repos.get({ owner, repo });
  const value = data.default_branch;
  cache.set(key, { value, expires: Date.now() + config.branchCacheTtlMs });
  return value;
}

function invalidate(owner, repo) {
  cache.delete(cacheKey(owner, repo));
}

module.exports = { getDefaultBranch, invalidate };
