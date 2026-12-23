/**
 * Pure outage detection, fed one sample per monitoring tick.
 *
 * Freebox OS logs when the internet link goes down and up, but not when the
 * box itself restarts (power cut, crash, update). The box reports its uptime:
 * - while the dashboard runs, the uptime must grow as fast as a monotonic
 *   clock; growing less means the box restarted in between (immune to wall
 *   clock corrections);
 * - across a dashboard restart (same power cut), only wall clock time is
 *   comparable: the boot time `now - uptime` moving forward means a restart.
 *
 * Times are epoch milliseconds; `mono` is a process-local monotonic clock.
 */

export type OutageEvent =
  /** The box restarted. lastSeenAt is the last successful sample before it. */
  | { kind: 'box_reboot'; at: number; bootAt: number; lastSeenAt: number | null }
  /** The dashboard could not reach the box, without a restart in between. */
  | { kind: 'box_unreachable'; from: number; to: number; endUnknown?: true }
  /** The box was reachable but its internet link was not up. */
  | { kind: 'wan_down'; from: number; to: number; endUnknown?: true }
  /** No sample at all: the dashboard was off, or logged out of the Freebox. */
  | { kind: 'unwatched'; from: number; to: number };

export interface TrackerState {
  lastOkAt: number | null;
  /** Last sample of any kind, to spot gaps in the monitoring */
  lastSampleAt: number | null;
  /** Wall clock estimate of the boot, refreshed at every sample */
  bootAt: number | null;
  lastUptimeSec: number | null;
  /** Monotonic time of lastUptimeSec; meaningless in another process */
  lastMono: number | null;
  /** Consecutive samples where the box did not answer */
  failures: number;
  /** Start of the current unreachable run: the last contact, or the first
   *  failure when the last contact is older than a monitoring gap */
  downSince: number | null;
  wanDownSince: number | null;
}

export type OutageSample =
  | { now: number; mono: number; reachable: true; uptimeSec: number | null; wanUp: boolean | null }
  | { now: number; mono: number; reachable: false };

export const INITIAL_TRACKER_STATE: TrackerState = {
  lastOkAt: null,
  lastSampleAt: null,
  bootAt: null,
  lastUptimeSec: null,
  lastMono: null,
  failures: 0,
  downSince: null,
  wanDownSince: null
};

/** Uptime may lag the monotonic clock by the request latency */
export const UPTIME_TOLERANCE_SEC = 30;
/** Boot time jitter across a dashboard restart (latency, rounding, NTP) */
export const BOOT_TOLERANCE_MS = 120_000;
/**
 * One missed answer may be a timeout. The monitor retries every 10 s after a
 * failure, so three in a row means the box stayed away for 20 s or more.
 */
export const UNREACHABLE_MIN_FAILURES = 3;
/** Longer without any sample: the dashboard was not watching */
export const MAX_SAMPLE_GAP_MS = 5 * 60_000;

/**
 * The wall clock was corrected while the dashboard ran: the box uptime and the
 * monotonic clock agree that little time went by. After a suspended host the
 * uptime alone moves on, so that remains a gap.
 */
function isClockCorrection(state: TrackerState, sample: OutageSample): boolean {
  if (!sample.reachable || sample.uptimeSec === null || state.lastMono === null || state.lastUptimeSec === null) {
    return false;
  }
  const elapsedSec = (sample.mono - state.lastMono) / 1000;
  return elapsedSec * 1000 <= MAX_SAMPLE_GAP_MS
    && sample.uptimeSec - state.lastUptimeSec <= elapsedSec + UPTIME_TOLERANCE_SEC;
}

export function observeOutageSample(
  prev: TrackerState,
  sample: OutageSample
): { state: TrackerState; events: OutageEvent[] } {
  const { now } = sample;
  const events: OutageEvent[] = [];
  let state = prev;
  let gap = false;

  // Nobody was watching: close what was open at the last sample, end unknown
  if (state.lastSampleAt !== null && now - state.lastSampleAt > MAX_SAMPLE_GAP_MS) {
    gap = true;
    const downFrom = state.downSince ?? state.lastOkAt;
    if (state.failures >= UNREACHABLE_MIN_FAILURES && downFrom !== null) {
      events.push({ kind: 'box_unreachable', from: downFrom, to: state.lastSampleAt, endUnknown: true });
    }
    if (state.wanDownSince !== null) {
      events.push({ kind: 'wan_down', from: state.wanDownSince, to: state.lastSampleAt, endUnknown: true });
    }
    if (!isClockCorrection(state, sample)) {
      events.push({ kind: 'unwatched', from: state.lastSampleAt, to: now });
    }
    state = { ...state, failures: 0, downSince: null, wanDownSince: null };
  }

  if (!sample.reachable) {
    // A run that starts right after a gap must not reach back across it
    const downSince = state.failures > 0 ? state.downSince : gap ? now : state.lastOkAt;
    return { state: { ...state, failures: state.failures + 1, downSince, lastSampleAt: now }, events };
  }

  const uptime =
    typeof sample.uptimeSec === 'number' && Number.isFinite(sample.uptimeSec) && sample.uptimeSec >= 0
      ? sample.uptimeSec
      : null;
  const observedBootAt = uptime !== null ? now - uptime * 1000 : null;

  let rebooted = false;
  if (uptime !== null) {
    if (state.lastMono !== null && state.lastUptimeSec !== null) {
      const elapsedSec = (sample.mono - state.lastMono) / 1000;
      rebooted = uptime + UPTIME_TOLERANCE_SEC < state.lastUptimeSec + elapsedSec;
    } else if (state.bootAt !== null) {
      rebooted = observedBootAt! - state.bootAt > BOOT_TOLERANCE_MS;
    }
  }

  if (rebooted) {
    events.push({ kind: 'box_reboot', at: now, bootAt: observedBootAt!, lastSeenAt: state.lastOkAt });
  } else if (state.failures >= UNREACHABLE_MIN_FAILURES && (state.downSince ?? state.lastOkAt) !== null) {
    events.push({ kind: 'box_unreachable', from: (state.downSince ?? state.lastOkAt)!, to: now });
  }

  // A restart drops the link; the reboot event already covers that time
  let wanDownSince = rebooted ? null : state.wanDownSince;
  if (sample.wanUp === false) {
    wanDownSince ??= now;
  } else if (sample.wanUp === true && wanDownSince !== null) {
    events.push({ kind: 'wan_down', from: wanDownSince, to: now });
    wanDownSince = null;
  }

  return {
    state: {
      lastOkAt: now,
      lastSampleAt: now,
      bootAt: observedBootAt ?? state.bootAt,
      lastUptimeSec: uptime ?? state.lastUptimeSec,
      lastMono: uptime !== null ? sample.mono : state.lastMono,
      failures: 0,
      downSince: null,
      wanDownSince
    },
    events
  };
}

// ==================== Stored history ====================

const MAX_EVENTS = 500;
const RETENTION_MS = 400 * 24 * 3600 * 1000;

export interface OutageHistoryFile {
  version: 1;
  monitoringSince: number;
  /** Boot of the box seen by the first samples, when it predates them: the box
   *  was on from then, which later restarts would otherwise hide */
  boxOnSince?: number;
  /** Set once monitoring gaps are stored as `unwatched` events */
  gapsRecorded?: true;
  events: OutageEvent[];
}

function eventEnd(e: OutageEvent): number {
  return e.kind === 'box_reboot' ? e.at : e.to;
}

function isFiniteOrNull(v: unknown): v is number | null {
  return v === null || (typeof v === 'number' && Number.isFinite(v));
}

function parseJsonObject(raw: string): Record<string, unknown> | null {
  try {
    const data: unknown = JSON.parse(raw);
    return data && typeof data === 'object' && !Array.isArray(data) ? (data as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

function toEvent(v: unknown): OutageEvent | null {
  if (!v || typeof v !== 'object') return null;
  const e = v as Record<string, unknown>;
  const num = (k: string) => typeof e[k] === 'number' && Number.isFinite(e[k]);
  switch (e.kind) {
    case 'box_reboot':
      return num('at') && num('bootAt') && isFiniteOrNull(e.lastSeenAt)
        ? { kind: 'box_reboot', at: e.at as number, bootAt: e.bootAt as number, lastSeenAt: e.lastSeenAt as number | null }
        : null;
    case 'unwatched':
      return num('from') && num('to')
        ? { kind: 'unwatched', from: e.from as number, to: e.to as number }
        : null;
    case 'box_unreachable':
    case 'wan_down':
      return num('from') && num('to')
        ? {
            kind: e.kind,
            from: e.from as number,
            to: e.to as number,
            ...(e.endUnknown === true ? { endUnknown: true as const } : {})
          }
        : null;
    default:
      return null;
  }
}

/**
 * Histories written before gaps were recorded: a restart first seen long after
 * the boot was found when the dashboard came back, so nobody was watching
 * since the last contact.
 */
function addMissingGaps(events: OutageEvent[]): OutageEvent[] {
  return events.flatMap((e): OutageEvent[] =>
    e.kind === 'box_reboot' && e.lastSeenAt !== null && e.at - e.bootAt > MAX_SAMPLE_GAP_MS
      ? [{ kind: 'unwatched', from: e.lastSeenAt, to: e.at }, e]
      : [e]
  );
}

/** Parses the stored events, dropping anything malformed */
export function parseOutageHistory(raw: string, now: number): OutageHistoryFile {
  const d = parseJsonObject(raw) ?? {};
  const stored = Array.isArray(d.events)
    ? d.events.map(toEvent).filter((e): e is OutageEvent => e !== null)
    : [];
  const events = d.gapsRecorded === true ? stored : addMissingGaps(stored);
  const monitoringSince = typeof d.monitoringSince === 'number' && Number.isFinite(d.monitoringSince)
    ? d.monitoringSince
    : now;
  const boxOnSince = typeof d.boxOnSince === 'number' && Number.isFinite(d.boxOnSince) && d.boxOnSince < monitoringSince
    ? d.boxOnSince
    : undefined;
  return {
    version: 1,
    monitoringSince,
    ...(boxOnSince !== undefined ? { boxOnSince } : {}),
    gapsRecorded: true,
    events: pruneEvents(events, now)
  };
}

/**
 * Parses the stored tracker state. The monotonic reference belongs to the
 * process that wrote it, so it is always dropped.
 */
export function parseTrackerState(raw: string): TrackerState {
  const s = parseJsonObject(raw) ?? {};
  const numOrNull = (v: unknown) => (isFiniteOrNull(v) ? v : null);
  return {
    lastOkAt: numOrNull(s.lastOkAt),
    lastSampleAt: numOrNull(s.lastSampleAt),
    bootAt: numOrNull(s.bootAt),
    lastUptimeSec: numOrNull(s.lastUptimeSec),
    lastMono: null,
    failures: typeof s.failures === 'number' && Number.isInteger(s.failures) && s.failures >= 0 ? s.failures : 0,
    downSince: numOrNull(s.downSince),
    wanDownSince: numOrNull(s.wanDownSince)
  };
}

/** Keeps the most recent events within the retention window */
export function pruneEvents(events: OutageEvent[], now: number): OutageEvent[] {
  return events
    .filter((e) => now - eventEnd(e) <= RETENTION_MS)
    .sort((a, b) => eventEnd(a) - eventEnd(b))
    .slice(-MAX_EVENTS);
}
