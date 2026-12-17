import { get } from 'node:https';

/**
 * "Update available" check for the dashboard image.
 *
 * Production pins the image to a version (Renovate bumps it), so the installed
 * version is package.json's and the latest one is the highest vX.Y.Z tag of the
 * repository the image was built from. A push on main without a new version
 * never shows the banner.
 */

export type Semver = readonly [number, number, number];
export type UpdateInfo = { repository: string; version: string; installed: string };
export type TagLookup = (repository: string) => Promise<unknown>;

const SEMVER = /^(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})$/;
const REPOSITORY = /^[\w.-]+\/[\w.-]+$/;
const CHECK_INTERVAL_MS = 6 * 60 * 60_000;
const TIMEOUT_MS = 6000;
const MAX_RESPONSE_BYTES = 256 * 1024;

/** Strict X.Y.Z: no "v", no pre-release, no build metadata. */
export function parseSemver(value: unknown): Semver | null {
  const match = typeof value === 'string' ? SEMVER.exec(value) : null;
  return match ? [Number(match[1]), Number(match[2]), Number(match[3])] : null;
}

export function compareSemver(a: Semver, b: Semver): number {
  return a[0] - b[0] || a[1] - b[1] || a[2] - b[2];
}

/** Highest vX.Y.Z tag in a GitHub /tags response, as "X.Y.Z". Anything else is ignored. */
export function latestTagVersion(tags: unknown): string | null {
  if (!Array.isArray(tags)) return null;
  let best: Semver | null = null;
  for (const tag of tags) {
    const name: unknown = tag?.name;
    const version = typeof name === 'string' && name.startsWith('v') ? parseSemver(name.slice(1)) : null;
    if (version && (!best || compareSemver(version, best) > 0)) best = version;
  }
  return best ? best.join('.') : null;
}

export function fetchTags(repository: string): Promise<unknown> {
  const url = `https://api.github.com/repos/${repository}/tags?per_page=100`;
  return new Promise((resolve, reject) => {
    // The Freebox client accepts its own CA; GitHub is always verified normally.
    const request = get(url, {
      rejectUnauthorized: true,
      headers: { 'User-Agent': 'FreeboxOS-Ultra-Dashboard', Accept: 'application/vnd.github+json' },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    }, response => {
      if (response.statusCode !== 200) {
        response.resume();
        reject(new Error(`GitHub answered ${response.statusCode}`));
        return;
      }
      const chunks: Buffer[] = [];
      let size = 0;
      response.on('data', (chunk: Buffer) => {
        size += chunk.length;
        if (size > MAX_RESPONSE_BYTES) {
          request.destroy(new Error('GitHub response too large'));
          return;
        }
        chunks.push(chunk);
      });
      response.on('error', reject);
      response.on('end', () => {
        try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8'))); } catch (error) { reject(error); }
      });
    });
    request.on('error', reject);
  });
}

/**
 * Returns a function telling whether a newer version is published. GitHub is
 * asked at most once per interval, concurrent callers share the request, and
 * failures keep the last known value. An empty or invalid repository (local
 * builds, DASHBOARD_UPDATE_CHECK=false) never calls GitHub.
 */
export function createUpdateCheck(
  repository: string,
  installed: string,
  lookup: TagLookup = fetchTags,
  now: () => number = Date.now,
) {
  const current = REPOSITORY.test(repository) ? parseSemver(installed) : null;
  let latest: string | null = null;
  let nextCheck = 0;
  let pending: Promise<void> | undefined;

  return async (): Promise<UpdateInfo | null> => {
    if (!current) return null;
    if (now() >= nextCheck) {
      nextCheck = now() + CHECK_INTERVAL_MS;
      pending = lookup(repository).then(tags => {
        latest = latestTagVersion(tags) ?? latest;
      }).catch(() => {
        // GitHub offline or rate-limited: keep the last known version.
      });
    }
    await pending;
    const version = parseSemver(latest);
    if (!latest || !version || compareSemver(version, current) <= 0) return null;
    return { repository, version: latest, installed };
  };
}
