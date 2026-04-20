const { Hono } = require('hono');
const { getObject } = require('./handlers/getObject');
const { headObject } = require('./handlers/headObject');
const { putObject } = require('./handlers/putObject');
const { deleteObject } = require('./handlers/deleteObject');
const { listObjects } = require('./handlers/listObjects');
const { multiDelete } = require('./handlers/multiDelete');

const router = new Hono();

// List objects in a bucket (with or without trailing slash).
router.get('/:bucket', listObjects);
router.get('/:bucket/', listObjects);

// Multi-object delete: POST /bucket?delete
router.post('/:bucket', async (c) => {
  const url = new URL(c.req.url);
  if (url.searchParams.has('delete')) return multiDelete(c);
  return c.body(null, 405);
});

router.get('/:bucket/:key{.+}', getObject);
router.on('HEAD', '/:bucket/:key{.+}', headObject);
router.put('/:bucket/:key{.+}', putObject);
router.delete('/:bucket/:key{.+}', deleteObject);

module.exports = router;
