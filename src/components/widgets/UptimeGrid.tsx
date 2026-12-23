import React, { useMemo, useState } from 'react';
import { Clock, RefreshCw, HelpCircle } from 'lucide-react';
import { useOutageHistory } from '../../hooks/useOutageHistory';
import { computeDailyAvailability, describeDay, describeOutages } from '../../utils/dailyAvailability';

interface UptimeGridProps {
  uptimeSeconds?: number;
}

// Format uptime in human readable format
const formatUptime = (seconds: number): string => {
  const days = Math.floor(seconds / 86400);
  const hours = Math.floor((seconds % 86400) / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);

  if (days > 0) {
    return `${days}j ${hours}h ${minutes}m`;
  } else if (hours > 0) {
    return `${hours}h ${minutes}m`;
  } else {
    return `${minutes}m`;
  }
};

export const UptimeGrid: React.FC<UptimeGridProps> = ({
  uptimeSeconds
}) => {
  const { data } = useOutageHistory();
  // Touch screens have no hover: a tap shows the day's tooltip text below the grid
  const [dayInfo, setDayInfo] = useState('');
  // Recomputed when the readings refresh (every minute)
  const summary = useMemo(() => (data ? computeDailyAvailability(data, Date.now()) : null), [data]);

  // If no uptime data, show placeholder
  if (uptimeSeconds === undefined) {
    return (
      <div className="text-center py-4 text-gray-500">
        Données non disponibles
      </div>
    );
  }

  const uptimeFormatted = formatUptime(uptimeSeconds);
  const internetDown = data?.wanDownSince != null;

  return (
    <div className="flex flex-col gap-2">
      {/* Header with percentage and status */}
      <div className="flex justify-between items-center mb-2">
        <div className="flex items-center gap-3">
          <span className="text-3xl font-bold text-gray-200">
            {summary?.availability != null ? `${summary.availability}%` : '--'}
          </span>
          {summary && summary.daysWithData < 30 && (
            <span className="text-xs text-gray-500">({summary.daysWithData}j de données)</span>
          )}
        </div>
        <div className="flex items-center gap-2">
          <span className={`w-2 h-2 rounded-full animate-pulse ${internetDown ? 'bg-red-500' : 'bg-emerald-500'}`} />
          <span className={`text-xs ${internetDown ? 'text-red-400' : 'text-emerald-400'}`}>
            {internetDown ? 'Internet coupé' : 'Opérationnel'}
          </span>
        </div>
      </div>

      {/* Uptime grid */}
      <div className="grid grid-cols-10 gap-1.5">
        {(summary?.days ?? []).map((day) => (
          <div
            key={day.date}
            onPointerDown={(e) => {
              if (e.pointerType === 'touch') setDayInfo(describeDay(day));
            }}
            className={`h-7 rounded transition-all hover:scale-110 cursor-help flex items-center justify-center ${
              day.status === 'up'
                ? day.boxOnly
                  ? 'bg-emerald-500/40 hover:bg-emerald-400/60'
                  : 'bg-emerald-500/80 hover:bg-emerald-400'
                : day.status === 'partial'
                ? 'bg-orange-500/80 hover:bg-orange-400'
                : day.status === 'down'
                ? 'bg-red-500/80 hover:bg-red-400'
                : 'bg-gray-700/30 hover:bg-gray-600/50'
            }`}
            title={describeDay(day)}
          >
            {day.reboots > 0 && (
              <RefreshCw size={10} className="text-white/70" />
            )}
            {day.status === 'unknown' && (
              <HelpCircle size={10} className="text-white/30" />
            )}
          </div>
        ))}
      </div>

      {dayInfo && <p role="status" className="text-center text-xs text-gray-300">{dayInfo}</p>}

      {/* Labels */}
      <div className="flex justify-between text-[10px] text-gray-500 font-mono mt-1">
        <span>30 jours</span>
        <span>Aujourd'hui</span>
      </div>

      {/* Outages over the period, the details are in the Stats page */}
      {summary && (() => {
        const outages = describeOutages(summary);
        return (
          <div className="text-center text-xs text-gray-400 mt-1">
            <p>{outages.total}</p>
            {outages.last && <p className="text-gray-500">{outages.last}</p>}
          </div>
        );
      })()}

      {/* Current uptime */}
      <div className="flex items-center justify-center gap-2 mt-2 py-2 bg-[#1a1a1a] rounded-lg">
        <Clock size={14} className="text-emerald-500" />
        <span className="text-sm text-gray-300">Uptime actuel: <span className="font-semibold text-white">{uptimeFormatted}</span></span>
      </div>

      {/* Legend */}
      <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-[10px] text-gray-500 mt-1">
        <div className="flex items-center gap-1">
          <div className="w-3 h-3 rounded bg-emerald-500/80" />
          <span>OK</span>
        </div>
        {summary?.days.some((d) => d.boxOnly && d.status === 'up') && (
          <div className="flex items-center gap-1">
            <div className="w-3 h-3 rounded bg-emerald-500/40" />
            <span>Box allumée, non surveillée</span>
          </div>
        )}
        <div className="flex items-center gap-1">
          <div className="w-3 h-3 rounded bg-orange-500/80" />
          <span>Incident</span>
        </div>
        <div className="flex items-center gap-1">
          <div className="w-3 h-3 rounded bg-red-500/80" />
          <span>Hors ligne</span>
        </div>
        <div className="flex items-center gap-1">
          <div className="w-3 h-3 rounded bg-gray-700/30" />
          <span>Inconnu</span>
        </div>
      </div>
    </div>
  );
};
