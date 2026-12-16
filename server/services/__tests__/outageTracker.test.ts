import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  INITIAL_TRACKER_STATE,
  observeOutageSample,
  type OutageEvent,
  type OutageSample,
  type TrackerState,
  parseOutageHistory,
  pruneEvents
} from '../outageTracker.js';

const MIN = 60_000;
const T0 = Date.UTC(2026, 11, 1, 12, 0, 0);

function run(samples: OutageSample[], start: TrackerState = INITIAL_TRACKER_STATE) {
  let state = start;
  const events: OutageEvent[] = [];
  for (const s of samples) {
    const r = observeOutageSample(state, s);
    state = r.state;
    events.push(...r.events);
  }
  return { state, events };
}

/** The box booted at bootAt and is sampled at now */
const ok = (now: number, bootAt: number, wanUp: boolean | null = true): OutageSample => ({
  now,
  reachable: true,
  uptimeSec: Math.floor((now - bootAt) / 1000),
  wanUp
});
const down = (now: number): OutageSample => ({ now, reachable: false });

describe('observeOutageSample', () => {
  it('records nothing while the box keeps running', () => {
    const boot = T0 - 5 * 24 * 3600_000;
    const { events, state } = run([ok(T0, boot), ok(T0 + MIN, boot), ok(T0 + 2 * MIN, boot)]);
    assert.deepEqual(events, []);
    assert.equal(state.lastOkAt, T0 + 2 * MIN);
  });

  it('detects a restart from the boot time, with the last contact before it', () => {
    const boot1 = T0 - 3600_000;
    const boot2 = T0 + 10 * MIN;
    const { events } = run([
      ok(T0, boot1),
      down(T0 + MIN),
      down(T0 + 2 * MIN),
      ok(T0 + 13 * MIN, boot2)
    ]);
    assert.deepEqual(events, [
      { kind: 'box_reboot', at: T0 + 13 * MIN, bootAt: boot2, lastSeenAt: T0 }
    ]);
  });

  it('detects a restart that happened while the dashboard itself was down', () => {
    // Same power cut: no failed sample in between, only a later boot time
    const boot1 = T0 - 3600_000;
    const { state } = run([ok(T0, boot1)]);
    const { events } = run([ok(T0 + 40 * MIN, T0 + 30 * MIN)], state);
    assert.equal(events.length, 1);
    assert.equal(events[0].kind, 'box_reboot');
  });

  it('ignores boot time jitter from latency and uptime rounding', () => {
    const boot = T0 - 3600_000;
    const { events } = run([ok(T0, boot), { now: T0 + MIN, reachable: true, uptimeSec: 3660 + 30, wanUp: true }]);
    assert.deepEqual(events, []);
  });

  it('records an unreachable period only after two missed samples', () => {
    const boot = T0 - 3600_000;
    const once = run([ok(T0, boot), down(T0 + MIN), ok(T0 + 2 * MIN, boot)]);
    assert.deepEqual(once.events, []);

    const twice = run([ok(T0, boot), down(T0 + MIN), down(T0 + 2 * MIN), ok(T0 + 3 * MIN, boot)]);
    assert.deepEqual(twice.events, [{ kind: 'box_unreachable', from: T0, to: T0 + 3 * MIN }]);
  });

  it('records an internet outage from the first down sample to the first up one', () => {
    const boot = T0 - 3600_000;
    const { events, state } = run([
      ok(T0, boot, true),
      ok(T0 + MIN, boot, false),
      ok(T0 + 2 * MIN, boot, false),
      ok(T0 + 3 * MIN, boot, null), // status unavailable: keep waiting
      ok(T0 + 4 * MIN, boot, true)
    ]);
    assert.deepEqual(events, [{ kind: 'wan_down', from: T0 + MIN, to: T0 + 4 * MIN }]);
    assert.equal(state.wanDownSince, null);
  });

  it('folds the internet outage of a restart into the restart event', () => {
    const boot1 = T0 - 3600_000;
    const boot2 = T0 + 5 * MIN;
    const { events } = run([
      ok(T0, boot1, true),
      ok(T0 + MIN, boot1, false),
      ok(T0 + 8 * MIN, boot2, true)
    ]);
    assert.deepEqual(events.map((e) => e.kind), ['box_reboot']);
  });

  it('takes a new boot time without an event when the host clock steps back', () => {
    const boot = T0 - 3600_000;
    const { state } = run([ok(T0, boot)]);
    // Host clock now 10 min behind: the computed boot time moves back
    const r = observeOutageSample(state, { now: T0 - 9 * MIN, reachable: true, uptimeSec: 3600 + 60, wanUp: true });
    assert.deepEqual(r.events, []);
    const next = observeOutageSample(r.state, ok(T0 - 8 * MIN, boot - 10 * MIN));
    assert.deepEqual(next.events, []);
  });
});

describe('outage history file', () => {
  it('starts fresh from a missing or corrupt file', () => {
    for (const raw of ['', '{', 'null', '[]']) {
      const h = parseOutageHistory(raw, T0);
      assert.equal(h.monitoringSince, T0);
      assert.equal(h.autoLogin, true);
      assert.deepEqual(h.events, []);
      assert.deepEqual(h.state, INITIAL_TRACKER_STATE);
    }
  });

  it('keeps valid events and state, drops malformed ones', () => {
    const raw = JSON.stringify({
      monitoringSince: T0 - 1000,
      autoLogin: false,
      state: { lastOkAt: T0, bootAt: 'x', failures: -1, wanDownSince: null },
      events: [
        { kind: 'box_reboot', at: T0, bootAt: T0 - MIN, lastSeenAt: null },
        { kind: 'wan_down', from: T0, to: 'later' },
        { kind: 'other', from: T0, to: T0 },
        { kind: 'box_unreachable', from: T0 - 2 * MIN, to: T0 - MIN }
      ]
    });
    const h = parseOutageHistory(raw, T0);
    assert.equal(h.monitoringSince, T0 - 1000);
    assert.equal(h.autoLogin, false);
    assert.deepEqual(h.state, { lastOkAt: T0, bootAt: null, failures: 0, wanDownSince: null });
    assert.deepEqual(h.events.map((e) => e.kind), ['box_unreachable', 'box_reboot']);
  });

  it('caps the history to the most recent events within the retention window', () => {
    const old: OutageEvent = { kind: 'wan_down', from: T0 - 500 * 24 * 3600_000, to: T0 - 450 * 24 * 3600_000 };
    const many: OutageEvent[] = Array.from({ length: 600 }, (_, i) => ({ kind: 'wan_down', from: T0 + i, to: T0 + i + 1 }));
    const kept = pruneEvents([old, ...many], T0 + 1000);
    assert.equal(kept.length, 500);
    assert.equal((kept[0] as { to: number }).to, T0 + 101);
    assert.equal((kept[499] as { to: number }).to, T0 + 600);
  });
});
