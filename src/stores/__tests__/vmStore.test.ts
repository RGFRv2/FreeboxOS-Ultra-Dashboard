import { afterEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { useVmStore } from '../vmStore.js';

const realFetch = globalThis.fetch;

function answer(body: unknown): void {
  globalThis.fetch = async () => new Response(JSON.stringify(body));
}

describe('vmStore availability', () => {
  afterEach(() => {
    globalThis.fetch = realFetch;
  });

  it('becomes available again once the VM API recovers', async () => {
    answer({ success: false, error: { code: 'ERROR', message: 'Indisponible' } });
    await useVmStore.getState().fetchVms();
    assert.equal(useVmStore.getState().isUnavailable, true);

    answer({ success: true, result: [] });
    await useVmStore.getState().fetchVms();
    assert.equal(useVmStore.getState().isUnavailable, false);
  });

  it('stays available when an action fails', async () => {
    answer({ success: true, result: [] });
    await useVmStore.getState().fetchVms();

    answer({ success: false, error: { code: 'ERROR', message: 'Refusé' } });
    const created = await useVmStore.getState().createVm({ name: 'vm', os: 'debian', memory: 512, vcpus: 1 });
    assert.equal(created, false);
    assert.equal(useVmStore.getState().error, 'Refusé');
    assert.equal(useVmStore.getState().isUnavailable, false);
  });
});
