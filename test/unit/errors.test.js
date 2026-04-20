const { mapError } = require('../../src/s3/errors');

describe('mapError', () => {
  test('404 → NoSuchKey', () => {
    expect(mapError({ status: 404 })).toMatchObject({ code: 'NoSuchKey', status: 404 });
  });
  test('401 → AccessDenied', () => {
    expect(mapError({ status: 401 })).toMatchObject({ code: 'AccessDenied', status: 403 });
  });
  test('403 rate limit → SlowDown', () => {
    expect(mapError({ status: 403, message: 'API rate limit exceeded' }))
      .toMatchObject({ code: 'SlowDown', status: 503 });
  });
  test('403 plain → AccessDenied', () => {
    expect(mapError({ status: 403, message: 'forbidden' }))
      .toMatchObject({ code: 'AccessDenied', status: 403 });
  });
  test('422 → PreconditionFailed', () => {
    expect(mapError({ status: 422 })).toMatchObject({ code: 'PreconditionFailed', status: 412 });
  });
  test('tagged code wins', () => {
    expect(mapError({ code: 'EntityTooLarge', status: 500 }))
      .toMatchObject({ code: 'EntityTooLarge', status: 413 });
  });
  test('unknown → InternalError', () => {
    expect(mapError({ status: 500 })).toMatchObject({ code: 'InternalError', status: 500 });
  });
});
