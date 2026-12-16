// Display thresholds in dBm. Zero is a missing reading on some Freebox models.
export function wifiSignal(signal?: number) {
  if (!Number.isFinite(signal) || signal < -127 || signal >= 0) return null;
  const title = `Signal Wi-Fi : ${signal} dBm`;
  if (signal >= -60) return { label: 'Fort', color: 'text-emerald-300', title };
  if (signal >= -70) return { label: 'Moyen', color: 'text-amber-300', title };
  return { label: 'Faible', color: 'text-red-300', title };
}
