import { useEffect, useState } from 'react';
import { api } from '../api/client';
import { API_ROUTES } from '../utils/constants';
import type { OutageHistory } from '../utils/outageSummary';

const REFRESH_MS = 60_000;

// The availability used to be kept in the browser only: drop that old copy
try {
  localStorage.removeItem('freebox-uptime-history');
} catch {
  // localStorage unavailable
}

/** Server-side outage readings, refreshed every minute */
export function useOutageHistory(): { data: OutageHistory | null; failed: boolean } {
  const [data, setData] = useState<OutageHistory | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        const res = await api.get<OutageHistory>(API_ROUTES.CONNECTION_OUTAGES);
        if (cancelled) return;
        if (res.success && res.result) {
          setData(res.result);
          setFailed(false);
        } else {
          setFailed(true);
        }
      } catch {
        if (!cancelled) setFailed(true);
      }
    };
    void load();
    const id = setInterval(load, REFRESH_MS);
    return () => {
      cancelled = true;
      clearInterval(id);
    };
  }, []);

  return { data, failed };
}
