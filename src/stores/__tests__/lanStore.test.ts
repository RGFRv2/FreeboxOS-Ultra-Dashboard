import { afterEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { useLanStore } from '../lanStore.js';

const realFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = realFetch; });

test('rates the Freebox does not measure stay unknown, with the port of the device', async () => {
  const ports = [{ id: 3, name: 'Ethernet 3', speed: 2500, device_count: 2, rate_down: 40_000, rate_up: 500_000 }];
  const host = (id: string, rate_down: number | null, rate_up: number | null) => ({
    id, primary_name: id, active: true, reachable: true, switch_port: 3, rate_down, rate_up,
    // Counters of the whole box port: never the rates of this device
    access_point: { connectivity_type: 'ethernet', type: 'gateway', tx_rate: 40_000, rx_rate: 500_000 }
  });
  globalThis.fetch = async () => new Response(JSON.stringify({
    success: true, ports, result: [host('idle', 0, 0), host('shared', null, null)]
  }));

  await useLanStore.getState().fetchDevices();
  const state = useLanStore.getState();
  assert.deepEqual(state.ports, ports);
  assert.deepEqual(
    state.devices.map(d => [d.id, d.switchPort, d.rateDown, d.rateUp]),
    [['idle', 3, 0, 0], ['shared', 3, null, null]]
  );
});
