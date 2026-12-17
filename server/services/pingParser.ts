export interface PingStats {
  /** Average round-trip time, ms */
  avg: number;
  /** Jitter: standard deviation of the round-trip times, ms */
  mdev: number;
  /** Packet loss, percent */
  loss: number;
}

function stdDev(values: number[]): number {
  if (values.length < 2) return 0;
  const mean = values.reduce((a, b) => a + b, 0) / values.length;
  return Math.sqrt(values.reduce((a, t) => a + (t - mean) ** 2, 0) / values.length);
}

/** Individual times: "time=8.33 ms" (Linux, macOS), "temps=8 ms" / "time<1ms" (Windows) */
function replyTimes(output: string): number[] {
  return [...output.matchAll(/(?:time|temps)[=<]\s*([\d.]+)\s*ms/gi)]
    .map((m) => parseFloat(m[1]))
    .filter((t) => Number.isFinite(t));
}

/**
 * Parses the output of the system ping. Summary lines by implementation:
 * - iputils (Debian...): "rtt min/avg/max/mdev = 7.1/8.3/9.0/0.6 ms"
 * - macOS / BSD:         "round-trip min/avg/max/stddev = 7.1/8.3/9.0/0.6 ms"
 * - busybox (Alpine, the Docker image): "round-trip min/avg/max = 7.1/8.3/9.0 ms",
 *   without a deviation: the jitter is computed from the reply times.
 */
export function parsePingOutput(output: string, windows = false): PingStats {
  if (!windows) {
    const lossMatch = output.match(/(\d+(?:\.\d+)?)% packet loss/);
    let loss = lossMatch ? parseFloat(lossMatch[1]) : 0;

    const summary = output.match(
      /(?:rtt|round-trip) min\/avg\/max(?:\/(?:mdev|stddev))? = ([\d.]+)\/([\d.]+)\/([\d.]+)(?:\/([\d.]+))? ?ms/
    );
    if (!summary) {
      if (loss === 0 && !output.includes('time=')) loss = 100;
      return { avg: 0, mdev: 0, loss };
    }
    const avg = parseFloat(summary[2]);
    const mdev = summary[4] !== undefined ? parseFloat(summary[4]) : stdDev(replyTimes(output));
    return { avg, mdev, loss };
  }

  const lossMatch = output.match(/\((\d+)%\s*(?:perte|loss)\)/i);
  const avgMatch = output.match(/(?:Moyenne|Average)\s*=\s*(\d+)\s*ms/i);
  if (!avgMatch) return { avg: 0, mdev: 0, loss: 100 };
  return {
    avg: parseFloat(avgMatch[1]),
    mdev: stdDev(replyTimes(output)),
    loss: lossMatch ? parseFloat(lossMatch[1]) : 0
  };
}
