const { getOctokit } = require('./client');
const { getDefaultBranch } = require('./branch');

async function getFileMeta(owner, repo, path) {
  const branch = await getDefaultBranch(owner, repo);
  const { data } = await getOctokit().rest.repos.getContent({
    owner, repo, path, ref: branch,
  });
  if (Array.isArray(data)) {
    const err = new Error('Path is a directory');
    err.status = 400;
    throw err;
  }
  return data;
}

// Fetch raw bytes for a file. Uses inline base64 when present; otherwise
// downloads from the raw URL (binary-safe, does NOT base64-decode).
async function getFileBytes(owner, repo, path) {
  const meta = await getFileMeta(owner, repo, path);

  if (meta.content && meta.encoding === 'base64') {
    // GitHub wraps at 60 columns; Buffer.from handles whitespace fine.
    const buf = Buffer.from(meta.content, 'base64');
    if (buf.length > 0) return { meta, bytes: buf };
  }

  if (!meta.download_url) {
    const err = new Error('Content unavailable');
    err.status = 404;
    throw err;
  }
  const res = await fetch(meta.download_url);
  if (!res.ok) {
    const err = new Error(`download_url fetch failed: ${res.status}`);
    err.status = res.status;
    throw err;
  }
  const bytes = Buffer.from(await res.arrayBuffer());
  return { meta, bytes };
}

async function putFileSmall(owner, repo, path, bytes, { branch, sha, message } = {}) {
  const targetBranch = branch || (await getDefaultBranch(owner, repo));
  const { data } = await getOctokit().rest.repos.createOrUpdateFileContents({
    owner,
    repo,
    path,
    branch: targetBranch,
    message: message || `Put ${path}`,
    content: bytes.toString('base64'),
    sha,
  });
  return data;
}

async function deleteFile(owner, repo, path, { branch, sha, message } = {}) {
  const targetBranch = branch || (await getDefaultBranch(owner, repo));
  let targetSha = sha;
  if (!targetSha) {
    const meta = await getFileMeta(owner, repo, path);
    targetSha = meta.sha;
  }
  const { data } = await getOctokit().rest.repos.deleteFile({
    owner,
    repo,
    path,
    branch: targetBranch,
    message: message || `Delete ${path}`,
    sha: targetSha,
  });
  return data;
}

module.exports = { getFileMeta, getFileBytes, putFileSmall, deleteFile };
