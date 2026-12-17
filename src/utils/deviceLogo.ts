import type { Device } from '../types';
import { logoUrl } from './logoDev';
import { inferLogoDomain } from './logoInference';

export function logoKey(device: Pick<Device, 'id' | 'mac'>) {
  const mac = device.mac?.replace(/[:-]/g, '').toLowerCase();
  return 'freebox:logo:' + (mac && /^[0-9a-f]{12}$/.test(mac) ? mac : 'id:' + device.id);
}

export function normalizeDomain(value: string) {
  if (value.length > 270) return '';
  const domain = value.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/$/, '');
  return domain.length <= 253 && /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(domain)
    ? domain : '';
}

export function isLocalLogo(value: string) {
  return /^data:image\/(png|jpeg|webp);base64,/.test(value);
}

export type LogoPreferences = Record<string, string>;

export function isSharedLogo(value: unknown): value is string {
  return typeof value === 'string' && (value === 'generic' || value === 'auto' ||
    (value.length > 0 && value === normalizeDomain(value)));
}

export function resolveLogo(preferences: LogoPreferences, key: string, local?: string | null) {
  if (local && isLocalLogo(local)) return local;
  return preferences[key] ?? preferences.default ?? 'auto';
}

// Domains that look better with theme=dark (dark logos on dark bg)
const LIGHT_THEME_DOMAINS = new Set(['apple.com', 'samsung.com']);

// Image to show for a logo choice, or '' for the generic icon. Without a valid public key
// (see publicLogoToken) no logo.dev URL is built: only a local image can still be shown.
// logo.dev only ever receives a brand domain, never a device name, IP or MAC address.
export function deviceLogoSource(token: string, device: Device | undefined, choice: string) {
  if (isLocalLogo(choice)) return choice;
  if (!token || choice === 'generic') return '';
  const domain = choice === 'auto'
    ? !device || device.isRepeater ? null
      : inferLogoDomain(device.logoHints ?? { names: [device.name], vendor: device.vendor })
    : normalizeDomain(choice);
  return domain ? logoUrl(token, domain, LIGHT_THEME_DOMAINS.has(domain)) : '';
}
