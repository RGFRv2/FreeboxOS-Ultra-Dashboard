import React, { useEffect, useState, useSyncExternalStore } from 'react';
import { logoUrl as buildLogoUrl, publicLogoToken } from '../../utils/logoDev';
import { useLanStore } from '../../stores/lanStore';
import { deviceLogoSource, logoKey, isLocalLogo, resolveLogo } from '../../utils/deviceLogo';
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

export function deviceLogoUrl(device: Device | undefined, choice: string) {
  return deviceLogoSource(token, device, choice);
}

export function DeviceLogo({ device, size = 28 }: { device: Device; size?: number }) {
  const local = useLocalLogo(device);
  const choice = useLanStore(state => resolveLogo(state.logos ?? {}, logoKey(device), local));
  const url = deviceLogoUrl(device, choice);
  const [failedUrl, setFailedUrl] = useState('');
  useEffect(() => { setFailedUrl(''); }, [url]);
  // No key, no brand found, or the image failed to load: show the generic type icon.
  if (!url || failedUrl === url) {
    return <DeviceTypeIcon type={device.type} isRepeater={device.isRepeater} active={device.active} size={size} />;
  }
  return <img key={url} src={url} alt="" width={size} height={size}
    className="object-contain rounded-sm select-none pointer-events-none" draggable={false}
    onError={() => setFailedUrl(url)} loading="lazy" />;
}
