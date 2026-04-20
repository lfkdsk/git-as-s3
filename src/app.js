const { Hono } = require('hono');
const config = require('./config');
const logger = require('./util/logger');
const s3Router = require('./s3/router');

function createApp() {
  const app = new Hono();

  app.use('*', async (c, next) => {
    const start = Date.now();
    await next();
    logger.info({
      method: c.req.method,
      path: new URL(c.req.url).pathname,
      status: c.res.status,
      ms: Date.now() - start,
    }, 'request');
  });

  // Optional Bearer auth.
  if (config.authToken) {
    app.use('/s3/*', async (c, next) => {
      const auth = c.req.header('authorization') || '';
      const token = auth.replace(/^Bearer\s+/i, '');
      if (token !== config.authToken) {
        c.header('Content-Type', 'application/xml');
        return c.body(
          '<?xml version="1.0" encoding="UTF-8"?>\n<Error><Code>AccessDenied</Code><Message>Access Denied</Message></Error>',
          403,
        );
      }
      await next();
    });
  }

  app.get('/', (c) =>
    c.json({ service: 'git-as-s3', version: '2.0.0', token: config.githubToken ? 'defined' : 'undefined' }),
  );

  app.get('/health', async (c) => {
    try {
      const { getOctokit } = require('./github/client');
      await getOctokit().rest.users.getAuthenticated();
      return c.json({ status: 'healthy', github: 'connected' });
    } catch (err) {
      return c.json({ status: 'healthy', github: 'disconnected', error: err.message });
    }
  });

  app.route('/s3', s3Router);

  app.onError((err, c) => {
    logger.error({ err: err.message, stack: err.stack }, 'unhandled');
    return c.json({ error: 'Internal Server Error', message: err.message }, 500);
  });

  return app;
}

module.exports = { createApp };
