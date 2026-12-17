import type { Device } from '../types';
import { cbiIcons, type CbiIcon } from '../generated/cbiIcons';
import { readableLogoColor } from './brandColor';
import { brandOf, brandOfIcon, own } from './brandIcons';
import { deviceLogoSource, isLocalLogo, parseIconChoice, type IconChoice, type IconColor } from './deviceLogo';
import type { IconSet } from './iconSvg';
import { inferLogoDomain } from './logoInference';
import { inferProductIcon } from './productInference';

export type DeviceLogoView =
  | { kind: 'image'; src: string }
  // custom-brand-icons icon bundled with the page, drawn inline from its paths.
  | { kind: 'icon'; name: string; title: string; icon: CbiIcon; color: string }
  // Icon chosen in the search but not bundled: fetched from /api/icons by the component.
  | { kind: 'remote'; set: IconSet; name: string; color: string }
  | { kind: 'generic' };

const GENERIC: DeviceLogoView = { kind: 'generic' };
// Icons of brands without a known color, and the "theme" color of chosen icons: the light
// gray of the type icons.
export const THEME_ICON_COLOR = '#E5E7EB';
const colors = new Map<string, string>();

// The brand color, lightened just enough to stand out on the dark cards.
export function readableBrandColor(hex: string | undefined) {
  if (!hex) return THEME_ICON_COLOR;
  let color = colors.get(hex);
  if (!color) colors.set(hex, color = readableLogoColor(hex));
  return color;
}

// Brand color of a cbi icon used by the automatic logo, if its brand has one.
export function iconBrandHex(name: string) {
  return brandOfIcon(name)?.hex;
}

// Color to draw a chosen icon with: the brand color is made readable on the dark cards
// (theme gray without one), a custom color is used as chosen.
export function iconColor(color: IconColor, name: string) {
  if (color === 'theme') return THEME_ICON_COLOR;
  if (color === 'brand') return readableBrandColor(iconBrandHex(name));
  return color;
}

// A chosen icon: drawn from the bundle when it is there, otherwise fetched by name.
export function iconChoiceView(choice: IconChoice): DeviceLogoView {
  const color = iconColor(choice.color, choice.name);
  const icon = own(cbiIcons, choice.name);
  if (icon) return { kind: 'icon', name: choice.name, title: brandOfIcon(choice.name)?.title ?? choice.name, icon, color };
  return { kind: 'remote', set: choice.set, name: choice.name, color };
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
// Explicit choices keep their meaning: a local image, a chosen icon ("icon:cbi:<name>"),
// a logo.dev domain or the generic icon.
export function deviceLogoView(token: string, device: Device | undefined, choice: string): DeviceLogoView {
  if (isLocalLogo(choice)) return { kind: 'image', src: choice };
  if (choice === 'generic') return GENERIC;
  const picked = parseIconChoice(choice);
  if (picked) return iconChoiceView(picked);
  if (choice === 'auto') {
    const icon = autoIconView(device);
    if (icon) return icon;
  }
  const src = deviceLogoSource(token, device, choice);
  return src ? { kind: 'image', src } : GENERIC;
}
