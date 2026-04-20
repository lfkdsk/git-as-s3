const { getOctokit } = require('./client');
const { getDefaultBranch } = require('./branch');
const config = require('../config');

function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }

async function createBlob(owner, repo, bytes) {
  const { data } = await getOctokit().rest.git.createBlob({
    owner, repo,
    content: bytes.toString('base64'),
    encoding: 'base64',
  });
  return data.sha;
}

async function getRef(owner, repo, branch) {
  const { data } = await getOctokit().rest.git.getRef({
    owner, repo, ref: `heads/${branch}`,
  });
  return data.object.sha;
}

async function getCommit(owner, repo, sha) {
  const { data } = await getOctokit().rest.git.getCommit({ owner, repo, commit_sha: sha });
  return data;
}

// Commits a set of {path, sha|null} entries (null sha = delete) onto the
// branch tip. Retries on ref update conflicts.
async function commitChanges({
  owner, repo, branch, changes, message,
}) {
  const targetBranch = branch || (await getDefaultBranch(owner, repo));
  let lastErr;
  for (let attempt = 0; attempt < config.refRetryAttempts; attempt++) {
    try {
      const parentSha = await getRef(owner, repo, targetBranch);
      const parentCommit = await getCommit(owner, repo, parentSha);

      const tree = changes.map(({ path, sha }) =>
        sha
          ? { path, mode: '100644', type: 'blob', sha }
          : { path, mode: '100644', type: 'blob', sha: null }
      );

      const { data: newTree } = await getOctokit().rest.git.createTree({
        owner, repo,
        base_tree: parentCommit.tree.sha,
        tree,
      });

      const { data: newCommit } = await getOctokit().rest.git.createCommit({
        owner, repo,
        message: message || 'git-as-s3 update',
        tree: newTree.sha,
        parents: [parentSha],
      });

      await getOctokit().rest.git.updateRef({
        owner, repo,
        ref: `heads/${targetBranch}`,
        sha: newCommit.sha,
        force: false,
      });

      return { commitSha: newCommit.sha, treeSha: newTree.sha };
    } catch (err) {
      lastErr = err;
      // Ref update conflict (422) → another writer advanced the branch.
      const conflict = err.status === 422 || err.status === 409;
      if (!conflict) throw err;
      await sleep(100 * (2 ** attempt));
    }
  }
  throw lastErr;
}

// Put a single file via Git Data API. Returns the new blob SHA.
async function putFileLarge(owner, repo, path, bytes, { branch, message } = {}) {
  const blobSha = await createBlob(owner, repo, bytes);
  await commitChanges({
    owner, repo, branch,
    changes: [{ path, sha: blobSha }],
    message: message || `Put ${path}`,
  });
  return blobSha;
}

// Copy a blob SHA to a new path in the same (or another) repo without
// transferring bytes. If cross-repo, we fall back to fetching bytes.
async function copyBlob({
  srcOwner, srcRepo, srcSha,
  dstOwner, dstRepo, dstPath, branch, message,
}) {
  let blobSha = srcSha;
  if (srcOwner !== dstOwner || srcRepo !== dstRepo) {
    // Different repos can't share blob SHAs; fetch and re-upload.
    const { data } = await getOctokit().rest.git.getBlob({
      owner: srcOwner, repo: srcRepo, file_sha: srcSha,
    });
    const bytes = Buffer.from(data.content, data.encoding || 'base64');
    blobSha = await createBlob(dstOwner, dstRepo, bytes);
  }
  await commitChanges({
    owner: dstOwner, repo: dstRepo, branch,
    changes: [{ path: dstPath, sha: blobSha }],
    message: message || `Copy to ${dstPath}`,
  });
  return blobSha;
}

module.exports = { createBlob, commitChanges, putFileLarge, copyBlob };
