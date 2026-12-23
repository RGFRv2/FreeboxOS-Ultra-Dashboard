import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { SharedLoad } from '../sharedLoad.js';

/** Loads that the test completes by hand, in the order they were started */
function manualLoads() {
  const started: Array<{ resolve: (value: string) => void; reject: (error: Error) => void }> = [];
  const load = () => new Promise<string>((resolve, reject) => { started.push({ resolve, reject }); });
  return { started, load };
}

describe('SharedLoad', () => {
  it('shares a running load, however long it takes', async () => {
    const { started, load } = manualLoads();
    const shared = new SharedLoad(load, 100);
    const answers = [shared.get('box', 0), shared.get('box', 5_000)];
    assert.equal(started.length, 1);
    started[0].resolve('a');
    assert.deepEqual(await Promise.all(answers), ['a', 'a']);
  });

  it('reuses a result until maxAgeMs after the start of its load', async () => {
    const { started, load } = manualLoads();
    const shared = new SharedLoad(load, 100);
    const first = shared.get('box', 0);
    started[0].resolve('a');
    await first;
    assert.equal(await shared.get('box', 99), 'a');
    assert.equal(started.length, 1);
    shared.get('box', 100);
    assert.equal(started.length, 2);
  });

  it('starts again after an error or a refused result', async () => {
    const { started, load } = manualLoads();
    const shared = new SharedLoad(load, 100, result => result !== 'refused');
    const failed = shared.get('box', 0);
    started[0].reject(new Error('down'));
    await assert.rejects(failed, /down/);
    const refused = shared.get('box', 1);
    started[1].resolve('refused');
    assert.equal(await refused, 'refused');
    shared.get('box', 2);
    assert.equal(started.length, 3);
  });

  it('never mixes keys, even when an older load ends last', async () => {
    const { started, load } = manualLoads();
    const shared = new SharedLoad(load, 100, result => result !== 'refused');
    const old = shared.get('old', 0);
    const recent = shared.get('new', 1);
    started[1].resolve('new result');
    started[0].resolve('refused');
    assert.deepEqual(await Promise.all([old, recent]), ['refused', 'new result']);
    assert.equal(await shared.get('new', 2), 'new result');
    assert.equal(started.length, 2);
  });
});
