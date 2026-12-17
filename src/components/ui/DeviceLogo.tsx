import React, { useEffect, useState, useSyncExternalStore } from 'react';
import { logoUrl as buildLogoUrl, publicLogoToken } from '../../utils/logoDev';
import { useLanStore } from '../../stores/lanStore';
import { logoKey, isLocalLogo, resolveLogo } from '../../utils/deviceLogo';
import { deviceLogoView, type DeviceLogoView } from '../../utils/brandLogo';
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

// Icons fill their whole box; scaled down to match the padding of the type icons.
export const iconSize = (size: number) => Math.round(size * 0.86);

export function DeviceLogo({ device, size = 28 }: { device: Device; size?: number }) {
  const local = useLocalLogo(device);
  const choice = useLanStore(state => resolveLogo(state.logos ?? {}, logoKey(device), local));
  const view = deviceLogoChoiceView(device, choice);
  const url = view.kind === 'image' ? view.src : '';
  const [failedUrl, setFailedUrl] = useState('');
  useEffect(() => { setFailedUrl(''); }, [url]);
  if (view.kind === 'icon') return <BundledIconSvg view={view} size={iconSize(size)} />;
  // No brand found, no key, or the image failed to load: show the generic type icon.
  if (!url || failedUrl === url) {
    return <DeviceTypeIcon type={device.type} isRepeater={device.isRepeater} active={device.active} size={size} />;
  }
  return <img key={url} src={url} alt="" width={size} height={size}
    className="object-contain rounded-sm select-none pointer-events-none" draggable={false}
    onError={() => setFailedUrl(url)} loading="lazy" />;
}
