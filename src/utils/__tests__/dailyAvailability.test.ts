import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { computeDailyAvailability, describeOutages } from '../dailyAvailability.js';
import type { OutageHistory } from '../outageSummary.js';

const MIN = 60_000;
const HOUR = 60 * MIN;
// Local times, so the test holds in any time zone
const at = (d: number, h = 0, m = 0) => new Date(2026, 11, d, h, m).getTime();
const NOW = at(17, 12); // 17 Dec, noon

const history = (over: Partial<OutageHistory> = {}): OutageHistory => ({
  monitoringSince: at(16, 0),
  intervalSec: 60,
  active: true,
  lastOkAt: NOW,
  bootAt: null,
  wanDownSince: null,
  events: [],
  ...over
});
const day = (s: ReturnType<typeof computeDailyAvailability>, date: string) => s.days.find((d) => d.date === date)!;

describe('computeDailyAvailability', () => {
  it('returns 30 local days ending today, unknown before the readings', () => {
    const s = computeDailyAvailability(history(), NOW);
    assert.equal(s.days.length, 30);
    assert.equal(s.days[29].date, '2026-12-17');
    assert.equal(s.days[0].date, '2026-11-18');
    assert.equal(day(s, '2026-12-15').status, 'unknown');
    assert.equal(day(s, '2026-12-16').status, 'up');
    assert.equal(day(s, '2026-12-17').coveredMs, 12 * HOUR);
    assert.equal(s.availability, 100);
    assert.equal(s.daysWithData, 2);
  });

  it('counts a restart from the last contact to the return of the box, on its day', () => {
    const s = computeDailyAvailability(
      history({ events: [{ kind: 'box_reboot', lastSeenAt: at(17, 3, 43), bootAt: at(17, 3, 44), at: at(17, 3, 45) }] }),
      NOW
    );
    const d = day(s, '2026-12-17');
    assert.equal(d.reboots, 1);
    assert.equal(d.downMs, 2 * MIN);
    assert.equal(d.status, 'partial');
    assert.equal(d.availability, 99.7); // 1 - 2 min / 12 h
    assert.equal(day(s, '2026-12-16').status, 'up');
  });

  it('merges a restart and the internet outage around it, and splits outages across midnight', () => {
    const s = computeDailyAvailability(
      history({
        events: [
          { kind: 'wan_down', from: at(16, 23, 0), to: at(17, 1, 0) },
          { kind: 'box_reboot', lastSeenAt: at(17, 0, 30), bootAt: at(17, 0, 40), at: at(17, 1, 30) }
        ]
      }),
      NOW
    );
    assert.equal(day(s, '2026-12-16').downMs, HOUR);
    assert.equal(day(s, '2026-12-17').downMs, 90 * MIN); // 00:00 → 01:30, not counted twice
  });

  it('counts an ongoing internet outage up to now', () => {
    const s = computeDailyAvailability(history({ wanDownSince: at(17, 4) }), NOW);
    const d = day(s, '2026-12-17');
    assert.equal(d.downMs, 8 * HOUR);
    assert.equal(d.status, 'down');
  });

  it('knows the box stayed on since its boot, before the readings started', () => {
    const s = computeDailyAvailability(history({ monitoringSince: at(16, 20), bootAt: at(15, 17) }), NOW);
    assert.equal(day(s, '2026-12-14').status, 'unknown');
    const d15 = day(s, '2026-12-15');
    assert.equal(d15.status, 'up');
    assert.equal(d15.boxOnly, true);
    assert.equal(d15.coveredMs, 7 * HOUR);
    assert.equal(day(s, '2026-12-16').boxOnly, false);
  });

  it('keeps the box-on time from a boot seen before a later restart', () => {
    const s = computeDailyAvailability(
      history({
        monitoringSince: at(16, 20),
        boxOnSince: at(15, 17),
        bootAt: at(17, 3, 44),
        events: [{ kind: 'box_reboot', lastSeenAt: at(17, 3, 43), bootAt: at(17, 3, 44), at: at(17, 3, 45) }]
      }),
      NOW
    );
    assert.equal(day(s, '2026-12-15').boxOnly, true);
    assert.equal(day(s, '2026-12-15').coveredMs, 7 * HOUR);
  });
});

describe('outage summary under the grid', () => {
  it('says there is no outage over the known days', () => {
    const s = computeDailyAvailability(history(), NOW);
    assert.equal(s.outages, 0);
    assert.equal(s.lastOutage, null);
    assert.deepEqual(describeOutages(s), { total: 'Aucune coupure sur 2 j relevés', last: null });
  });

  it('counts a restart and its internet outage once, and gives the last one', () => {
    const s = computeDailyAvailability(
      history({
        events: [
          { kind: 'box_reboot', lastSeenAt: at(17, 3, 43), bootAt: at(17, 3, 44), at: at(17, 3, 45) },
          { kind: 'wan_down', from: at(17, 3, 44), to: at(17, 3, 45) },
          { kind: 'wan_down', from: at(16, 10, 0), to: at(16, 10, 30) }
        ]
      }),
      NOW
    );
    assert.equal(s.outages, 2);
    assert.equal(s.downMs, 32 * MIN);
    assert.deepEqual(s.lastOutage, { from: at(17, 3, 43), to: at(17, 3, 45), ongoing: false });
    const text = describeOutages(s);
    assert.equal(text.total, '2 coupures sur 2 j relevés · 32 min au total');
    assert.match(text.last!, /^Dernière : .+ à 03:43 · 2 min$/);
  });

  it('shows an internet outage still going on', () => {
    const s = computeDailyAvailability(history({ wanDownSince: at(17, 11, 0) }), NOW);
    assert.deepEqual(s.lastOutage, { from: at(17, 11, 0), to: NOW, ongoing: true });
    assert.match(describeOutages(s).last!, /^En cours depuis le .+ à 11:00$/);
  });

  it('leaves out outages older than the days shown', () => {
    const s = computeDailyAvailability(
      history({ monitoringSince: at(1, 0) - 40 * 24 * HOUR, events: [{ kind: 'wan_down', from: at(1, 0) - 35 * 24 * HOUR, to: at(1, 0) - 35 * 24 * HOUR + HOUR }] }),
      NOW
    );
    assert.equal(s.outages, 0);
    assert.equal(describeOutages(s).total, 'Aucune coupure sur 30 j');
  });
});
