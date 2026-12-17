import React, { useEffect, useMemo, useState } from 'react';
import { Power, WifiOff, Unplug, AlertTriangle } from 'lucide-react';
import { api } from '../../api/client';
import { API_ROUTES } from '../../utils/constants';
import {
  formatOutageDuration,
  outageDurationMs,
  outageEnd,
  summarizeOutages,
  type OutageEvent,
  type OutageHistory as OutageHistoryData
} from '../../utils/outageSummary';

const REFRESH_MS = 60_000;
const MAX_ROWS = 30;

const formatDateTime = (ms: number) =>
  new Date(ms).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' });
const formatTime = (ms: number) =>
  new Date(ms).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
// Restarts last a minute or two: minutes alone would show the same time three times
const formatTimeSec = (ms: number) =>
  new Date(ms).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', second: '2-digit' });

// endUnknown: the dashboard stopped watching while it lasted
const span = (e: { from: number; to: number; endUnknown?: true }) =>
  e.endUnknown
    ? `${formatDateTime(e.from)} → au moins ${formatTime(e.to)} (relevé interrompu, fin inconnue)`
    : `${formatDateTime(e.from)} → ${formatTime(e.to)}`;

function describe(e: OutageEvent): { icon: React.ElementType; color: string; title: string; detail: string } {
  switch (e.kind) {
    case 'box_reboot':
      return {
        icon: Power,
        color: 'text-orange-400',
        title: 'Redémarrage de la box',
        detail: e.lastSeenAt !== null
          ? `${new Date(e.lastSeenAt).toLocaleDateString('fr-FR')} · dernier contact ${formatTimeSec(e.lastSeenAt)} · démarrée à ${formatTimeSec(e.bootAt)} · de retour à ${formatTimeSec(e.at)}`
          : `Démarrée le ${formatDateTime(e.bootAt)} · de retour à ${formatTimeSec(e.at)}`
      };
    case 'box_unreachable':
      return {
        icon: Unplug,
        color: 'text-yellow-400',
        title: 'Box injoignable depuis le dashboard',
        detail: span(e)
      };
    case 'wan_down':
      return {
        icon: WifiOff,
        color: 'text-red-400',
        title: 'Coupure internet',
        detail: span(e)
      };
  }
}

export const OutageHistory: React.FC = () => {
  const [data, setData] = useState<OutageHistoryData | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        const res = await api.get<OutageHistoryData>(API_ROUTES.CONNECTION_OUTAGES);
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

  const summary = useMemo(() => (data ? summarizeOutages(data.events, Date.now()) : null), [data]);

  return (
    <div className="bg-[#121212] rounded-xl p-6 border border-gray-800">
      <div className="flex flex-wrap items-baseline justify-between gap-2 mb-4">
        <h3 className="text-lg font-semibold text-white">Coupures et redémarrages</h3>
        {data && (
          <span className="text-xs text-gray-500">
            Relevé chaque minute (toutes les 10 s pendant une coupure) depuis le {formatDateTime(data.monitoringSince)}
          </span>
        )}
      </div>

      {failed && !data && <p className="text-sm text-gray-500">Historique indisponible.</p>}

      {data && !data.active && (
        <p className="text-sm text-gray-500 mb-4">
          Relevé en pause : il reprend à la prochaine connexion du dashboard à la Freebox.
        </p>
      )}

      {data?.wanDownSince && (
        <div className="flex items-center gap-2 mb-4 px-3 py-2 rounded-lg bg-red-900/20 border border-red-900/40 text-red-300 text-sm">
          <AlertTriangle size={16} />
          Internet coupé depuis {formatTime(data.wanDownSince)} ({formatOutageDuration(Date.now() - data.wanDownSince)})
        </div>
      )}

      {summary && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-4">
          <div className="bg-[#1a1a1a] rounded-lg p-3">
            <div className="text-xs text-gray-500">Redémarrages (30 j)</div>
            <div className="text-xl font-bold text-white">{summary.reboots}</div>
          </div>
          <div className="bg-[#1a1a1a] rounded-lg p-3">
            <div className="text-xs text-gray-500">Coupures internet (30 j)</div>
            <div className="text-xl font-bold text-white">
              {summary.wanOutages}
              {summary.wanOutages > 0 && (
                <span className="ml-2 text-sm font-normal text-gray-400">
                  {formatOutageDuration(summary.wanDownMs)} au total
                </span>
              )}
            </div>
          </div>
          <div className="bg-[#1a1a1a] rounded-lg p-3">
            <div className="text-xs text-gray-500">Box injoignable (30 j)</div>
            <div className="text-xl font-bold text-white">{summary.unreachable}</div>
          </div>
        </div>
      )}

      {data && data.events.length === 0 && (
        <p className="text-sm text-gray-500">Aucune coupure ni aucun redémarrage relevé pour l'instant.</p>
      )}

      {data && data.events.length > 0 && (
        <ul className="divide-y divide-gray-800">
          {data.events.slice(0, MAX_ROWS).map((e) => {
            const { icon: Icon, color, title, detail } = describe(e);
            const duration = outageDurationMs(e);
            return (
              <li key={`${e.kind}-${outageEnd(e)}`} className="flex items-center gap-3 py-2">
                <Icon size={18} className={`shrink-0 ${color}`} />
                <div className="min-w-0 flex-1">
                  <div className="text-sm text-white">{title}</div>
                  <div className="text-xs text-gray-500 truncate">{detail}</div>
                </div>
                {duration !== null && (
                  <span
                    className="text-sm font-mono text-gray-300 whitespace-nowrap"
                    title={e.kind === 'box_reboot' ? 'Au plus : du dernier contact au retour de la box' : undefined}
                  >
                    {e.kind === 'box_reboot' ? '≤ ' : e.endUnknown ? '≥ ' : ''}{formatOutageDuration(duration)}
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
};
