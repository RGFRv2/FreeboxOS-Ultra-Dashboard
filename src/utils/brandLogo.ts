import type { Device } from '../types';
import { cbiIcons, type CbiIcon } from '../generated/cbiIcons';
import { readableLogoColor } from './brandColor';
import { brandOf, own } from './brandIcons';
import { deviceLogoSource, isLocalLogo } from './deviceLogo';
import { inferLogoDomain } from './logoInference';
import { inferProductIcon } from './productInference';

export type DeviceLogoView =
  | { kind: 'image'; src: string }
  // custom-brand-icons icon bundled with the page, drawn inline from its paths.
  | { kind: 'icon'; name: string; title: string; icon: CbiIcon; color: string }
  | { kind: 'generic' };

const GENERIC: DeviceLogoView = { kind: 'generic' };
// Icons of brands without a known color: the light gray of the type icons.
export const THEME_ICON_COLOR = '#E5E7EB';
const colors = new Map<string, string>();

// The brand color, lightened just enough to stand out on the dark cards.
export function readableBrandColor(hex: string | undefined) {
  if (!hex) return THEME_ICON_COLOR;
  let color = colors.get(hex);
  if (!color) colors.set(hex, color = readableLogoColor(hex));
  return color;
}

function cbiView(name: string | null | undefined, domain: string | null): DeviceLogoView | null {
  const icon = own(cbiIcons, name);
  if (!name || !icon) return null;
  const brand = brandOf(domain);
  return { kind: 'icon', name, title: brand?.title ?? name, icon, color: readableBrandColor(brand?.hex) };
}

function deviceHints(device: Device) {
  return device.logoHints ?? { names: [device.name], vendor: device.vendor };
}

// Automatic icon of a device: the cbi product icon, then the cbi logo of its brand, both
// in the readable brand color (gray when the brand has none).
export function autoIconView(device: Device | undefined): DeviceLogoView | null {
  if (!device || device.isRepeater) return null;
  const hints = deviceHints(device);
  const domain = inferLogoDomain(hints);
  return cbiView(inferProductIcon(hints, domain), domain) ?? cbiView(brandOf(domain)?.icon, domain);
}

// What to draw for a logo choice. Automatic: bundled product icon, then bundled brand
// logo, then logo.dev when a valid public key is set, then the generic type icon.
// Explicit choices keep their meaning: a local image, a logo.dev domain or the generic icon.
export function deviceLogoView(token: string, device: Device | undefined, choice: string): DeviceLogoView {
  if (isLocalLogo(choice)) return { kind: 'image', src: choice };
  if (choice === 'generic') return GENERIC;
  if (choice === 'auto') {
    const icon = autoIconView(device);
    if (icon) return icon;
  }
  const src = deviceLogoSource(token, device, choice);
  return src ? { kind: 'image', src } : GENERIC;
}
