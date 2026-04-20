const config = require('./config');
const logger = require('./util/logger');
const { createApp } = require('./app');

const app = createApp();

// Vercel detects an exported handler. Local/Node runtime spins up a server.
if (require.main === module || process.env.NODE_ENV !== 'production' || !process.env.VERCEL) {
  const { serve } = require('@hono/node-server');
  serve({ fetch: app.fetch, port: config.port }, (info) => {
    logger.info({ port: info.port }, 'git-as-s3 listening');
  });
}

module.exports = app;
module.exports.fetch = app.fetch;
