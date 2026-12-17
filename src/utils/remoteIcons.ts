// Icons fetched from /api/icons, kept for the whole session: each chosen icon is requested
// once (the browser also caches the response), and search results are reused as is.
import { parseIconBody, type IconData, type IconNode, type IconSet } from './iconSvg';

export interface LoadedIcon extends IconData {
  nodes: IconNode[];
}

export type RemoteIconState =
  | { status: 'loading' }
  | { status: 'ready'; icon: LoadedIcon }
  | { status: 'error'; retryAt: number };

// A failed icon (server unreachable, icon removed) is asked again a minute later at most.
const RETRY_MS = 60_000;
const LOADING: RemoteIconState = { status: 'loading' };
const states = new Map<string, RemoteIconState>();
const listeners = new Set<() => void>();

const keyOf = (set: IconSet, name: string) => `${set}:${name}`;

function update(key: string, state: RemoteIconState) {
  states.set(key, state);
  listeners.forEach(listener => listener());
}

// An icon received from the server, checked again before it can be drawn.
export function loadIcon(data: IconData): LoadedIcon | null {
  const nodes = parseIconBody(data.body);
  return nodes ? { ...data, nodes } : null;
}

// Keeps search results so that choosing one needs no further request.
export function rememberIcon(icon: LoadedIcon) {
  const key = keyOf(icon.set, icon.name);
  if (states.get(key)?.status !== 'ready') update(key, { status: 'ready', icon });
}

export function subscribeRemoteIcons(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function peekRemoteIcon(set: IconSet, name: string): RemoteIconState | undefined {
  return states.get(keyOf(set, name));
}

// Starts loading an icon unless it is loaded, loading, or failed less than a minute ago.
export function requestRemoteIcon(
  set: IconSet, name: string, fetchIcon: (set: IconSet, name: string) => Promise<IconData | null>,
) {
  const key = keyOf(set, name);
  const state = states.get(key);
  if (state && (state.status !== 'error' || Date.now() < state.retryAt)) return;
  update(key, LOADING);
  const failed = () => update(key, { status: 'error', retryAt: Date.now() + RETRY_MS });
  fetchIcon(set, name)
    .then(data => {
      const icon = data && data.set === set ? loadIcon(data) : null;
      if (icon) update(key, { status: 'ready', icon });
      else failed();
    })
    .catch(failed);
}
