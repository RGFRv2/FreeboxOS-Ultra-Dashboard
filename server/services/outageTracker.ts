/**
 * Pure outage detection, fed one sample per monitoring tick.
 *
 * Freebox OS logs when the internet link goes down and up, but not when the
 * box itself restarts (power cut, crash, update). The box reports its uptime,
 * so its boot time is `now - uptime`: when that boot time moves forward, the
 * box has restarted since the previous sample, even if the dashboard was down
 * too (same power cut). All times are epoch milliseconds.
 */

export type OutageEvent =
  /** The box restarted. lastSeenAt is the last successful sample before it. */
  | { kind: 'box_reboot'; at: number; bootAt: number; lastSeenAt: number | null }
  /** The dashboard could not reach the box, without a restart in between. */
  | { kind: 'box_unreachable'; from: number; to: number }
  /** The box was reachable but its internet link was not up. */
  | { kind: 'wan_down'; from: number; to: number };

export interface TrackerState {
  lastOkAt: number | null;
  bootAt: number | null;
  /** Consecutive samples where the box did not answer */
  failures: number;
  wanDownSince: number | null;
}

export type OutageSample =
  | { now: number; reachable: true; uptimeSec: number | null; wanUp: boolean | null }
  | { now: number; reachable: false };

export const INITIAL_TRACKER_STATE: TrackerState = {
  lastOkAt: null,
  bootAt: null,
  failures: 0,
  wanDownSince: null
};

/** Boot time jitter (request latency, uptime rounding, NTP steps) */
export const BOOT_TOLERANCE_MS = 120_000;
/** One missed answer is a timeout; two in a row is an outage */
export const UNREACHABLE_MIN_FAILURES = 2;

export function observeOutageSample(
  state: TrackerState,
  sample: OutageSample
): { state: TrackerState; events: OutageEvent[] } {
  if (!sample.reachable) {
    return { state: { ...state, failures: state.failures + 1 }, events: [] };
  }

  const { now } = sample;
  const events: OutageEvent[] = [];
  let bootAt = state.bootAt;
  let wanDownSince = state.wanDownSince;

  const uptimeOk =
    typeof sample.uptimeSec === 'number' && Number.isFinite(sample.uptimeSec) && sample.uptimeSec >= 0;
  const observedBootAt = uptimeOk ? now - sample.uptimeSec! * 1000 : null;

  let rebooted = false;
  if (observedBootAt !== null) {
    if (bootAt !== null && observedBootAt - bootAt > BOOT_TOLERANCE_MS) {
      rebooted = true;
      events.push({ kind: 'box_reboot', at: now, bootAt: observedBootAt, lastSeenAt: state.lastOkAt });
    }
    // First sample, a restart, or the host clock stepped back: take the new boot time
    if (bootAt === null || rebooted || bootAt - observedBootAt > BOOT_TOLERANCE_MS) {
      bootAt = observedBootAt;
    }
  }

  if (!rebooted && state.failures >= UNREACHABLE_MIN_FAILURES && state.lastOkAt !== null) {
    events.push({ kind: 'box_unreachable', from: state.lastOkAt, to: now });
  }

  if (rebooted) {
    // A restart drops the link; the reboot event already covers that time
    wanDownSince = null;
  }
  if (sample.wanUp === false) {
    wanDownSince ??= now;
  } else if (sample.wanUp === true && wanDownSince !== null) {
    events.push({ kind: 'wan_down', from: wanDownSince, to: now });
    wanDownSince = null;
  }

  return {
    state: { lastOkAt: now, bootAt, failures: 0, wanDownSince },
    events
  };
}

// ==================== Stored history ====================

const MAX_EVENTS = 500;
const RETENTION_MS = 400 * 24 * 3600 * 1000;

export interface OutageHistoryFile {
  version: 1;
  monitoringSince: number;
  /** false after an explicit logout: the monitor then leaves the session closed */
  autoLogin: boolean;
  state: TrackerState;
  events: OutageEvent[];
}

function eventEnd(e: OutageEvent): number {
  return e.kind === 'box_reboot' ? e.at : e.to;
}

function isFiniteOrNull(v: unknown): v is number | null {
  return v === null || (typeof v === 'number' && Number.isFinite(v));
}

function isEvent(v: unknown): v is OutageEvent {
  if (!v || typeof v !== 'object') return false;
  const e = v as Record<string, unknown>;
  const num = (k: string) => typeof e[k] === 'number' && Number.isFinite(e[k]);
  switch (e.kind) {
    case 'box_reboot':
      return num('at') && num('bootAt') && isFiniteOrNull(e.lastSeenAt);
    case 'box_unreachable':
    case 'wan_down':
      return num('from') && num('to');
    default:
      return false;
  }
}

/** Parses the stored history, dropping anything malformed */
export function parseOutageHistory(raw: string, now: number): OutageHistoryFile {
  const fresh: OutageHistoryFile = {
    version: 1,
    monitoringSince: now,
    autoLogin: true,
    state: { ...INITIAL_TRACKER_STATE },
    events: []
  };
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return fresh;
  }
  if (!data || typeof data !== 'object') return fresh;
  const d = data as Record<string, unknown>;
  const s = (d.state && typeof d.state === 'object' ? d.state : {}) as Record<string, unknown>;
  return {
    version: 1,
    monitoringSince: typeof d.monitoringSince === 'number' && Number.isFinite(d.monitoringSince)
      ? d.monitoringSince
      : now,
    autoLogin: d.autoLogin !== false,
    state: {
      lastOkAt: isFiniteOrNull(s.lastOkAt) ? s.lastOkAt : null,
      bootAt: isFiniteOrNull(s.bootAt) ? s.bootAt : null,
      failures: typeof s.failures === 'number' && Number.isInteger(s.failures) && s.failures >= 0 ? s.failures : 0,
      wanDownSince: isFiniteOrNull(s.wanDownSince) ? s.wanDownSince : null
    },
    events: pruneEvents(Array.isArray(d.events) ? d.events.filter(isEvent) : [], now)
  };
}

/** Keeps the most recent events within the retention window */
export function pruneEvents(events: OutageEvent[], now: number): OutageEvent[] {
  return events
    .filter((e) => now - eventEnd(e) <= RETENTION_MS)
    .sort((a, b) => eventEnd(a) - eventEnd(b))
    .slice(-MAX_EVENTS);
}

