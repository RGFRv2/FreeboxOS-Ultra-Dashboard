// Full custom-brand-icons set (cbi) for the icon search (/api/icons). @iconify-json/cbi is a
// devDependency: at build time, scripts/build-icon-sets.mjs keeps only what the server
// needs (bodies, sizes, aliases) in dist-server/icons/cbi.json.br. Without that file
// (development, tests), the set is read from node_modules instead.
import { readFile } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { brotliDecompress } from 'node:zlib';
import {
  ICON_SETS, MAX_ICON_BODY, isIconName, isIconSet, isIconSize, isSafeIconBody, type IconData, type IconSet,
} from '../../src/utils/iconSvg.js';
import { searchEntry, type IconLookup, type SearchEntry } from './iconSearch.js';

// Larger bodies (a few very detailed cbi icons) would weigh on every search result.
export const MAX_SET_ICON_BODY = 40_000;
const IDLE_RELEASE_MS = 10 * 60 * 1000;
export const ICON_DATA_DIR = fileURLToPath(new URL('./icons/', import.meta.url));

export interface CompactIcon {
  body: string;
  width?: number;
  height?: number;
}

export interface CompactIconSet {
  prefix: IconSet;
  version: string;
  license: string;
  width: number;
  height: number;
  icons: Record<string, CompactIcon>;
  aliases: Record<string, string>;
}

interface IconifyJson {
  prefix: string;
  width?: number;
  height?: number;
  icons: Record<string, { body: string; width?: number; height?: number; hidden?: boolean }>;
  aliases?: Record<string, { parent: string; [transform: string]: unknown }>;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  Boolean(value) && typeof value === 'object' && !Array.isArray(value);

// Keeps the usable icons of an Iconify set. Dropped: hidden (removed) icons, unexpected
// names, bodies over MAX_SET_ICON_BODY or outside the allowed SVG subset, and aliases
// with transformations.
export function compactIconSet(raw: IconifyJson, info: { version: string; license: string }) {
  if (!isIconSet(raw.prefix)) throw new Error(`unknown icon set ${raw.prefix}`);
  const width = raw.width ?? 16;
  const height = raw.height ?? 16;
  const dropped: Record<string, number> = {};
  const drop = (reason: string) => { dropped[reason] = (dropped[reason] ?? 0) + 1; };
  const icons: Record<string, CompactIcon> = {};
  for (const [name, icon] of Object.entries(raw.icons)) {
    if (icon.hidden) { drop('hidden'); continue; }
    if (!isIconName(name)) { drop('name'); continue; }
    if (icon.body.length > MAX_SET_ICON_BODY) { drop('size'); continue; }
    if (!isSafeIconBody(icon.body)) { drop('svg'); continue; }
    const entry: CompactIcon = { body: icon.body };
    if (icon.width !== undefined && icon.width !== width) entry.width = icon.width;
    if (icon.height !== undefined && icon.height !== height) entry.height = icon.height;
    icons[name] = entry;
  }
  const aliases: Record<string, string> = {};
  for (const [alias, target] of Object.entries(raw.aliases ?? {})) {
    let parent: string | undefined = target.parent;
    // Aliases may point to aliases; those with a rotation or flip are not supported.
    for (let depth = 0; parent && !Object.hasOwn(icons, parent) && depth < 5; depth++) {
      const next: { parent: string; [transform: string]: unknown } | undefined = raw.aliases?.[parent];
      parent = next && Object.keys(next).length === 1 ? next.parent : undefined;
    }
    if (Object.keys(target).length === 1 && isIconName(alias) && !Object.hasOwn(icons, alias) && parent && Object.hasOwn(icons, parent)) {
      aliases[alias] = parent;
    } else {
      drop('alias');
    }
  }
  const set: CompactIconSet = { prefix: raw.prefix, version: info.version, license: info.license, width, height, icons, aliases };
  return { set, dropped };
}

// Checks the structure of a set read from disk. Bodies were filtered at build time; they
// pass the SVG filter again each time one is served (IconCatalog.get), which costs less
// memory than parsing every icon at load.
export function validateIconSet(value: unknown, prefix: IconSet): CompactIconSet | null {
  if (!isRecord(value) || value.prefix !== prefix || !isIconSize(value.width) || !isIconSize(value.height)
    || !isRecord(value.icons) || !isRecord(value.aliases)) return null;
  const icons: Record<string, CompactIcon> = {};
  for (const [name, icon] of Object.entries(value.icons)) {
    if (!isIconName(name) || !isRecord(icon) || typeof icon.body !== 'string' || icon.body.length > MAX_ICON_BODY) continue;
    if ((icon.width !== undefined && !isIconSize(icon.width)) || (icon.height !== undefined && !isIconSize(icon.height))) continue;
    icons[name] = {
      body: icon.body,
      ...(icon.width !== undefined && { width: icon.width as number }),
      ...(icon.height !== undefined && { height: icon.height as number }),
    };
  }
  const aliases: Record<string, string> = {};
  for (const [alias, parent] of Object.entries(value.aliases)) {
    if (isIconName(alias) && typeof parent === 'string' && Object.hasOwn(icons, parent)) aliases[alias] = parent;
  }
  return {
    prefix, version: String(value.version ?? ''), license: String(value.license ?? ''),
    width: value.width, height: value.height, icons, aliases,
  };
}

function readPackageJson(root: string, path: string) {
  return JSON.parse(readFileSync(join(root, 'node_modules', path), 'utf8'));
}

// Compact set built from the installed Iconify packages (build script, development).
export function compactFromPackages(prefix: IconSet, root = process.cwd()) {
  const raw = readPackageJson(root, `@iconify-json/${prefix}/icons.json`) as IconifyJson;
  const info = readPackageJson(root, `@iconify-json/${prefix}/info.json`);
  const version = readPackageJson(root, `@iconify-json/${prefix}/package.json`).version as string;
  return compactIconSet(raw, { version, license: String(info.license?.spdx ?? '') });
}

const decompress = promisify(brotliDecompress);

export async function readIconSet(prefix: IconSet, dir = ICON_DATA_DIR): Promise<CompactIconSet | null> {
  try {
    const data = await decompress(await readFile(join(dir, `${prefix}.json.br`)));
    const set = validateIconSet(JSON.parse(data.toString('utf8')), prefix);
    if (!set) console.warn(`[Icons] Invalid icon set file: ${prefix}`);
    return set;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
      console.warn(`[Icons] Could not read icon set ${prefix}`);
      return null;
    }
  }
  try {
    return compactFromPackages(prefix).set;
  } catch {
    console.warn(`[Icons] Icon set ${prefix} unavailable (run npm run build)`);
    return null;
  }
}

export class IconCatalog implements IconLookup {
  readonly entries: SearchEntry[] = [];
  private readonly sets = new Map<IconSet, CompactIconSet>();

  constructor(sets: CompactIconSet[]) {
    for (const set of sets) {
      this.sets.set(set.prefix, set);
      const aliasNames = new Map<string, string[]>();
      for (const [alias, parent] of Object.entries(set.aliases)) {
        aliasNames.set(parent, [...(aliasNames.get(parent) ?? []), alias]);
      }
      for (const [name, icon] of Object.entries(set.icons)) {
        this.entries.push(searchEntry(set.prefix, name, aliasNames.get(name)));
      }
    }
  }

  get loadedSets() { return [...this.sets.keys()]; }

  // One icon by set and name (or alias name), or null; null too if its body fails the SVG filter.
  get(set: IconSet, name: string): IconData | null {
    const icons = this.sets.get(set);
    if (!icons || !isIconName(name)) return null;
    const real = Object.hasOwn(icons.icons, name) ? name : Object.hasOwn(icons.aliases, name) ? icons.aliases[name] : null;
    const icon = real ? icons.icons[real] : undefined;
    if (!real || !icon || !isSafeIconBody(icon.body)) return null;
    return { set, name: real, body: icon.body, width: icon.width ?? icons.width, height: icon.height ?? icons.height };
  }
}

async function loadCatalog() {
  // One set after the other, to keep the memory peak low.
  const sets: CompactIconSet[] = [];
  for (const prefix of ICON_SETS) {
    const set = await readIconSet(prefix);
    if (set) sets.push(set);
  }
  return new IconCatalog(sets);
}

// Loaded on the first search or icon request, released after ten minutes without one.
let loading: Promise<IconCatalog> | null = null;
let releaseTimer: NodeJS.Timeout | undefined;

export function getIconCatalog(): Promise<IconCatalog> {
  loading ??= loadCatalog();
  clearTimeout(releaseTimer);
  releaseTimer = setTimeout(() => { loading = null; }, IDLE_RELEASE_MS);
  releaseTimer.unref();
  return loading;
}
