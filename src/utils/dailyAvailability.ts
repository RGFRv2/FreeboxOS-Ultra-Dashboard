import { formatOutageDuration, rebootDownFrom, type OutageEvent, type OutageHistory } from './outageSummary';

export type DayStatus = 'up' | 'partial' | 'down' | 'unknown';

export interface DayAvailability {
  /** Local day, YYYY-MM-DD */
  date: string;
  /** Local midnight, epoch ms */
  start: number;
  /** Part of the day for which the state of the box is known */
  coveredMs: number;
  /** Part of the day the dashboard took readings: box and internet are known */
  watchedMs: number;
  /** Part of the day without readings since they started: dashboard off */
  unwatchedMs: number;
  downMs: number;
  reboots: number;
  /** 0-100 over the watched part, one decimal; null without any reading */
  availability: number | null;
  status: DayStatus;
  /** Known mostly through the box uptime, while the dashboard took no readings
   *  (off, or not started yet): the box was on, the internet was not watched */
  boxOnly: boolean;
}

export interface AvailabilitySummary {
  days: DayAvailability[];
  /** Over all watched time, one decimal; null without any reading */
  availability: number | null;
  /** Days with readings */
  daysWithData: number;
  /** Outages over the days shown: a restart and the internet outage it causes count once */
  outages: number;
  /** Total down time over the days shown */
  downMs: number;
  /** Most recent outage over the days shown; ongoing when the internet is still down */
  lastOutage: { from: number; to: number; ongoing: boolean } | null;
}

type Interval = [number, number];

function downIntervals(events: OutageEvent[], wanDownSince: number | null, now: number): Interval[] {
  const list = events.flatMap((e): Interval[] => {
    if (e.kind === 'unwatched') return [];
    if (e.kind !== 'box_reboot') return [[e.from, e.to]];
    return [[e.lastSeenAt === null ? e.bootAt : rebootDownFrom(e, events) ?? e.at, e.at]];
  });
  if (wanDownSince !== null) list.push([wanDownSince, now]);
  // Union: a restart and the internet outage it causes are one outage
  const sorted = list.filter(([a, b]) => b > a).sort((x, y) => x[0] - y[0]);
  const merged: Interval[] = [];
  for (const [a, b] of sorted) {
    const last = merged[merged.length - 1];
    if (last && a <= last[1]) last[1] = Math.max(last[1], b);
    else merged.push([a, b]);
  }
  return merged;
}

/**
 * When the box is known to have stayed on, from its uptime: from each boot to
 * the last contact before the next one. Holds without readings in between.
 */
function boxOnIntervals(history: OutageHistory): Interval[] {
  const reboots = history.events
    .filter((e): e is OutageEvent & { kind: 'box_reboot' } => e.kind === 'box_reboot')
    .sort((a, b) => a.at - b.at);
  const starts = [history.boxOnSince ?? (reboots.length ? reboots[0].lastSeenAt : history.bootAt), ...reboots.map((e) => e.bootAt)];
  const ends = [...reboots.map((e) => e.lastSeenAt), history.lastOkAt];
  return starts
    .map((start, i): Interval => [start ?? 0, start === null ? 0 : ends[i] ?? 0])
    .filter(([a, b]) => b > a);
}

const overlap = (a: number, b: number, c: number, d: number) => Math.max(0, Math.min(b, d) - Math.max(a, c));
const pct = (down: number, watched: number) =>
  watched > 0 ? Math.round((1 - down / watched) * 1000) / 10 : null;
const isoDay = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/**
 * Availability per local day, from the server readings: outages (restarts,
 * box unreachable, internet down) over the time with readings. Without
 * readings (before they started, dashboard off), the box uptime may still
 * prove that the box was on, but nothing is known about the internet: that
 * time is shown apart and left out of the percentage.
 */
export function computeDailyAvailability(history: OutageHistory, now: number, days = 30): AvailabilitySummary {
  const knownFrom = Math.min(history.monitoringSince, history.boxOnSince ?? Infinity, history.bootAt ?? Infinity);
  const down = downIntervals(history.events, history.wanDownSince, now);
  const gaps = history.events.flatMap((e): Interval[] => (e.kind === 'unwatched' ? [[e.from, e.to]] : []));
  const unwatched: Interval[] = [[knownFrom, history.monitoringSince], ...gaps];
  const boxOn = boxOnIntervals(history);
  const boxOnGaps = gaps
    .flatMap(([a, b]) => boxOn.map(([c, d]): Interval => [Math.max(a, c), Math.min(b, d)]))
    .filter(([a, b]) => b > a);
  const within = (list: Interval[], start: number, end: number) =>
    list.reduce((sum, [a, b]) => sum + overlap(a, b, start, end), 0);

  const today = new Date(now);
  const result: DayAvailability[] = [];
  let totalWatched = 0;
  let totalDown = 0;
  for (let i = days - 1; i >= 0; i--) {
    const startDate = new Date(today.getFullYear(), today.getMonth(), today.getDate() - i);
    const start = startDate.getTime();
    const end = new Date(today.getFullYear(), today.getMonth(), today.getDate() - i + 1).getTime();

    const watchedMs = overlap(knownFrom, now, start, end) - within(unwatched, start, end);
    const boxOnGapsMs = within(boxOnGaps, start, end);
    // Before the readings, knownFrom already is a boot of the box
    const boxOnMs = boxOnGapsMs + overlap(knownFrom, history.monitoringSince, start, end);
    const unwatchedMs = within(gaps, start, end);
    const downMs = within(down, Math.max(start, knownFrom), Math.min(end, now));
    const reboots = history.events.filter((e) => e.kind === 'box_reboot' && e.bootAt >= start && e.bootAt < end).length;
    const availability = pct(downMs, watchedMs);

    // An incident always shows; otherwise the day takes what fills most of it
    const unknownMs = unwatchedMs - boxOnGapsMs;
    const boxOnly = boxOnMs > 0 && boxOnMs >= unknownMs && (watchedMs === 0 || boxOnGapsMs >= watchedMs);
    let status: DayStatus = 'unknown';
    if (downMs > 0 || reboots > 0) {
      status = availability !== null && availability < 50 ? 'down' : 'partial';
    } else if (boxOnly || (watchedMs > 0 && watchedMs >= unknownMs)) {
      status = 'up';
    }
    totalWatched += watchedMs;
    totalDown += downMs;
    result.push({
      date: isoDay(startDate),
      start,
      coveredMs: watchedMs + boxOnMs,
      watchedMs,
      unwatchedMs,
      downMs,
      reboots,
      availability,
      status,
      boxOnly
    });
  }
  const windowStart = Math.max(result[0].start, knownFrom);
  const shown = down.filter(([a, b]) => overlap(a, b, windowStart, now) > 0);
  const last = shown[shown.length - 1];
  return {
    days: result,
    availability: pct(totalDown, totalWatched),
    daysWithData: result.filter((d) => d.watchedMs > 0).length,
    outages: shown.length,
    downMs: totalDown,
    lastOutage: last
      ? { from: last[0], to: Math.min(last[1], now), ongoing: history.wanDownSince !== null && last[1] >= now }
      : null
  };
}

const formatDay = (start: number): string =>
  new Date(start).toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' });

const formatTime = (ms: number): string =>
  new Date(ms).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });

/** Short outage summary under the grid: how many, how long, and the last one */
export function describeOutages(summary: AvailabilitySummary, days = 30): { total: string; last: string | null } {
  if (summary.daysWithData === 0) return { total: 'Pas encore de relevé', last: null };
  const period = summary.daysWithData < days ? `${summary.daysWithData} j relevés` : `${days} j`;
  if (summary.outages === 0) return { total: `Aucune coupure sur ${period}`, last: null };
  const count = summary.outages > 1 ? `${summary.outages} coupures` : '1 coupure';
  const total = `${count} sur ${period} · ${formatOutageDuration(summary.downMs)} au total`;
  const o = summary.lastOutage!;
  const last = o.ongoing
    ? `En cours depuis le ${formatDay(o.from)} à ${formatTime(o.from)}`
    : `Dernière : ${formatDay(o.from)} à ${formatTime(o.from)} · ${formatOutageDuration(o.to - o.from)}`;
  return { total, last };
}

/** Tooltip text for one day */
export function describeDay(day: DayAvailability): string {
  const date = formatDay(day.start);
  if (day.coveredMs === 0 && day.unwatchedMs === 0) return `${date} : pas de données`;
  if (day.watchedMs === 0 && day.unwatchedMs === 0) {
    return `${date} : box allumée (avant le début du relevé, internet non surveillé)`;
  }
  let state = `${day.availability}% disponible`;
  if (day.availability === null) {
    state = day.coveredMs === 0
      ? 'état de la box inconnu'
      : `box allumée ${day.coveredMs < day.unwatchedMs ? `au moins ${formatOutageDuration(day.coveredMs)}` : ''}`.trimEnd();
  }
  const parts = [`${date} : ${state}`];
  if (day.reboots > 0) parts.push(day.reboots > 1 ? `${day.reboots} redémarrages` : '1 redémarrage');
  if (day.downMs > 0) parts.push(`coupure ${formatOutageDuration(day.downMs)}`);
  if (day.unwatchedMs > 0) {
    parts.push(day.watchedMs > 0 ? `dashboard éteint ${formatOutageDuration(day.unwatchedMs)}` : 'dashboard éteint');
  }
  return parts.join(' · ');
}
