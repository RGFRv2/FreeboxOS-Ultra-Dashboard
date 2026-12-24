import { formatSpeed } from './constants';

/** Bytes/s, null when the Freebox does not measure it */
export type Rate = number | null;

/** An unknown rate must not read as an idle device */
export const formatRate = (rate: Rate): string => (rate === null ? '—' : formatSpeed(rate));

// Unknown rates are ignored; the result is unknown only when both are
export const addRates = (a: Rate, b: Rate): Rate => (a === null ? b : b === null ? a : a + b);
export const maxRate = (a: Rate, b: Rate): Rate => (a === null ? b : b === null ? a : Math.max(a, b));
