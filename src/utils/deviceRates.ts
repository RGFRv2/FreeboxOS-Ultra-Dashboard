import type { Device, LanPort } from '../types';
import { formatSpeed } from './constants';

/** Bytes/s, null when the Freebox does not measure it */
export type Rate = number | null;

/** An unknown rate must not read as an idle device */
export const formatRate = (rate: Rate): string => (rate === null ? '—' : formatSpeed(rate));

// Unknown rates are ignored; the result is unknown only when both are
export const addRates = (a: Rate, b: Rate): Rate => (a === null ? b : b === null ? a : a + b);
export const maxRate = (a: Rate, b: Rate): Rate => (a === null ? b : b === null ? a : Math.max(a, b));

/** Why a rate shown for a device is unknown, null when both are known */
export function missingRateReason(
  { rateDown, rateUp, switchPort }: Pick<Device, 'rateDown' | 'rateUp' | 'switchPort'>,
  ports: LanPort[]
): string | null {
  if (rateDown !== null && rateUp !== null) return null;
  const port = ports.find((p) => p.id === switchPort);
  return port && port.device_count > 1
    ? `Port ${port.name} partagé par ${port.device_count} appareils`
    : 'Débit non fourni par la Freebox';
}
