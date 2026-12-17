import React, { useEffect, useState, useSyncExternalStore } from 'react';
import { api } from '../../api/client';
import { logoUrl as buildLogoUrl, publicLogoToken } from '../../utils/logoDev';
import { useLanStore } from '../../stores/lanStore';
import { logoKey, isLocalLogo, resolveLogo } from '../../utils/deviceLogo';
import { deviceLogoView, type DeviceLogoView } from '../../utils/brandLogo';
import type { IconData, IconNode, IconSet } from '../../utils/iconSvg';
import { peekRemoteIcon, requestRemoteIcon, subscribeRemoteIcons } from '../../utils/remoteIcons';
import { brandDomains } from '../../utils/logoInference';
import { DeviceTypeIcon } from './DeviceTypeIcon';
import type { Device } from '../../types';

// ──── logo.dev integration ────
const token = publicLogoToken(
  document.querySelector<HTMLMetaElement>('meta[name="logo-dev-token"]')?.content
    ?? import.meta.env.VITE_LOGO_DEV_TOKEN
);
export const logoUrl = (domain: string, light = false) => buildLogoUrl(token, domain, light);

export { brandDomains };

export const hasLogoToken = Boolean(token);

function subscribe(listener: () => void) {
  window.addEventListener('storage', listener);
  window.addEventListener('device-logo-change', listener);
  return () => {
    window.removeEventListener('storage', listener);
    window.removeEventListener('device-logo-change', listener);
  };
}

export function useLocalLogo(device?: Device) {
  const key = device && logoKey(device);
  return useSyncExternalStore(subscribe, () => {
    try {
      const value = key && localStorage.getItem(key);
      return value && isLocalLogo(value) ? value : null;
    } catch { return null; }
  });
}

export function saveLocalLogo(device: Device, image: string | null) {
  if (image && isLocalLogo(image)) localStorage.setItem(logoKey(device), image);
  else localStorage.removeItem(logoKey(device));
  window.dispatchEvent(new Event('device-logo-change'));
}

export function deviceLogoChoiceView(device: Device | undefined, choice: string) {
  return deviceLogoView(token, device, choice);
}

// Bundled icon, drawn inline from its path data: no request, no innerHTML.
export function BundledIconSvg({ view, size, label }: {
  view: Extract<DeviceLogoView, { kind: 'icon' }>; size: number; label?: string;
}) {
  const { icon, color } = view;
  return <svg viewBox={`0 0 ${icon.width} ${icon.height}`} width={size} height={size} fill={color}
    fillRule={icon.rule} role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true}
    focusable="false" className="shrink-0 select-none pointer-events-none">
    {icon.paths.map((d, index) => <path key={index} d={d} />)}
  </svg>;
}

// Shapes of an icon from /api/icons, already filtered by parseIconBody: each one becomes a
// React element with allowed attributes only (no innerHTML).
export function IconNodesSvg({ nodes, width, height, color, size, label }: {
  nodes: IconNode[]; width: number; height: number; color: string; size: number; label?: string;
}) {
  return <svg viewBox={`0 0 ${width} ${height}`} width={size} height={size} fill="currentColor" style={{ color }}
    role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true}
    focusable="false" className="shrink-0 select-none pointer-events-none">
    {nodes.map((node, index) => React.createElement(node.tag, { key: index, ...node.props }))}
  </svg>;
}

async function fetchIcon(set: IconSet, name: string) {
  const response = await api.get<IconData>(`/api/icons/${set}/${name}`);
  return response.success && response.result ? response.result : null;
}

// State of an icon from /api/icons, loaded on first use.
export function useRemoteIcon(set: IconSet, name: string) {
  const state = useSyncExternalStore(subscribeRemoteIcons, () => peekRemoteIcon(set, name));
  useEffect(() => { requestRemoteIcon(set, name, fetchIcon); }, [set, name, state?.status]);
  return state ?? { status: 'loading' as const };
}

// A chosen icon outside the bundle, loaded from the server; the fallback (generic icon)
// is shown if it cannot be loaded.
export function RemoteIconSvg({ view, size, label, fallback }: {
  view: Extract<DeviceLogoView, { kind: 'remote' }>; size: number; label?: string; fallback: React.ReactNode;
}) {
  const state = useRemoteIcon(view.set, view.name);
  if (state.status === 'error') return <>{fallback}</>;
  if (state.status === 'loading') return <span aria-hidden="true" className="inline-block shrink-0" style={{ width: size, height: size }} />;
  const { icon } = state;
  return <IconNodesSvg nodes={icon.nodes} width={icon.width} height={icon.height} size={size}
    color={view.color} label={label ? icon.name : undefined} />;
}

// Icons fill their whole box; scaled down to match the padding of the type icons.
export const iconSize = (size: number) => Math.round(size * 0.86);

export function DeviceLogo({ device, size = 28 }: { device: Device; size?: number }) {
  const local = useLocalLogo(device);
  const choice = useLanStore(state => resolveLogo(state.logos ?? {}, logoKey(device), local));
  const view = deviceLogoChoiceView(device, choice);
  const url = view.kind === 'image' ? view.src : '';
  const [failedUrl, setFailedUrl] = useState('');
  useEffect(() => { setFailedUrl(''); }, [url]);
  const generic = <DeviceTypeIcon type={device.type} isRepeater={device.isRepeater} active={device.active} size={size} />;
  if (view.kind === 'icon') return <BundledIconSvg view={view} size={iconSize(size)} />;
  if (view.kind === 'remote') return <RemoteIconSvg view={view} size={iconSize(size)} fallback={generic} />;
  // No brand found, no key, or the image failed to load: show the generic type icon.
  if (!url || failedUrl === url) return generic;
  return <img key={url} src={url} alt="" width={size} height={size}
    className="object-contain rounded-sm select-none pointer-events-none" draggable={false}
    onError={() => setFailedUrl(url)} loading="lazy" />;
}
