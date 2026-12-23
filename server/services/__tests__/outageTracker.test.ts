import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  INITIAL_TRACKER_STATE,
  observeOutageSample,
  parseOutageHistory,
  parseTrackerState,
  pruneEvents,
  type OutageEvent,
  type OutageSample,
  type TrackerState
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

/** Wall clock and monotonic clock agree unless `clockShift` says otherwise */
const ok = (t: number, bootAt: number, wanUp: boolean | null = true, clockShift = 0): OutageSample => ({
  now: t + clockShift,
  mono: t - T0,
  reachable: true,
  uptimeSec: Math.floor((t - bootAt) / 1000),
  wanUp
});
const down = (t: number): OutageSample => ({ now: t, mono: t - T0, reachable: false });
/** A new dashboard process: same history file, no monotonic reference */
const restarted = (state: TrackerState) => parseTrackerState(JSON.stringify(state));

describe('observeOutageSample', () => {
  const boot = T0 - 5 * 24 * 3600_000;

  it('records nothing while the box keeps running', () => {
    const { events, state } = run([ok(T0, boot), ok(T0 + MIN, boot), ok(T0 + 2 * MIN, boot)]);
    assert.deepEqual(events, []);
    assert.equal(state.lastOkAt, T0 + 2 * MIN);
  });

  it('detects a restart, with the last contact before it', () => {
    const boot2 = T0 + 3 * MIN;
    const { events } = run([ok(T0, boot), down(T0 + MIN), down(T0 + 2 * MIN), ok(T0 + 4 * MIN, boot2)]);
    assert.deepEqual(events, [{ kind: 'box_reboot', at: T0 + 4 * MIN, bootAt: boot2, lastSeenAt: T0 }]);
  });

  it('catches two restarts less than two minutes apart', () => {
    const { events } = run([
      ok(T0, boot),
      ok(T0 + MIN, T0 + 30_000), // booted 30 s ago
      ok(T0 + 2 * MIN, T0 + MIN + 15_000) // booted again 15 s ago
    ]);
    assert.deepEqual(events.map((e) => e.kind), ['box_reboot', 'box_reboot']);
  });

  it('ignores wall clock corrections while the dashboard runs', () => {
    const { events } = run([ok(T0, boot), ok(T0 + MIN, boot, true, 5 * MIN), ok(T0 + 2 * MIN, boot, true, -10 * MIN)]);
    assert.deepEqual(events, []);
  });

  it('tolerates uptime lagging by the request latency', () => {
    const late: OutageSample = {
      now: T0 + MIN,
      mono: MIN,
      reachable: true,
      uptimeSec: Math.floor((T0 + MIN - boot) / 1000) - 20,
      wanUp: true
    };
    assert.deepEqual(run([ok(T0, boot), late]).events, []);
  });

  it('detects a restart that happened while the dashboard was down', () => {
    const { state } = run([ok(T0, boot)]);
    const { events } = run([ok(T0 + 3 * MIN, T0 + 2 * MIN)], restarted(state));
    assert.deepEqual(events.map((e) => e.kind), ['box_reboot']);
  });

  it('does not report a restart after a dashboard restart without one', () => {
    const { state } = run([ok(T0, boot)]);
    assert.deepEqual(run([ok(T0 + 3 * MIN, boot)], restarted(state)).events, []);
  });

  it('records an unreachable period only after three missed samples (fast retries)', () => {
    const S = 1000;
    assert.deepEqual(
      run([ok(T0, boot), down(T0 + MIN), down(T0 + MIN + 10 * S), ok(T0 + MIN + 20 * S, boot)]).events,
      []
    );
    assert.deepEqual(
      run([
        ok(T0, boot),
        down(T0 + MIN),
        down(T0 + MIN + 10 * S),
        down(T0 + MIN + 20 * S),
        ok(T0 + MIN + 30 * S, boot)
      ]).events,
      [{ kind: 'box_unreachable', from: T0, to: T0 + MIN + 30 * S }]
    );
  });

  it('records an internet outage from the first down sample to the first up one', () => {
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
    const { events } = run([ok(T0, boot, true), ok(T0 + MIN, boot, false), ok(T0 + 3 * MIN, T0 + 2 * MIN, true)]);
    assert.deepEqual(events.map((e) => e.kind), ['box_reboot']);
  });

  it('does not stretch an outage over a monitoring gap', () => {
    // Internet down when the dashboard stopped; back a day later
    const { state } = run([ok(T0, boot, true), ok(T0 + MIN, boot, false)]);
    const { events } = run([ok(T0 + 24 * 60 * MIN, boot, true)], restarted(state));
    assert.deepEqual(events, [
      { kind: 'wan_down', from: T0 + MIN, to: T0 + MIN, endUnknown: true },
      { kind: 'unwatched', from: T0 + MIN, to: T0 + 24 * 60 * MIN }
    ]);
  });

  it('does not backdate an unreachable period to before a monitoring gap', () => {
    const { state } = run([ok(T0, boot), down(T0 + MIN), down(T0 + 2 * MIN), down(T0 + 3 * MIN)]);
    const later = T0 + 60 * MIN;
    const { events } = run([down(later), down(later + MIN), down(later + 2 * MIN), ok(later + 3 * MIN, boot)], state);
    assert.deepEqual(events, [
      { kind: 'box_unreachable', from: T0, to: T0 + 3 * MIN, endUnknown: true },
      { kind: 'unwatched', from: T0 + 3 * MIN, to: later },
      // The second run starts at its first failure, not at the contact before the gap
      { kind: 'box_unreachable', from: later, to: later + 3 * MIN }
    ]);
  });
});

describe('dashboard off', () => {
  const boot = T0 - 5 * 24 * 3600_000;

  it('records the time without readings, apart from the restart found on return', () => {
    const { state } = run([ok(T0, boot)]);
    const back = T0 + 3 * 24 * 60 * MIN;
    const boot2 = T0 + 24 * 60 * MIN;
    assert.deepEqual(run([ok(back, boot2)], restarted(state)).events, [
      { kind: 'unwatched', from: T0, to: back },
      { kind: 'box_reboot', at: back, bootAt: boot2, lastSeenAt: T0 }
    ]);
    assert.deepEqual(run([ok(back, boot)], restarted(state)).events, [{ kind: 'unwatched', from: T0, to: back }]);
  });

  it('records the time a suspended host slept: the box uptime moved on, not the monotonic clock', () => {
    const { state } = run([ok(T0, boot)]);
    const woke = T0 + 60 * MIN;
    const sample: OutageSample = { ...ok(woke, boot), mono: MIN };
    assert.deepEqual(run([sample], state).events, [{ kind: 'unwatched', from: T0, to: woke }]);
  });

  it('ignores a short stop, such as an update of the dashboard', () => {
    const { state } = run([ok(T0, boot)]);
    assert.deepEqual(run([ok(T0 + 4 * MIN, boot)], restarted(state)).events, []);
  });

  it('adds the missing period to restarts stored by older versions, once', () => {
    const late = { kind: 'box_reboot', at: T0, bootAt: T0 - 60 * MIN, lastSeenAt: T0 - 600 * MIN } as const;
    const seen = { kind: 'box_reboot', at: T0 - 900 * MIN, bootAt: T0 - 901 * MIN, lastSeenAt: T0 - 903 * MIN } as const;
    const h = parseOutageHistory(JSON.stringify({ monitoringSince: T0 - 1000 * MIN, events: [seen, late] }), T0);
    const expected = [seen, { kind: 'unwatched', from: T0 - 600 * MIN, to: T0 }, late];
    assert.deepEqual(h.events, expected);
    assert.deepEqual(parseOutageHistory(JSON.stringify(h), T0).events, expected);
  });
});

describe('outage history files', () => {
  it('starts fresh from a missing or corrupt file', () => {
    for (const raw of ['', '{', 'null', '[]']) {
      const h = parseOutageHistory(raw, T0);
      assert.equal(h.monitoringSince, T0);
      assert.deepEqual(h.events, []);
      assert.deepEqual(parseTrackerState(raw), INITIAL_TRACKER_STATE);
    }
  });

  it('keeps the boot seen before the readings, only when it predates them', () => {
    assert.equal(parseOutageHistory(JSON.stringify({ monitoringSince: T0, boxOnSince: T0 - MIN }), T0).boxOnSince, T0 - MIN);
    assert.equal(parseOutageHistory(JSON.stringify({ monitoringSince: T0, boxOnSince: T0 + MIN }), T0).boxOnSince, undefined);
    assert.equal(parseOutageHistory(JSON.stringify({ monitoringSince: T0, boxOnSince: 'x' }), T0).boxOnSince, undefined);
  });

  it('keeps valid events, drops malformed ones and unknown fields', () => {
    const raw = JSON.stringify({
      monitoringSince: T0 - 1000,
      events: [
        { kind: 'box_reboot', at: T0, bootAt: T0 - MIN, lastSeenAt: null, extra: 1 },
        { kind: 'wan_down', from: T0, to: 'later' },
        { kind: 'other', from: T0, to: T0 },
        { kind: 'box_unreachable', from: T0 - 2 * MIN, to: T0 - MIN, endUnknown: true }
      ]
    });
    const h = parseOutageHistory(raw, T0);
    assert.equal(h.monitoringSince, T0 - 1000);
    assert.equal(h.boxOnSince, undefined);
    assert.deepEqual(h.events, [
      { kind: 'box_unreachable', from: T0 - 2 * MIN, to: T0 - MIN, endUnknown: true },
      { kind: 'box_reboot', at: T0, bootAt: T0 - MIN, lastSeenAt: null }
    ]);
  });

  it('drops the monotonic reference and invalid fields of a stored state', () => {
    const s = parseTrackerState(JSON.stringify({ lastOkAt: T0, lastMono: 123, bootAt: 'x', failures: -1, lastUptimeSec: 50 }));
    assert.deepEqual(s, { ...INITIAL_TRACKER_STATE, lastOkAt: T0, lastUptimeSec: 50 });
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
