/**
 * Progressive back-off for best-effort Freebox endpoints (repeaters, switch,
 * Wi-Fi stations). A transient failure only pauses the endpoint briefly; the
 * delay doubles on each consecutive failure up to maxMs, so endpoints a box
 * does not support settle at one call every maxMs. Any success resets it.
 */
export class AuxBackoff {
  private failures = 0;
  private until = 0;

  constructor(
    private readonly baseMs = 10_000,
    private readonly maxMs = 5 * 60 * 1000
  ) {}

  canTry(now = Date.now()): boolean {
    return now >= this.until;
  }

  fail(now = Date.now()): void {
    this.failures++;
    this.until = now + Math.min(this.maxMs, this.baseMs * 2 ** (this.failures - 1));
  }

  succeed(): void {
    this.failures = 0;
    this.until = 0;
  }
}
