import type { Device } from '../types';
import { logoUrl } from './logoDev';
import { inferLogoDomain } from './logoInference';
import { isIconName, isIconSet, type IconSet } from './iconSvg';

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

// Color of a chosen icon: the brand color when known (made readable), the theme gray,
// or a custom color drawn as is.
export type IconColor = 'brand' | 'theme' | `#${string}`;
export interface IconChoice {
  set: IconSet;
  name: string;
  color: IconColor;
}

export function normalizeHexColor(value: unknown): `#${string}` | null {
  return typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value) ? `#${value.slice(1).toLowerCase()}` : null;
}

// An icon picked in the search is stored as "icon:cbi:<name>" (brand color, or the theme
// gray when the icon has none), "icon:cbi:<name>:theme" or "icon:cbi:<name>:#rrggbb".
const ICON_CHOICE = /^icon:([a-z-]{1,16}):([a-z0-9-]{1,64})(?::(theme|#[0-9a-f]{6}))?$/;

export function parseIconChoice(value: unknown): IconChoice | null {
  if (typeof value !== 'string' || value.length > 100) return null;
  const match = ICON_CHOICE.exec(value);
  if (!match || !isIconSet(match[1]) || !isIconName(match[2])) return null;
  return { set: match[1], name: match[2], color: (match[3] ?? 'brand') as IconColor };
}

export function formatIconChoice(choice: IconChoice) {
  const color = choice.color === 'brand' || choice.color === 'theme' ? choice.color : normalizeHexColor(choice.color);
  if (!isIconSet(choice.set) || !isIconName(choice.name) || !color) return '';
  return `icon:${choice.set}:${choice.name}` + (color === 'brand' ? '' : ':' + color);
}

export function isSharedLogo(value: unknown): value is string {
  return typeof value === 'string' && (value === 'generic' || value === 'auto' ||
    parseIconChoice(value) !== null || (value.length > 0 && value === normalizeDomain(value)));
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
