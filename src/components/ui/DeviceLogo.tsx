import React, { useEffect, useState, useSyncExternalStore } from 'react';
import { logoUrl as buildLogoUrl, publicLogoToken } from '../../utils/logoDev';
import { useLanStore } from '../../stores/lanStore';
import { logoKey, normalizeDomain, isLocalLogo, resolveLogo } from '../../utils/deviceLogo';
import { DeviceTypeIcon } from './DeviceTypeIcon';
import type { Device } from '../../types';

// ──── logo.dev integration ────
const token = publicLogoToken(
  document.querySelector<HTMLMetaElement>('meta[name="logo-dev-token"]')?.content
    ?? import.meta.env.VITE_LOGO_DEV_TOKEN
);
export const logoUrl = (domain: string, light = false) => buildLogoUrl(token, domain, light);

// Domains that look better with theme=light (dark logos on dark bg)
const LIGHT_THEME_DOMAINS = new Set(['apple.com', 'samsung.com']);

const BRAND_MAP: [RegExp, string][] = [
  [/apple|iphone|ipad|macbook|mac-?mini|mac-?pro|mac-?studio|imac|airpods|homepod|apple\s?tv/, 'apple.com'],
  [/samsung|galaxy/,       'samsung.com'],
  [/google|pixel|nest|chromecast/, 'google.com'],
  [/huawei/,               'huawei.com'],
  [/honor/,                'honor.com'],
  [/xiaomi|redmi|poco/,    'xiaomi.com'],
  [/oneplus/,              'oneplus.com'],
  [/sony|playstation|ps[45]/, 'sony.com'],
  [/microsoft|xbox|surface/, 'microsoft.com'],
  [/nintendo|switch/,      'nintendo.com'],
  [/raspberry|pi[0-9]/,    'raspberrypi.com'],
  [/docker/,               'docker.com'],
  [/proxmox/,              'proxmox.com'],
  [/synology/,             'synology.com'],
  [/qnap/,                 'qnap.com'],
  [/ubiquiti|unifi|usw|uap/, 'ui.com'],
  [/tp-?link|archer|deco/, 'tp-link.com'],
  [/netgear/,              'netgear.com'],
  [/asus/,                 'asus.com'],
  [/dell/,                 'dell.com'],
  [/hp\b|hewlett/,         'hp.com'],
  [/lenovo|thinkpad/,      'lenovo.com'],
  [/fujitsu/,              'fujitsu.com'],
  [/epson/,                'epson.com'],
  [/brother/,              'brother.com'],
  [/canon/,                'canon.com'],
  [/roborock/,             'roborock.com'],
  [/irobot|roomba/,        'irobot.com'],
  [/dreame/,               'dreametech.com'],
  [/aqara/,                'aqara.com'],
  [/reolink/,              'reolink.com'],
  [/hikvision/,            'hikvision.com'],
  [/ezviz/,                'ezviz.com'],
  [/eufy/,                 'eufy.com'],
  [/\bring\b/,             'ring.com'],
  [/arlo/,                 'arlo.com'],
  [/somfy/,                'somfy.com'],
  [/shelly/,               'shelly.com'],
  [/netatmo/,              'netatmo.com'],
  [/tuya/,                 'tuya.com'],
  [/\btado\b/,             'tado.com'],
  [/legrand/,              'legrand.com'],
  [/enedis|linky/,         'enedis.fr'],
  [/nvidia|shield/,        'nvidia.com'],
  [/amazon|alexa|echo|kindle|fire\s?tv/, 'amazon.com'],
  [/sonos/,                'sonos.com'],
  [/philips|hue/,          'philips.com'],
  [/lg\b/,                 'lg.com'],
  [/bose/,                 'bose.com'],
  [/roku/,                 'roku.com'],
  [/tesla/,                'tesla.com'],
  [/immich/,               'immich.app'],
  [/tailscale/,            'tailscale.com'],
  [/plex/,                 'plex.tv'],
  [/jellyfin/,             'jellyfin.org'],
  [/home-?assistant|hass/, 'home-assistant.io'],
  [/freebox|free\.fr/,     'free.fr'],
];
export const brandDomains = BRAND_MAP.map(([, domain]) => domain).sort();

// Map device name / vendor / type to a logo.dev domain
export function getLogoDomain(name: string, vendor?: string, type?: string): string | null {
  const lower = `${name} ${vendor || ''}`.toLowerCase();

  for (const [re, domain] of BRAND_MAP) {
    if (re.test(lower)) return domain;
  }

  // Fallback by device type
  if (type === 'tv') return 'samsung.com';
  if (type === 'car') return 'tesla.com';

  return null;
}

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
  if (isLocalLogo(choice)) return choice;
  const domain = choice === 'auto'
    ? !device || device.isRepeater ? null : getLogoDomain(device.name, device.vendor, device.type)
    : normalizeDomain(choice);
  return domain ? logoUrl(domain, LIGHT_THEME_DOMAINS.has(domain)) : '';
}

export function DeviceLogo({ device, size = 28 }: { device: Device; size?: number }) {
  const local = useLocalLogo(device);
  const choice = useLanStore(state => resolveLogo(state.logos ?? {}, logoKey(device), local));
  const url = deviceLogoUrl(device, choice);
  const [failedUrl, setFailedUrl] = useState('');
  useEffect(() => { setFailedUrl(''); }, [url]);
  if (!url || failedUrl === url) {
    return <DeviceTypeIcon type={device.type} isRepeater={device.isRepeater} active={device.active} size={size} />;
  }
  return <img key={url} src={url} alt="" width={size} height={size}
    className="object-contain rounded-sm select-none pointer-events-none" draggable={false}
    onError={() => setFailedUrl(url)} loading="lazy" />;
}
