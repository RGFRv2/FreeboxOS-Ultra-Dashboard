import fs from 'fs';
import path from 'path';
import { config } from '../config.js';
import { freeboxApi } from './freeboxApi.js';
import { normalizeSystemInfo } from './apiNormalizer.js';
import { openFreeboxSession } from './freeboxSession.js';
import { AuxBackoff } from './auxBackoff.js';
import {
  observeOutageSample,
  parseOutageHistory,
  pruneEvents,
  type OutageHistoryFile,
  type OutageSample
} from './outageTracker.js';

export const OUTAGE_POLL_INTERVAL_MS = 60_000;

/** Error codes that mean the session is gone (box restarted, session expired) */
const SESSION_LOST = new Set(['auth_required', 'invalid_session']);
/** Error codes that mean the box did not answer properly */
const UNREACHABLE = new Set(['request_failed', 'invalid_response']);

/**
 * Samples the box once a minute, whether or not a browser is open, and keeps
 * restarts, unreachable periods and internet outages in a file next to the
 * app token (the data volume in Docker).
 */
class OutageMonitorService {
  private readonly filePath: string;
  private data: OutageHistoryFile;
  private timer: NodeJS.Timeout | null = null;
  private running = false;
  private readonly loginBackoff = new AuxBackoff(30_000, 5 * 60_000);

  constructor() {
    this.filePath = path.join(path.dirname(config.freebox.tokenFile), '.outage_history.json');
    this.data = this.load();
  }

  private load(): OutageHistoryFile {
    const now = Date.now();
    try {
      if (fs.existsSync(this.filePath)) {
        return parseOutageHistory(fs.readFileSync(this.filePath, 'utf-8'), now);
      }
    } catch (error) {
      console.error('[Outages] Cannot read history, starting a new one:', error);
    }
    return parseOutageHistory('', now);
  }

  private save(): void {
    const tmp = `${this.filePath}.tmp`;
    try {
      fs.writeFileSync(tmp, JSON.stringify(this.data), { mode: 0o600 });
      fs.renameSync(tmp, this.filePath);
    } catch (error) {
      console.error('[Outages] Cannot save history:', error);
    }
  }

  start(): void {
    if (this.timer) return;
    this.timer = setInterval(() => void this.tick(), OUTAGE_POLL_INTERVAL_MS);
    this.timer.unref();
    setTimeout(() => void this.tick(), 5_000).unref();
  }

  /** The user logged in or out of the Freebox from the dashboard */
  setAutoLogin(enabled: boolean): void {
    if (this.data.autoLogin === enabled) return;
    this.data.autoLogin = enabled;
    if (enabled) this.loginBackoff.succeed();
    this.save();
  }

  getHistory() {
    return {
      monitoringSince: this.data.monitoringSince,
      intervalSec: OUTAGE_POLL_INTERVAL_MS / 1000,
      active: this.data.autoLogin && freeboxApi.isRegistered(),
      lastOkAt: this.data.state.lastOkAt,
      bootAt: this.data.state.bootAt,
      wanDownSince: this.data.state.wanDownSince,
      events: [...this.data.events].reverse()
    };
  }

  private async ensureSession(): Promise<boolean> {
    if (freeboxApi.isLoggedIn()) return true;
    if (!this.data.autoLogin || !this.loginBackoff.canTry()) return false;
    try {
      await openFreeboxSession();
      this.loginBackoff.succeed();
      console.log('[Outages] Freebox session reopened');
      return true;
    } catch {
      this.loginBackoff.fail();
      return false;
    }
  }

  private record(sample: OutageSample): void {
    const { state, events } = observeOutageSample(this.data.state, sample);
    this.data.state = state;
    if (events.length) {
      this.data.events = pruneEvents([...this.data.events, ...events], sample.now);
      for (const e of events) console.log('[Outages] Recorded', e.kind);
    }
    this.save();
  }

  private async tick(): Promise<void> {
    if (this.running || !freeboxApi.isRegistered()) return;
    this.running = true;
    try {
      if (!(await this.ensureSession())) {
        if (!this.data.autoLogin) return;
        // The box may simply be down: count it so the gap is recorded
        if (!(await this.boxAnswers())) {
          this.record({ now: Date.now(), reachable: false });
        } else if (this.data.state.failures > 0) {
          // It is back: reopen the session right away instead of waiting out the back-off
          this.loginBackoff.succeed();
        }
        return;
      }

      const sys = await freeboxApi.getSystemInfo(true);
      const now = Date.now();
      if (!sys.success) {
        if (UNREACHABLE.has(sys.error_code ?? '')) {
          this.record({ now, reachable: false });
        } else if (SESSION_LOST.has(sys.error_code ?? '')) {
          // Reopen the session on the next tick; the boot time will tell if the box restarted
          await freeboxApi.logout().catch(() => undefined);
        }
        return;
      }

      const uptime = normalizeSystemInfo((sys.result ?? {}) as Record<string, unknown>).uptime_val;
      const conn = await freeboxApi.getConnectionStatus(true);
      const state = conn.success ? (conn.result as { state?: unknown } | undefined)?.state : undefined;
      this.record({
        now,
        reachable: true,
        uptimeSec: typeof uptime === 'number' ? uptime : null,
        wanUp: typeof state === 'string' ? state === 'up' : null
      });
    } catch (error) {
      console.error('[Outages] Sampling failed:', error);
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
