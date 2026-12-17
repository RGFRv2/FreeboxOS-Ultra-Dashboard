// Mirrors server/services/outageTracker.ts (times are epoch milliseconds)
export type OutageEvent =
  | { kind: 'box_reboot'; at: number; bootAt: number; lastSeenAt: number | null }
  | { kind: 'box_unreachable'; from: number; to: number; endUnknown?: true }
  | { kind: 'wan_down'; from: number; to: number; endUnknown?: true };

export interface OutageHistory {
  monitoringSince: number;
  /** The box was on from this time, before the readings started */
  boxOnSince?: number | null;
  intervalSec: number;
  active: boolean;
  lastOkAt: number | null;
  bootAt: number | null;
  wanDownSince: number | null;
  /** Newest first */
  events: OutageEvent[];
}

export interface OutageSummary {
  reboots: number;
  wanOutages: number;
  wanDownMs: number;
  unreachable: number;
}

const DAY_MS = 24 * 3600 * 1000;

export function outageEnd(e: OutageEvent): number {
  return e.kind === 'box_reboot' ? e.at : e.to;
}

/**
 * How long the event kept the box or the internet away. For a restart it is
 * the time from the last contact to the first answer after it: an upper
 * bound, since the box went down some time after that last contact.
 */
export function outageDurationMs(e: OutageEvent): number | null {
  if (e.kind === 'box_reboot') {
    return e.lastSeenAt !== null && e.at > e.lastSeenAt ? e.at - e.lastSeenAt : null;
  }
  return Math.max(0, e.to - e.from);
}

export function summarizeOutages(events: OutageEvent[], now: number, days = 30): OutageSummary {
  const since = now - days * DAY_MS;
  const summary: OutageSummary = { reboots: 0, wanOutages: 0, wanDownMs: 0, unreachable: 0 };
  for (const e of events) {
    if (outageEnd(e) < since) continue;
    if (e.kind === 'box_reboot') summary.reboots++;
    else if (e.kind === 'box_unreachable') summary.unreachable++;
    else {
      summary.wanOutages++;
      summary.wanDownMs += Math.max(0, e.to - Math.max(e.from, since));
    }
  }
  return summary;
}

/** "45 s", "12 min", "2 h 05", "3 j 4 h" */
export function formatOutageDuration(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000));
  if (s < 60) return `${s} s`;
  const min = Math.round(s / 60);
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  if (h < 24) return `${h} h ${String(min % 60).padStart(2, '0')}`;
  return `${Math.floor(h / 24)} j ${h % 24} h`;
}
