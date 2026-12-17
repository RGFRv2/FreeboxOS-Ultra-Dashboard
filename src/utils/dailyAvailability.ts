import { formatOutageDuration, type OutageEvent, type OutageHistory } from './outageSummary';

export type DayStatus = 'up' | 'partial' | 'down' | 'unknown';

export interface DayAvailability {
  /** Local day, YYYY-MM-DD */
  date: string;
  /** Local midnight, epoch ms */
  start: number;
  /** Part of the day for which the state is known */
  coveredMs: number;
  downMs: number;
  reboots: number;
  /** 0-100 over the covered part, one decimal; null when nothing is known */
  availability: number | null;
  status: DayStatus;
  /** Known only through the box uptime, before the dashboard started its readings:
   *  the box was on, the internet link was not watched */
  boxOnly: boolean;
}

export interface AvailabilitySummary {
  days: DayAvailability[];
  /** Over all covered time, one decimal; null when nothing is known */
  availability: number | null;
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
  const list: Interval[] = events.map((e): Interval => {
    if (e.kind === 'box_reboot') return [e.lastSeenAt ?? e.bootAt, e.at];
    return [e.from, e.to];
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

const overlap = (a: number, b: number, c: number, d: number) => Math.max(0, Math.min(b, d) - Math.max(a, c));
const pct = (down: number, covered: number) =>
  covered > 0 ? Math.round((1 - down / covered) * 1000) / 10 : null;
const isoDay = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/**
 * Availability per local day, from the server readings: outages (restarts,
 * box unreachable, internet down) over the known time. The known time runs
 * from the start of the readings, or earlier from a boot of the box seen by
 * the readings (its uptime proves it stayed on since), to now.
 */
export function computeDailyAvailability(history: OutageHistory, now: number, days = 30): AvailabilitySummary {
  const knownFrom = Math.min(history.monitoringSince, history.boxOnSince ?? Infinity, history.bootAt ?? Infinity);
  const down = downIntervals(history.events, history.wanDownSince, now);

  const today = new Date(now);
  const result: DayAvailability[] = [];
  let totalCovered = 0;
  let totalDown = 0;
  for (let i = days - 1; i >= 0; i--) {
    const startDate = new Date(today.getFullYear(), today.getMonth(), today.getDate() - i);
    const start = startDate.getTime();
    const end = new Date(today.getFullYear(), today.getMonth(), today.getDate() - i + 1).getTime();

    const coveredMs = overlap(knownFrom, now, start, end);
    const downMs = down.reduce((sum, [a, b]) => sum + overlap(a, b, Math.max(start, knownFrom), Math.min(end, now)), 0);
    const reboots = history.events.filter((e) => e.kind === 'box_reboot' && e.at >= start && e.at < end).length;
    const availability = pct(downMs, coveredMs);

    let status: DayStatus = 'unknown';
    if (availability !== null) {
      status = downMs === 0 && reboots === 0 ? 'up' : availability < 50 ? 'down' : 'partial';
    }
    totalCovered += coveredMs;
    totalDown += downMs;
    result.push({
      date: isoDay(startDate),
      start,
      coveredMs,
      downMs,
      reboots,
      availability,
      status,
      boxOnly: coveredMs > 0 && end <= history.monitoringSince
    });
  }
  const windowStart = Math.max(result[0].start, knownFrom);
  const shown = down.filter(([a, b]) => overlap(a, b, windowStart, now) > 0);
  const last = shown[shown.length - 1];
  return {
    days: result,
    availability: pct(totalDown, totalCovered),
    daysWithData: result.filter((d) => d.status !== 'unknown').length,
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
  if (day.status === 'unknown') return `${date} : pas de données`;
  if (day.boxOnly) return `${date} : box allumée (avant le début du relevé, internet non surveillé)`;
  const parts = [`${date} : ${day.availability}% disponible`];
  if (day.reboots > 0) parts.push(day.reboots > 1 ? `${day.reboots} redémarrages` : '1 redémarrage');
  if (day.downMs > 0) parts.push(`coupure ${formatOutageDuration(day.downMs)}`);
  return parts.join(' · ');
}
