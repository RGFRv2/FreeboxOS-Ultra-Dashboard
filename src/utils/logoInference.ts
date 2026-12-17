import type { LanHost } from '../types/api';

// Signals the Freebox already reports about a LAN host, used to pick a logo.dev domain.
export interface LogoHints {
  manualName?: string;
  names?: string[];
  vendor?: string;
  upnpManufacturer?: string;
  mdnsServices?: string[];
  hostType?: string;
}

// Short or common words only count as a whole word: "deco" must not match "decodeur".
// No lookbehind: Safari before 16.4 rejects it and the whole module would fail to load.
const word = (source: string) => new RegExp(`(?:^|[^a-z0-9])(?:${source})(?![a-z0-9])`);

// Brand words found in device names (and, as a last resort, in unknown vendor names).
const NAME_BRANDS: [RegExp, string][] = [
  [/apple|iphone|ipad|macbook|mac-?mini|mac-?pro|mac-?studio|imac|airpods|homepod|apple\s?tv/, 'apple.com'],
  [/samsung|galaxy/,       'samsung.com'],
  [/google|chromecast/,    'google.com'],
  [word('pixel|nest'),     'google.com'],
  [/huawei/,               'huawei.com'],
  [word('honor'),          'honor.com'],
  [/xiaomi|redmi/,         'xiaomi.com'],
  [word('poco'),           'xiaomi.com'],
  [/oneplus/,              'oneplus.com'],
  [/sony|playstation/,     'sony.com'],
  [word('ps[45]'),         'sony.com'],
  [/microsoft|xbox/,       'microsoft.com'],
  [word('surface'),        'microsoft.com'],
  [/nintendo/,             'nintendo.com'],
  [/raspberry/,            'raspberrypi.com'],
  [word('pi[0-9]'),        'raspberrypi.com'],
  [/docker/,               'docker.com'],
  [/proxmox/,              'proxmox.com'],
  [/synology/,             'synology.com'],
  [/qnap/,                 'qnap.com'],
  [/ubiquiti|unifi/,       'ui.com'],
  [word('usw|uap'),        'ui.com'],
  [/tp-?link/,             'tp-link.com'],
  [word('archer|deco'),    'tp-link.com'],
  [/netgear/,              'netgear.com'],
  [/asus/,                 'asus.com'],
  [word('dell'),           'dell.com'],
  [word('hp|hewlett'),     'hp.com'],
  [/lenovo|thinkpad/,      'lenovo.com'],
  [/fujitsu/,              'fujitsu.com'],
  [/epson/,                'epson.com'],
  [/brother/,              'brother.com'],
  [word('canon'),          'canon.com'],
  [/roborock/,             'roborock.com'],
  [/irobot|roomba/,        'irobot.com'],
  [/dreame/,               'dreametech.com'],
  [/aqara/,                'aqara.com'],
  [/reolink/,              'reolink.com'],
  [/hikvision/,            'hikvision.com'],
  [/ezviz/,                'ezviz.com'],
  [word('eufy'),           'eufy.com'],
  [word('ring'),           'ring.com'],
  [word('arlo'),           'arlo.com'],
  [/somfy/,                'somfy.com'],
  [/shelly/,               'shelly.com'],
  [/netatmo/,              'netatmo.com'],
  [word('tuya'),           'tuya.com'],
  [word('tado'),           'tado.com'],
  [/legrand/,              'legrand.com'],
  [/enedis|linky/,         'enedis.fr'],
  [/nvidia/,               'nvidia.com'],
  [word('shield'),         'nvidia.com'],
  [/amazon|alexa|kindle|fire\s?tv/, 'amazon.com'],
  [word('echo'),           'amazon.com'],
  [/sonos/,                'sonos.com'],
  [/philips/,              'philips.com'],
  [word('hue'),            'philips-hue.com'],
  [word('lg'),             'lg.com'],
  [word('bose'),           'bose.com'],
  [word('roku'),           'roku.com'],
  [/tesla/,                'tesla.com'],
  [/immich/,               'immich.app'],
  [/tailscale/,            'tailscale.com'],
  [word('plex'),           'plex.tv'],
  [/jellyfin/,             'jellyfin.org'],
  [/home-?assistant/,      'home-assistant.io'],
  [word('hass'),           'home-assistant.io'],
  [/freebox|free\.fr/,     'free.fr'],
];

// Chip, Wi-Fi module and contract manufacturers: their name is not the device brand.
const COMPONENT_VENDORS = new RegExp([
  'espressif', 'intel corporat', 'lite-?on', 'cloud network technology', 'hon hai', 'foxconn',
  'chongqing fugui', 'azurewave', 'murata', 'realtek', 'mediatek', 'qualcomm', 'atheros',
  'broadcom', 'texas instruments', 'silicon lab', 'universal global scientific', 'wistron',
  'quanta', 'compal', 'gemtek', 'arcadyan', 'askey', 'sercomm', 'tuya', 'bouffalo', 'beken',
  'lg innotek', 'shenzhen bilian', 'ampak', 'rivet networks', 'marvell', 'nordic semiconductor',
].join('|'));

// IEEE registry names (as reported in vendor_name or UPnP manufacturer) of device brands.
const VENDOR_BRANDS: [RegExp, string][] = [
  [/^apple\b/,                         'apple.com'],
  [/^samsung electronics/,             'samsung.com'],
  [/^tp-?link/,                        'tp-link.com'],
  [/^qnap/,                            'qnap.com'],
  [/^synology/,                        'synology.com'],
  [/^philips lighting|^signify/,       'philips-hue.com'],
  [/^lumi united/,                     'aqara.com'],
  [/xiaomi/,                           'xiaomi.com'],
  [/hisense/,                          'hisense.com'],
  [/broadlink/,                        'ibroadlink.com'],
  [/^freebox/,                         'free.fr'],
  [/sipeed/,                           'sipeed.com'],
  [/^sonos/,                           'sonos.com'],
  [/^amazon technologies/,             'amazon.com'],
  [/^google\b|^nest labs/,             'google.com'],
  [/^sony\b/,                          'sony.com'],
  [/^nintendo/,                        'nintendo.com'],
  [/^microsoft/,                       'microsoft.com'],
  [/^raspberry pi/,                    'raspberrypi.com'],
  [/^ubiquiti/,                        'ui.com'],
  [/^netgear/,                         'netgear.com'],
  [/^asustek/,                         'asus.com'],
  [/^dell\b/,                          'dell.com'],
  [/^hp inc\b|^hewlett/,               'hp.com'],
  [/^lenovo/,                          'lenovo.com'],
  [/^lg electronics/,                  'lg.com'],
  [/^huawei/,                          'huawei.com'],
  [/^honor device/,                    'honor.com'],
  [/^oneplus/,                         'oneplus.com'],
  [/oppo mobile/,                      'oppo.com'],
  [/^motorola mobility/,               'motorola.com'],
  [/^nvidia/,                          'nvidia.com'],
  [/^roku\b/,                          'roku.com'],
  [/^bose\b/,                          'bose.com'],
  [/^tesla\b/,                         'tesla.com'],
  [/^seiko epson/,                     'epson.com'],
  [/^brother industries/,              'brother.com'],
  [/^canon\b/,                         'canon.com'],
  [/roborock/,                         'roborock.com'],
  [/^irobot/,                          'irobot.com'],
  [/^netatmo/,                         'netatmo.com'],
  [/^somfy/,                           'somfy.com'],
  [/^shelly|^allterco/,                'shelly.com'],
  [/^tado\b/,                          'tado.com'],
  [/^legrand/,                         'legrand.com'],
  [/hikvision/,                        'hikvision.com'],
  [/ezviz/,                            'ezviz.com'],
  [/^ring llc/,                        'ring.com'],
  [/^arlo\b/,                          'arlo.com'],
  [/^withings/,                        'withings.com'],
  [/^avm audiovisuelles/,              'avm.de'],
  [/^devolo/,                          'devolo.com'],
  [/^nanoleaf/,                        'nanoleaf.me'],
  [/^nuki home/,                       'nuki.io'],
  [/^sagemcom/,                        'sagemcom.com'],
];

// mDNS service types published by a single brand. AirPlay, RAOP, Google Cast, Android TV,
// HomeKit and Matter are left out: other brands publish them too.
const MDNS_BRANDS: Record<string, string> = {
  'companion-link': 'apple.com',
  remotepairing: 'apple.com',
  'apple-mobdev2': 'apple.com',
  'sleep-proxy': 'apple.com',
  hue: 'philips-hue.com',
  aqara: 'aqara.com',
  'aqara-setup': 'aqara.com',
  ewelink: 'sonoff.tech',
  sonos: 'sonos.com',
  'amzn-wplay': 'amazon.com',
  shelly: 'shelly.com',
  nanoleafapi: 'nanoleaf.me',
  elg: 'elgato.com',
};

export const brandDomains = [...new Set([
  ...NAME_BRANDS.map(([, domain]) => domain),
  ...VENDOR_BRANDS.map(([, domain]) => domain),
  ...Object.values(MDNS_BRANDS),
])].sort();

export function normalize(value?: string) {
  return (value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
}

function brandFromName(name?: string) {
  const text = normalize(name);
  return text ? NAME_BRANDS.find(([re]) => re.test(text))?.[1] ?? null : null;
}

function brandFromVendor(vendor?: string) {
  const text = normalize(vendor);
  if (!text || COMPONENT_VENDORS.test(text)) return null;
  return VENDOR_BRANDS.find(([re]) => re.test(text))?.[1] ?? brandFromName(text);
}

// Priority: a name typed by the user, then the hardware maker (MAC vendor, UPnP, Freebox
// host type), then brand-specific mDNS services, then names announced by the device itself.
export function inferLogoDomain(hints: LogoHints): string | null {
  return brandFromName(hints.manualName)
    ?? brandFromVendor(hints.vendor)
    ?? brandFromVendor(hints.upnpManufacturer)
    ?? (/^(freebox|freeplug)/.test(normalize(hints.hostType)) ? 'free.fr' : null)
    ?? hints.mdnsServices?.map(service => MDNS_BRANDS[service]).find(Boolean)
    ?? hints.names?.map(brandFromName).find(Boolean)
    ?? null;
}

// Random (locally administered) MAC addresses carry no manufacturer.
export function isRandomMac(mac?: string) {
  const first = mac?.replace(/[:-]/g, '').slice(0, 2);
  return Boolean(first && /^[0-9a-f]{2}$/i.test(first) && parseInt(first, 16) & 2);
}

function text(value: unknown) {
  return typeof value === 'string' && value.trim() && value.length <= 128 ? value.trim() : undefined;
}

// Service type only, never the instance name: "Service: hue" (Freebox key) or "_hue._tcp".
const MDNS_TYPE = /^(?:service: ([a-z0-9][a-z0-9-]{0,62})|_([a-z0-9][a-z0-9-]{0,62})\._(?:tcp|udp)(?:\.local\.?)?)$/i;

export function mdnsServiceTypes(mdns: unknown): string[] {
  if (!mdns || typeof mdns !== 'object') return [];
  // An object is read by its keys; string values (instance names, hosts) are skipped.
  const entries = Array.isArray(mdns) ? mdns
    : [...Object.keys(mdns), ...Object.values(mdns).filter(Array.isArray).flat()];
  const types = entries.map(entry => typeof entry === 'string' ? MDNS_TYPE.exec(entry.trim()) : null)
    .map(match => match && (match[1] ?? match[2]).toLowerCase())
    .filter((service): service is string => Boolean(service));
  return [...new Set(types)];
}

// Reads from host.info only info.upnp.manufacturer and the mDNS service types.
export function logoHints(host: Pick<LanHost, 'primary_name' | 'primary_name_manual' | 'default_name' |
  'names' | 'vendor_name' | 'l2ident' | 'info' | 'host_type'>): LogoHints {
  const names = [host.primary_name, host.default_name, ...(host.names ?? []).map(entry => entry?.name)]
    .map(text).filter((name): name is string => Boolean(name));
  const upnp = host.info?.upnp;
  return {
    manualName: host.primary_name_manual ? text(host.primary_name) : undefined,
    names: [...new Set(names)].slice(0, 10),
    vendor: isRandomMac(host.l2ident?.id) ? undefined : text(host.vendor_name),
    upnpManufacturer: upnp && typeof upnp === 'object' && !Array.isArray(upnp) ? text(upnp.manufacturer) : undefined,
    mdnsServices: mdnsServiceTypes(host.info?.mdns),
    hostType: text(host.host_type),
  };
}
