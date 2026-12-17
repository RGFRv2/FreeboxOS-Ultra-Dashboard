// Freebox API values (connection status): type and media of the internet link
const TYPES: Record<string, string> = {
  ethernet: 'Ethernet',
  rfc2684: 'RFC 2684',
  pppoatm: 'PPPoA'
};
const MEDIA: Record<string, string> = {
  ftth: 'FTTH',
  xdsl: 'xDSL',
  backup_4g: '4G de secours'
};

/** "ethernet" + "ftth" → "Ethernet FTTH"; unknown values are shown as they come */
export function formatConnectionLabel(type?: string | null, media?: string | null): string {
  const parts = [
    type ? TYPES[type] ?? type : '',
    media ? MEDIA[media] ?? media.toUpperCase() : ''
  ].filter(Boolean);
  return parts.length ? parts.join(' ') : '--';
}
