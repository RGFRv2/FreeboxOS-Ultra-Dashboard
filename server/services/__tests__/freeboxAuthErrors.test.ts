import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { freeboxAuthError } from '../freeboxAuthErrors.js';

describe('freeboxAuthError', () => {
  it('turns a pending app into an actionable 409 instead of a 500', () => {
    const error = freeboxAuthError('pending_token', "En attente d'autorisation par l'utilisateur", 'Login failed');
    assert.equal(error.statusCode, 409);
    assert.equal(error.code, 'PENDING_TOKEN');
    assert.match(error.message, /Se connecter/);
  });

  it('keeps "invalid_token" in the message so the reset button shows', () => {
    const error = freeboxAuthError('invalid_token', 'x', 'Login failed');
    assert.equal(error.statusCode, 401);
    assert.match(error.message, /invalid_token/);
  });

  it('marks transient failures as retryable and exposed', () => {
    for (const code of ['request_failed', 'invalid_response']) {
      const error = freeboxAuthError(code, 'API returned non-JSON response (502)', 'x');
      assert.equal(error.statusCode, 503, code);
      assert.equal(error.code, 'FREEBOX_UNAVAILABLE');
      assert.equal(error.expose, true);
    }
  });

  it('keeps unknown failures as masked 500s', () => {
    const error = freeboxAuthError(undefined, undefined, 'Login failed');
    assert.equal(error.statusCode, 500);
    assert.equal(error.expose, undefined);
    assert.equal(error.message, 'Login failed');
  });
});
