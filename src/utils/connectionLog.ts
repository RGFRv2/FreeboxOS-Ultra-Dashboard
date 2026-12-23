import { formatBitrate } from './constants';
import type { LogEntry } from '../types';

// Entry of the Freebox API /connection/logs/. Real boxes send no `msg`:
// a `link` entry describes the physical line, a `conn` entry the internet
// connection on top of it.
export interface RawConnectionLog {
  id?: number;
  date: number;
  type: string;
  state?: string;
  link?: string;
  conn?: string;
  bw_down?: number;
  bw_up?: number;
  msg?: string;
}

const LINK_STATES: Record<string, string> = {
  up: 'monté',
  down: 'coupé',
  training: 'en synchronisation'
};

function formatBandwidth(log: RawConnectionLog): string {
  const parts = [
    log.bw_down ? `${formatBitrate(log.bw_down)} ↓` : '',
    log.bw_up ? `${formatBitrate(log.bw_up)} ↑` : ''
  ].filter(Boolean);
  return parts.length ? ` (${parts.join(' / ')})` : '';
}

/** Text shown in the history for one connection log entry */
export function formatConnectionLogMessage(log: RawConnectionLog): string {
  if (log.msg) return log.msg;
  if (log.type === 'link' && log.link) {
    const name = `Lien ${log.link.toUpperCase()}`;
    const state = log.state ? LINK_STATES[log.state] : undefined;
    if (!state) return name;
    return `${name} ${state}${log.state === 'up' ? formatBandwidth(log) : ''}`;
  }
  if (log.type === 'conn') {
    if (log.state === 'up') return 'Connexion Internet établie';
    if (log.state === 'down') return 'Connexion Internet perdue';
  }
  return 'Événement réseau';
}

/** Severity and icon of a connection log entry in the history widget */
export function connectionLogStyle(log: RawConnectionLog): Pick<LogEntry, 'type' | 'icon'> {
  if (log.type === 'error') return { type: 'error' };
  if (log.state === 'down' || log.type === 'down') return { type: 'warning', icon: 'wifi-off' };
  if (log.state === 'up' || log.type === 'up') return { type: 'success' };
  if (log.type === 'warning') return { type: 'warning' };
  return { type: 'info', icon: 'refresh' };
}

/** The `count` most recent entries, newest first (the API lists oldest first) */
export function latestConnectionLogs(logs: RawConnectionLog[], count: number): RawConnectionLog[] {
  return [...logs].sort((a, b) => b.date - a.date).slice(0, count);
}
