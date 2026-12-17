import { normalize, type LogoHints } from './logoInference';

// A product icon (custom-brand-icons, Iconify prefix "cbi") for a brand already found by
// inferLogoDomain. A rule needs the brand plus a name keyword, a Freebox host type or an
// mDNS service type; "always" rules stand for brands whose devices are all one product.
export interface ProductRule {
  icon: string;
  brands: string[];
  name?: RegExp;
  hostTypes?: string[];
  mdns?: string[];
  always?: boolean;
}

// Keyword as a whole word, or as the start of a word with prefix(): "deco" does not
// match "decodeur", "one" does not match "phone" or "oneplus".
const word = (source: string) => new RegExp(`(?:^|[^a-z0-9])(?:${source})(?![a-z0-9])`);
const prefix = (source: string) => new RegExp(`(?:^|[^a-z0-9])(?:${source})`);
const SEP = '[-_ ]?';

const APPLE = ['apple.com'];
const GOOGLE = ['google.com'];
const AMAZON = ['amazon.com'];

// Order matters: the first matching rule wins, most specific first.
// No automatic rule for Xbox, Nintendo or Fire TV: their owners ask that their logos not
// be redistributed. Their cbi icons can still be chosen by hand (icon search).
export const PRODUCT_RULES: ProductRule[] = [
  { icon: 'homepod-mini', brands: APPLE, name: prefix(`homepod${SEP}mini`) },
  { icon: 'homepod', brands: APPLE, name: prefix('homepod') },
  { icon: 'apple-tv-box', brands: APPLE, name: word(`apple${SEP}tv|appletv`), hostTypes: ['television'] },
  { icon: 'apple-watch', brands: APPLE, name: word(`watch|apple${SEP}watch`) },
  { icon: 'imac', brands: APPLE, name: prefix('imac') },
  { icon: 'apple-ipad-pro', brands: APPLE, name: prefix('ipad'), hostTypes: ['tablet'] },
  { icon: 'apple-iphone', brands: APPLE, name: prefix('iphone'), hostTypes: ['smartphone'] },

  { icon: 'tp-link-tapo', brands: ['tp-link.com'], name: word('tapo|p1[01][0-9]m?') },
  { icon: 'tplink-re450', brands: ['tp-link.com'], name: word('re[0-9]{3}x?') },
  { icon: 'tplink-router', brands: ['tp-link.com'], name: word('deco|archer') },

  { icon: 'xiaomi-air-purifier', brands: ['xiaomi.com'], name: prefix('airp|zhimi|purifier') },

  { icon: 'nas-v2', brands: ['synology.com', 'qnap.com'], name: word('nas|diskstation|ds[0-9]{3,4}\\+?|ts-?[0-9]{3,4}'), hostTypes: ['nas'] },

  { icon: 'bridges-v2', brands: ['philips-hue.com'], name: word(`(?:hue${SEP})?bridge`), mdns: ['hue'] },

  { icon: 'aqara-m3', brands: ['aqara.com'], name: word('hub|m1s|m2|m3') },
  { icon: 'aqara', brands: ['aqara.com'], always: true },
  { icon: 'sonoff-logo', brands: ['sonoff.tech'], always: true },
  { icon: 'tuya', brands: ['tuya.com'], always: true },
  { icon: 'roborock', brands: ['roborock.com'], always: true },
  { icon: 'raspberry-pi', brands: ['raspberrypi.com'], always: true },

  { icon: 'lg-oled55', brands: ['lg.com'], name: word('tv|webos|oled'), hostTypes: ['television'] },

  { icon: 'chromecast', brands: GOOGLE, name: prefix('chromecast') },
  { icon: 'nest-hub', brands: GOOGLE, name: word(`(?:google${SEP}|nest${SEP})hub(?:${SEP}max)?`) },
  { icon: 'nest-mini', brands: GOOGLE, name: word(`(?:nest|home)${SEP}mini`) },
  { icon: 'nest-audio', brands: GOOGLE, name: word(`nest${SEP}audio`) },
  { icon: 'nest-wifi-router', brands: GOOGLE, name: word(`(?:nest|google)${SEP}wi${SEP}fi`) },
  { icon: 'google-home', brands: GOOGLE, name: word(`google${SEP}home`) },
  { icon: 'google-pixel', brands: GOOGLE, name: word('pixel(?:[-_ ]?[0-9]+[a-z]?)?'), hostTypes: ['smartphone'] },

  { icon: 'echo-dot-gen-4', brands: AMAZON, name: word(`echo${SEP}dot`) },
  { icon: 'echo-show-8-gen-2', brands: AMAZON, name: word(`echo${SEP}show`) },
  { icon: 'echo-gen-2', brands: AMAZON, name: word('echo'), mdns: ['amzn-wplay'] },

  { icon: 'sonos-beam', brands: ['sonos.com'], name: word('beam') },
  { icon: 'sonos-one', brands: ['sonos.com'], name: word('one(?:[-_ ]?sl)?') },
  { icon: 'sonos-roam', brands: ['sonos.com'], name: word('roam') },
  { icon: 'sonos-era-100', brands: ['sonos.com'], name: word(`era${SEP}100`) },
  { icon: 'sonos-era-300', brands: ['sonos.com'], name: word(`era${SEP}300`) },
  { icon: 'sonos-sub', brands: ['sonos.com'], name: word('sub') },

  { icon: 'playstation-5', brands: ['sony.com'], name: word(`ps5|playstation${SEP}5`) },
  { icon: 'playstation-4', brands: ['sony.com'], name: word(`ps4|playstation${SEP}4`) },
  { icon: 'playstation', brands: ['sony.com'], name: word('playstation'), hostTypes: ['vg_console'] },

  { icon: 'nvidia-shield', brands: ['nvidia.com'], name: word('shield') },
  { icon: 'ubiquiti-udm-pro', brands: ['ui.com'], name: word('udm(?:[-_ ]?pro)?') },
  { icon: 'ubiquiti-ap', brands: ['ui.com'], name: word('uap|u6|u7') },
  { icon: 'ring-doorbell', brands: ['ring.com'], name: prefix('doorbell') },
  { icon: 'ring-stick-up-cam', brands: ['ring.com'], name: word(`stick${SEP}up|cam`) },
  { icon: 'fritz-repeater', brands: ['avm.de'], name: prefix('repeater|fritz!?repeater') },
];

export const productIconNames = [...new Set(PRODUCT_RULES.map(rule => rule.icon))].sort();

// Name keywords first (a name typed by the user, then names announced by the device),
// then the Freebox host type, mDNS services and brand-only rules.
export function inferProductIcon(hints: LogoHints, domain: string | null): string | null {
  if (!domain) return null;
  const rules = PRODUCT_RULES.filter(rule => rule.brands.includes(domain));
  const names = [hints.manualName, ...(hints.names ?? [])].map(normalize).filter(Boolean);
  for (const name of names) {
    const rule = rules.find(candidate => candidate.name?.test(name));
    if (rule) return rule.icon;
  }
  const hostType = normalize(hints.hostType);
  const services = new Set(hints.mdnsServices ?? []);
  return rules.find(rule => rule.hostTypes?.includes(hostType) || rule.mdns?.some(service => services.has(service)))?.icon
    ?? rules.find(rule => rule.always)?.icon
    ?? null;
}
