import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { AuxBackoff } from '../auxBackoff.js';

describe('AuxBackoff', () => {
  it('pauses briefly after one failure, doubles up to the cap, and resets on success', () => {
    const b = new AuxBackoff(10_000, 40_000);
    assert.equal(b.canTry(0), true);

    b.fail(0);
    assert.equal(b.canTry(9_999), false);
    assert.equal(b.canTry(10_000), true);

    b.fail(10_000); // 20 s
    assert.equal(b.canTry(29_999), false);
    b.fail(30_000); // 40 s
    b.fail(70_000); // capped at 40 s
    assert.equal(b.canTry(109_999), false);
    assert.equal(b.canTry(110_000), true);

    b.succeed();
    assert.equal(b.canTry(110_000), true);
    b.fail(110_000);
    assert.equal(b.canTry(120_000), true);
  });
});
