import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  nextRegistrationStep,
  MAX_REGISTRATION_POLL_FAILURES,
  REGISTRATION_POLL_INTERVAL_MS,
  REGISTRATION_RETRY_DELAY_MS,
} from '../registrationPolling.js';

describe('nextRegistrationStep', () => {
  it('keeps polling while the box waits for the user', () => {
    assert.deepEqual(nextRegistrationStep('pending', 0), {
      action: 'poll', delayMs: REGISTRATION_POLL_INTERVAL_MS, failures: 0,
    });
  });

  it('keeps polling after a transient failed check (502 page from the box)', () => {
    assert.deepEqual(nextRegistrationStep(null, 0), {
      action: 'poll', delayMs: REGISTRATION_RETRY_DELAY_MS, failures: 1,
    });
  });

  it('resets the failure count once the box answers again', () => {
    const step = nextRegistrationStep('pending', MAX_REGISTRATION_POLL_FAILURES - 1);
    assert.equal(step.action, 'poll');
    assert.equal(step.action === 'poll' && step.failures, 0);
  });

  it('sees the grant after failures', () => {
    let failures = 0;
    for (let i = 0; i < 5; i++) {
      const step = nextRegistrationStep(null, failures);
      assert.equal(step.action, 'poll');
      if (step.action === 'poll') failures = step.failures;
    }
    assert.deepEqual(nextRegistrationStep('granted', failures), { action: 'granted' });
  });

  it('gives up after too many consecutive failures', () => {
    const step = nextRegistrationStep(null, MAX_REGISTRATION_POLL_FAILURES - 1);
    assert.equal(step.action, 'stop');
  });

  it('stops on denied, timeout and unknown', () => {
    for (const status of ['denied', 'timeout', 'unknown'] as const) {
      assert.equal(nextRegistrationStep(status, 0).action, 'stop', status);
    }
  });
});
