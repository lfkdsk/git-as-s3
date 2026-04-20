const { Octokit } = require('@octokit/rest');
const config = require('../config');

let singleton = null;

function getOctokit() {
  if (!singleton) {
    singleton = new Octokit({
      auth: config.githubToken || undefined,
      userAgent: 'git-as-s3/2.0',
    });
  }
  return singleton;
}

// For tests: swap in a mock or reset between tests.
function setOctokit(instance) {
  singleton = instance;
}

module.exports = { getOctokit, setOctokit };
