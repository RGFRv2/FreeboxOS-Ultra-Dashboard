import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { computeDailyAvailability, describeDay, describeOutages } from '../dailyAvailability.js';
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

describe('periods with the dashboard off', () => {
  const NOON20 = at(20, 12);
  // Readings from the 10th, dashboard off from the 14th at 06:00 to the 20th at 11:00
  const off = { kind: 'unwatched', from: at(14, 6), to: at(20, 11) } as const;
  const base = { monitoringSince: at(10), boxOnSince: at(8), lastOkAt: NOON20 };

  it('does not count a restart found when the dashboard comes back as days of outage', () => {
    const s = computeDailyAvailability(
      history({
        ...base,
        bootAt: at(17, 19),
        events: [{ kind: 'box_reboot', lastSeenAt: at(14, 6), bootAt: at(17, 19), at: at(20, 11) }, off]
      }),
      NOON20
    );
    assert.equal(s.availability, 100);
    assert.equal(s.outages, 0);
    assert.equal(s.downMs, 0);
    assert.equal(s.daysWithData, 6); // 10 to 14, and 20

    // Unknown between the last contact and the boot, then known from the uptime
    assert.equal(day(s, '2026-12-15').status, 'unknown');
    assert.match(describeDay(day(s, '2026-12-15')), /: état de la box inconnu · dashboard éteint$/);
    assert.equal(day(s, '2026-12-17').status, 'partial');
    assert.equal(day(s, '2026-12-17').reboots, 1);
    assert.match(describeDay(day(s, '2026-12-17')), /: box allumée au moins 5 h 00 · 1 redémarrage · dashboard éteint$/);
    assert.equal(day(s, '2026-12-18').status, 'up');
    assert.equal(day(s, '2026-12-18').boxOnly, true);
    assert.equal(day(s, '2026-12-18').availability, null);
    assert.match(describeDay(day(s, '2026-12-18')), /: box allumée · dashboard éteint$/);
    assert.equal(day(s, '2026-12-20').reboots, 0);
  });

  it('shows the box on, not 100 % available, when it never restarted', () => {
    const s = computeDailyAvailability(history({ ...base, bootAt: at(8), events: [off] }), NOON20);
    for (const d of ['2026-12-15', '2026-12-17', '2026-12-19']) {
      assert.equal(day(s, d).boxOnly, true);
      assert.equal(day(s, d).availability, null);
    }
    assert.equal(s.availability, 100);
  });

  it('claims nothing while the box has not answered since the dashboard came back', () => {
    const s = computeDailyAvailability(history({ ...base, bootAt: at(8), lastOkAt: at(14, 6), events: [off] }), NOON20);
    assert.equal(day(s, '2026-12-17').status, 'unknown');
  });

  it('still counts the outage watched after the dashboard came back', () => {
    const s = computeDailyAvailability(
      history({
        ...base,
        bootAt: at(20, 11, 29),
        events: [{ kind: 'box_reboot', lastSeenAt: at(14, 6), bootAt: at(20, 11, 29), at: at(20, 11, 30) }, off]
      }),
      NOON20
    );
    assert.equal(s.downMs, 30 * MIN);
    assert.equal(day(s, '2026-12-20').downMs, 30 * MIN);
  });

  it('keeps a day watched most of the time green, and says the dashboard was off', () => {
    const s = computeDailyAvailability(
      history({ ...base, bootAt: at(8), events: [{ kind: 'unwatched', from: at(15, 9), to: at(15, 9, 20) }] }),
      NOON20
    );
    assert.equal(day(s, '2026-12-15').status, 'up');
    assert.equal(day(s, '2026-12-15').boxOnly, false);
    assert.match(describeDay(day(s, '2026-12-15')), /: 100% disponible · dashboard éteint 20 min$/);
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
