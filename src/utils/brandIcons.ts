// Brands drawn with custom-brand-icons (cbi): their logo in cbi, keyed by the brand
// domain of inferLogoDomain, and their color.
import { PRODUCT_RULES, productIconNames } from './productInference';

export interface Brand {
  title: string;
  // Official brand color, made readable on the dark cards by readableLogoColor.
  hex?: string;
  // Brand logo in custom-brand-icons, used when no product icon matches.
  icon?: string;
}

// Colors are the "hex" values of Simple Icons 16.40.0 (data/simple-icons.json, CC0-1.0,
// https://github.com/simple-icons/simple-icons): only these data, none of its icons.
// No automatic Xbox, Nintendo or Fire TV logo: their cbi icons can still be chosen by hand.
export const BRANDS: Record<string, Brand> = {
  'amazon.com': { title: 'Amazon', icon: 'amazon-logo' },
  'apple.com': { title: 'Apple', hex: '#000000', icon: 'apple' },
  'aqara.com': { title: 'Aqara', icon: 'aqara' },
  'asus.com': { title: 'ASUS', hex: '#000000', icon: 'asus-new' },
  'avm.de': { title: 'AVM', hex: '#E2001A' },
  'dreametech.com': { title: 'Dreame', icon: 'dreame-logo' },
  'epson.com': { title: 'Epson', hex: '#003399', icon: 'epson' },
  'ezviz.com': { title: 'EZVIZ', icon: 'ezviz' },
  'google.com': { title: 'Google', hex: '#4285F4', icon: 'google-logo-circle' },
  'honor.com': { title: 'Honor', hex: '#000000', icon: 'honor' },
  'huawei.com': { title: 'Huawei', hex: '#FF0000', icon: 'huawei' },
  'immich.app': { title: 'Immich', hex: '#4250AF', icon: 'immich' },
  'irobot.com': { title: 'iRobot', hex: '#6CB86A', icon: 'irobot' },
  'jellyfin.org': { title: 'Jellyfin', hex: '#00A4DC', icon: 'jellyfin' },
  'lenovo.com': { title: 'Lenovo', hex: '#E2231A', icon: 'lenovo' },
  'lg.com': { title: 'LG', hex: '#A50034', icon: 'lg' },
  'nanoleaf.me': { title: 'Nanoleaf', icon: 'nanoleaf' },
  'nuki.io': { title: 'Nuki', icon: 'nuki' },
  'nvidia.com': { title: 'NVIDIA', hex: '#76B900' },
  'philips-hue.com': { title: 'Philips Hue', hex: '#0065D3' },
  'plex.tv': { title: 'Plex', hex: '#EBAF00', icon: 'plex' },
  'proxmox.com': { title: 'Proxmox', hex: '#E57000', icon: 'proxmox' },
  'qnap.com': { title: 'QNAP', hex: '#0C2E82', icon: 'qnap-logo' },
  'raspberrypi.com': { title: 'Raspberry Pi', hex: '#A22846' },
  'ring.com': { title: 'Ring', hex: '#1C9AD6' },
  'roborock.com': { title: 'Roborock', icon: 'roborock-logo' },
  'roku.com': { title: 'Roku', hex: '#662D91', icon: 'roku' },
  'samsung.com': { title: 'Samsung', hex: '#1428A0', icon: 'samsung' },
  'shelly.com': { title: 'Shelly', hex: '#4495D1', icon: 'shelly-logo' },
  'sonoff.tech': { title: 'Sonoff', icon: 'sonoff-logo' },
  'sonos.com': { title: 'Sonos', hex: '#000000', icon: 'sonos' },
  'sony.com': { title: 'Sony', hex: '#FFFFFF', icon: 'sony' },
  'synology.com': { title: 'Synology', hex: '#B5B5B6', icon: 'synology-dsm' },
  'tado.com': { title: 'tado°', hex: '#FFA900', icon: 'tado' },
  'tailscale.com': { title: 'Tailscale', hex: '#242424', icon: 'tailscale' },
  'tesla.com': { title: 'Tesla', hex: '#CC0000', icon: 'tesla-icon' },
  'tp-link.com': { title: 'TP-Link', hex: '#4ACBD6', icon: 'tapo-logo' },
  'tuya.com': { title: 'Tuya', icon: 'tuya' },
  'ui.com': { title: 'Ubiquiti', hex: '#0559C9', icon: 'ubiquiti-logo' },
  'xiaomi.com': { title: 'Xiaomi', hex: '#FF6900', icon: 'xiaomi-logo' },
};

// Lookups by stored names: never return an inherited property ("constructor").
export const own = <T>(table: Record<string, T>, key: string | null | undefined) =>
  key && Object.hasOwn(table, key) ? table[key] : undefined;

export function brandOf(domain: string | null | undefined) {
  return own(BRANDS, domain);
}

// Brand of a cbi icon used by the automatic logo (product or brand logo), for its color.
const ICON_BRANDS = new Map<string, Brand>();
for (const brand of Object.values(BRANDS)) if (brand.icon) ICON_BRANDS.set(brand.icon, brand);
for (const rule of PRODUCT_RULES) {
  const brand = brandOf(rule.brands[0]);
  if (brand && !ICON_BRANDS.has(rule.icon)) ICON_BRANDS.set(rule.icon, brand);
}

export function brandOfIcon(name: string | null | undefined) {
  return name ? ICON_BRANDS.get(name) : undefined;
}

// Every cbi icon the automatic logo can draw: bundled with the page.
export const autoIconNames = [...new Set([
  ...productIconNames,
  ...Object.values(BRANDS).flatMap(brand => brand.icon ? [brand.icon] : []),
])].sort();
