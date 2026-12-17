import React, { useRef, useState } from 'react';
import { ArrowUpCircle, X } from 'lucide-react';
import { usePolling } from '../../hooks/usePolling';
import { useAuthStore } from '../../stores/authStore';

type Update = { repository: string; version: string; installed: string };
type DashboardVersion = { build: string; update: Update | null };

const DISMISSED_KEY = 'dashboard-update-dismissed';
// Build of the page currently loaded; the server injects it in production only.
const loadedBuild = document.querySelector<HTMLMetaElement>('meta[name="dashboard-build"]')?.content;

const readDismissed = () => {
  try { return localStorage.getItem(DISMISSED_KEY) ?? ''; } catch { return ''; }
};

export function UpdateBanner() {
  const loggedIn = useAuthStore(state => state.isLoggedIn);
  const [version, setVersion] = useState<DashboardVersion | null>(null);
  const [dismissedBuild, setDismissedBuild] = useState('');
  const [dismissedUpdate, setDismissedUpdate] = useState(readDismissed);
  const pending = useRef(false);

  usePolling(async () => {
    if (pending.current || document.hidden) return;
    pending.current = true;
    try {
      const response = await fetch('/api/dashboard/version', {
        cache: 'no-store', credentials: 'same-origin', signal: AbortSignal.timeout(10_000),
      });
      if (!response.ok) return;
      const data: DashboardVersion = await response.json();
      if (typeof data?.build === 'string') setVersion(data);
    } catch {
      // The server can be briefly unreachable while Docker replaces it.
    } finally {
      pending.current = false;
    }
  }, { enabled: loggedIn && Boolean(loadedBuild), interval: 60_000 });

  if (!loggedIn || !version) return null;
  const refresh = version.build !== loadedBuild && dismissedBuild !== version.build;
  const update = version.update && dismissedUpdate !== version.update.version ? version.update : null;
  if (!refresh && !update) return null;

  const dismiss = () => {
    if (refresh) {
      setDismissedBuild(version.build);
      return;
    }
    if (!update) return;
    setDismissedUpdate(update.version);
    // Remembered per version so the banner does not come back on every load.
    try { localStorage.setItem(DISMISSED_KEY, update.version); } catch { /* private mode */ }
  };

  return (
    <aside id="dashboard-update" role="status"
      className="sticky top-0 z-[45] flex h-16 items-center justify-center gap-2 border-b border-blue-500/40 bg-[#10264a] px-3 text-xs text-blue-100 sm:h-12 sm:gap-4 sm:text-sm">
      <ArrowUpCircle size={18} className="hidden shrink-0 sm:block" />
      {refresh ? (
        <>
          <span>Mise à jour installée. Actualisez le tableau de bord.</span>
          <button className="shrink-0 rounded-md bg-blue-600 px-3 py-1.5 font-medium text-white hover:bg-blue-500"
            onClick={() => window.location.reload()}>Actualiser</button>
        </>
      ) : update && (
        <>
          <span>Version {update.version} disponible (installée : {update.installed})</span>
          <a className="shrink-0 font-medium underline underline-offset-4" target="_blank" rel="noopener noreferrer"
            href={`https://github.com/${update.repository}/releases/tag/v${update.version}`}>Voir sur GitHub</a>
        </>
      )}
      <button className="shrink-0 p-1 hover:text-white" aria-label="Masquer ce bandeau" onClick={dismiss}>
        <X size={16} />
      </button>
    </aside>
  );
}
