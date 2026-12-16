import type { Device } from '../types';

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
