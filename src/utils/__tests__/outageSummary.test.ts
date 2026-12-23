import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  formatOutageDuration,
  outageDurationMs,
  summarizeOutages,
  type OutageEvent
} from '../outageSummary.js';

const MIN = 60_000;
const DAY = 24 * 60 * MIN;
const NOW = Date.UTC(2026, 11, 16, 12, 0, 0);

describe('outage summary', () => {
  it('counts the last 30 days and clips an internet outage at the window start', () => {
    const events: OutageEvent[] = [
      { kind: 'wan_down', from: NOW - 10 * MIN, to: NOW - 4 * MIN },
      { kind: 'box_reboot', at: NOW - DAY, bootAt: NOW - DAY - 2 * MIN, lastSeenAt: NOW - DAY - 20 * MIN },
      { kind: 'box_unreachable', from: NOW - 2 * DAY, to: NOW - 2 * DAY + 3 * MIN },
      { kind: 'unwatched', from: NOW - 5 * DAY, to: NOW - 4 * DAY },
      { kind: 'wan_down', from: NOW - 30 * DAY - 10 * MIN, to: NOW - 30 * DAY + 5 * MIN },
      { kind: 'box_reboot', at: NOW - 40 * DAY, bootAt: NOW - 40 * DAY, lastSeenAt: null }
    ];
    assert.deepEqual(summarizeOutages(events, NOW), {
      reboots: 1,
      wanOutages: 2,
      wanDownMs: 6 * MIN + 5 * MIN,
      unreachable: 1
    });
  });

  it('measures a restart from the last contact to the box answering again, when known', () => {
    assert.equal(
      outageDurationMs({ kind: 'box_reboot', at: NOW, bootAt: NOW - 5 * MIN, lastSeenAt: NOW - 30 * MIN }),
      30 * MIN
    );
    assert.equal(outageDurationMs({ kind: 'box_reboot', at: NOW, bootAt: NOW - 5 * MIN, lastSeenAt: null }), null);
    assert.equal(outageDurationMs({ kind: 'wan_down', from: NOW - 3 * MIN, to: NOW }), 3 * MIN);
  });

  it('gives no duration to a restart that happened while the dashboard was off', () => {
    const reboot: OutageEvent = { kind: 'box_reboot', at: NOW, bootAt: NOW - DAY, lastSeenAt: NOW - 3 * DAY };
    const off: OutageEvent = { kind: 'unwatched', from: NOW - 3 * DAY, to: NOW };
    assert.equal(outageDurationMs(reboot, [reboot, off]), null);
    // The dashboard came back 10 min before the box
    assert.equal(outageDurationMs(reboot, [reboot, { ...off, to: NOW - 10 * MIN }]), 10 * MIN);
  });

  it('formats durations for French readers', () => {
    assert.equal(formatOutageDuration(45_000), '45 s');
    assert.equal(formatOutageDuration(12 * MIN), '12 min');
    assert.equal(formatOutageDuration(125 * MIN), '2 h 05');
    assert.equal(formatOutageDuration(3 * DAY + 4 * 60 * MIN), '3 j 4 h');
  });
});
