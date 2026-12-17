import fs from 'fs';
import path from 'path';
import { performance } from 'perf_hooks';
import { config } from '../config.js';
import { freeboxApi } from './freeboxApi.js';
import { normalizeSystemInfo } from './apiNormalizer.js';
import { openFreeboxSession } from './freeboxSession.js';
import { AuxBackoff } from './auxBackoff.js';
import {
  observeOutageSample,
  parseOutageHistory,
  parseTrackerState,
  pruneEvents,
  type OutageHistoryFile,
  type TrackerState
} from './outageTracker.js';

export const OUTAGE_POLL_INTERVAL_MS = 60_000;
/** While the box does not answer: date its return to within 10 s */
export const OUTAGE_RETRY_INTERVAL_MS = 10_000;

/** Error codes that mean the session is gone (box restarted, session expired) */
const SESSION_LOST = new Set(['auth_required', 'invalid_session']);
/** Error codes that mean the box did not answer properly */
const UNREACHABLE = new Set(['request_failed', 'invalid_response']);

type Sample =
  | { now: number; reachable: true; uptimeSec: number | null; wanUp: boolean | null }
  | { now: number; reachable: false };

function readIfExists(file: string): string {
  try {
    return fs.existsSync(file) ? fs.readFileSync(file, 'utf-8') : '';
  } catch (error) {
    console.error(`[Outages] Cannot read ${path.basename(file)}:`, error);
    return '';
  }
}

function writeAtomic(file: string, content: string): boolean {
  const tmp = `${file}.tmp`;
  try {
    fs.writeFileSync(tmp, content, { mode: 0o600 });
    fs.renameSync(tmp, file);
    return true;
  } catch (error) {
    console.error(`[Outages] Cannot save ${path.basename(file)}:`, error);
    return false;
  }
}

/**
 * Samples the box once a minute, whether or not a browser is open, and keeps
 * restarts, unreachable periods and internet outages next to the app token
 * (the data volume in Docker):
 * - .outage_history.json: the start of the monitoring (first sample) and the
 *   events, written at the first sample, then only when an event is added;
 * - .outage_state.json: the small tracker state, rewritten at every sample so
 *   the last contact before a power cut is known to the minute;
 * - .outage_monitor_paused: present after an explicit logout, so the monitor
 *   leaves the session closed, even if the other files are lost.
 */
class OutageMonitorService {
  private readonly historyPath: string;
  private readonly statePath: string;
  private readonly pausedPath: string;
  private history: OutageHistoryFile;
  /** False until the history file exists */
  private historySaved: boolean;
  /** False until the first sample of a new history sets monitoringSince */
  private monitoringStarted: boolean;
  private state: TrackerState;
  private paused: boolean;
  private timer: NodeJS.Timeout | null = null;
  private running = false;
  private readonly loginBackoff = new AuxBackoff(30_000, 5 * 60_000);

  constructor() {
    const dir = path.dirname(config.freebox.tokenFile);
    this.historyPath = path.join(dir, '.outage_history.json');
    this.statePath = path.join(dir, '.outage_state.json');
    this.pausedPath = path.join(dir, '.outage_monitor_paused');
    this.history = parseOutageHistory(readIfExists(this.historyPath), Date.now());
    this.historySaved = fs.existsSync(this.historyPath);
    this.monitoringStarted = this.historySaved;
    this.state = parseTrackerState(readIfExists(this.statePath));
    this.paused = fs.existsSync(this.pausedPath);
  }

  start(): void {
    if (this.timer) return;
    this.schedule(5_000);
  }

  private schedule(delayMs: number): void {
    this.timer = setTimeout(async () => {
      const sampled = await this.tick();
      this.schedule(sampled ? OUTAGE_POLL_INTERVAL_MS : OUTAGE_RETRY_INTERVAL_MS);
    }, delayMs);
    this.timer.unref();
  }

  /** The user logged in (true) or out (false) of the Freebox from the dashboard */
  setAutoLogin(enabled: boolean): void {
    this.paused = !enabled;
    try {
      if (enabled) {
        fs.rmSync(this.pausedPath, { force: true });
        this.loginBackoff.succeed();
      } else {
        fs.writeFileSync(this.pausedPath, '', { mode: 0o600 });
      }
    } catch (error) {
      console.error('[Outages] Cannot save the logout preference:', error);
    }
  }

  getHistory() {
    return {
      monitoringSince: this.history.monitoringSince,
      boxOnSince: this.history.boxOnSince ?? null,
      intervalSec: OUTAGE_POLL_INTERVAL_MS / 1000,
      active: !this.paused && freeboxApi.isRegistered(),
      lastOkAt: this.state.lastOkAt,
      bootAt: this.state.bootAt,
      wanDownSince: this.state.wanDownSince,
      events: [...this.history.events].reverse()
    };
  }

  private async ensureSession(): Promise<boolean> {
    if (freeboxApi.isLoggedIn()) return true;
    if (this.paused || !this.loginBackoff.canTry()) return false;
    try {
      await openFreeboxSession(() => !this.paused);
      this.loginBackoff.succeed();
      console.log('[Outages] Freebox session reopened');
      return true;
    } catch {
      this.loginBackoff.fail();
      return false;
    }
  }

  private record(sample: Sample): void {
    const { state, events } = observeOutageSample(this.state, { ...sample, mono: performance.now() });
    this.state = state;
    writeAtomic(this.statePath, JSON.stringify(state));
    if (!this.monitoringStarted) {
      this.monitoringStarted = true;
      // Monitoring really starts with the first sample, not when the server
      // started (it may wait hours for the app to be authorized)
      this.history = { ...this.history, monitoringSince: sample.now };
    }
    // The first boot time seen before the readings started, kept once
    let started = false;
    if (this.history.boxOnSince === undefined && state.bootAt !== null && state.bootAt < this.history.monitoringSince) {
      this.history = { ...this.history, boxOnSince: state.bootAt };
      started = true;
    }
    if (events.length) {
      this.history = {
        ...this.history,
        events: pruneEvents([...this.history.events, ...events], sample.now)
      };
      for (const e of events) console.log('[Outages] Recorded', e.kind);
    }
    if (events.length || started || !this.historySaved) {
      this.historySaved = writeAtomic(this.historyPath, JSON.stringify(this.history)) || this.historySaved;
    }
  }

  /**
   * Takes one sample. Returns false when the box could not be sampled while it
   * should have been (unreachable, session lost), so the next try comes sooner.
   */
  private async tick(): Promise<boolean> {
    if (this.running || this.paused || !freeboxApi.isRegistered()) return true;
    this.running = true;
    try {
      if (!(await this.ensureSession())) {
        if (this.paused) return true;
        // The box may simply be down: count it so the gap is recorded
        if (!(await this.boxAnswers())) {
          this.record({ now: Date.now(), reachable: false });
          return false;
        }
        if (this.state.failures > 0) {
          // It is back: reopen the session right away instead of waiting out the back-off
          this.loginBackoff.succeed();
          return false;
        }
        // The box is fine, the login is not (back-off, rights): no need to hurry
        return true;
      }

      const token = freeboxApi.getSessionToken();
      const sys = await freeboxApi.getSystemInfo(true);
      const now = Date.now();
      if (!sys.success) {
        if (UNREACHABLE.has(sys.error_code ?? '')) {
          this.record({ now, reachable: false });
        } else if (SESSION_LOST.has(sys.error_code ?? '')) {
          // Reopen it on the next tick, unless the browser already did
          freeboxApi.dropSession(token);
        }
        return false;
      }

      const uptime = normalizeSystemInfo((sys.result ?? {}) as Record<string, unknown>).uptime_val;
      const conn = await freeboxApi.getConnectionStatus(true);
      const wanState = conn.success ? (conn.result as { state?: unknown } | undefined)?.state : undefined;
      this.record({
        now,
        reachable: true,
        uptimeSec: typeof uptime === 'number' ? uptime : null,
        wanUp: typeof wanState === 'string' ? wanState === 'up' : null
      });
      return true;
    } catch (error) {
      console.error('[Outages] Sampling failed:', error);
      return false;
    } finally {
      this.running = false;
    }
  }

  /** Unauthenticated probe: does the box answer at all? */
  private async boxAnswers(): Promise<boolean> {
    const res = await freeboxApi.getApiVersion(true);
    return res.success;
  }
}

export const outageMonitor = new OutageMonitorService();
