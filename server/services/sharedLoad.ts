interface Entry<T> {
  key: string;
  startedAt: number;
  pending: boolean;
  promise: Promise<T>;
}

/**
 * Runs a costly load once for all the requests that need it: requests arriving
 * while it runs wait for the same promise, and those arriving within maxAgeMs of
 * its start reuse the result. A failed load, or a result refused by isReusable,
 * is only shared with the requests already waiting for it.
 * The key separates results that must not be mixed (another box or session).
 */
export class SharedLoad<T> {
  private current: Entry<T> | null = null;

  constructor(
    private readonly load: () => Promise<T>,
    private readonly maxAgeMs: number,
    private readonly isReusable: (result: T) => boolean = () => true
  ) {}

  // Monotonic clock: a system clock moved back must not keep a result for longer
  get(key: string, now = performance.now()): Promise<T> {
    const current = this.current;
    if (current?.key === key && (current.pending || now - current.startedAt < this.maxAgeMs)) {
      return current.promise;
    }

    const entry: Entry<T> = { key, startedAt: now, pending: true, promise: this.load() };
    this.current = entry;
    const settle = (reusable: boolean) => {
      entry.pending = false;
      // A load for another key may have taken its place meanwhile
      if (!reusable && this.current === entry) this.current = null;
    };
    entry.promise.then(result => settle(this.isReusable(result)), () => settle(false));
    return entry.promise;
  }
}
