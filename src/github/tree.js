const { getOctokit } = require('./client');
const { getDefaultBranch } = require('./branch');
const config = require('../config');

const cache = new Map();

function cacheKey(owner, repo) {
  return `${owner}/${repo}`;
}

function invalidate(owner, repo) {
  cache.delete(cacheKey(owner, repo));
}

async function listAll(owner, repo) {
  const key = cacheKey(owner, repo);
  const entry = cache.get(key);
  if (entry && entry.expires > Date.now()) return entry.value;

  const branch = await getDefaultBranch(owner, repo);
  const { data: refData } = await getOctokit().rest.git.getRef({
    owner, repo, ref: `heads/${branch}`,
  });
  const commitSha = refData.object.sha;

  const { data: commit } = await getOctokit().rest.git.getCommit({
    owner, repo, commit_sha: commitSha,
  });
  const treeSha = commit.tree.sha;

  const { data: tree } = await getOctokit().rest.git.getTree({
    owner, repo, tree_sha: treeSha, recursive: '1',
  });

  const files = tree.tree
    .filter((e) => e.type === 'blob')
    .map((e) => ({
      key: e.path,
      sha: e.sha,
      size: e.size || 0,
    }));

  const value = {
    files,
    truncated: Boolean(tree.truncated),
    pushedAt: commit.committer?.date || null,
  };
  cache.set(key, { value, expires: Date.now() + config.treeCacheTtlMs });
  return value;
}

module.exports = { listAll, invalidate };
