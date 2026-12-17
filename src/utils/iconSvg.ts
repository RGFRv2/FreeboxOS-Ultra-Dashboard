// Icons of custom-brand-icons (Iconify prefix "cbi") served by /api/icons (shared by the
// server and the browser).
// Their SVG bodies are only trusted once parseIconBody has turned them into a short list
// of allowed shapes: the app draws those with React elements, never with innerHTML.

export const ICON_SETS = ['cbi'] as const;
export type IconSet = typeof ICON_SETS[number];

export const MAX_ICON_NAME = 64;
const NAME = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export function isIconSet(value: unknown): value is IconSet {
  return typeof value === 'string' && (ICON_SETS as readonly string[]).includes(value);
}

export function isIconName(value: unknown): value is string {
  return typeof value === 'string' && value.length <= MAX_ICON_NAME && NAME.test(value);
}

// One icon as returned by /api/icons.
export interface IconData {
  set: IconSet;
  name: string;
  body: string;
  width: number;
  height: number;
}

export type IconTag = 'path' | 'circle' | 'ellipse' | 'rect' | 'line' | 'polyline' | 'polygon';
export interface IconNode {
  tag: IconTag;
  props: Record<string, string>;
}

export const MAX_ICON_BODY = 64 * 1024;
const MAX_NODES = 256;
const TAGS = new Set<string>(['path', 'circle', 'ellipse', 'rect', 'line', 'polyline', 'polygon']);

const NUMBER = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i;
const LENGTH = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?%?$/i;
const PATH_DATA = /^[MmZzLlHhVvCcSsQqTtAa0-9eE.,\s+-]+$/;
const POINTS = /^[0-9eE.,\s+-]+$/;
const PAINT = /^(?:none|currentColor|#[0-9a-fA-F]{3}|#[0-9a-fA-F]{6})$/;
const TRANSFORM = /^(?:\s*(?:matrix|translate|scale|rotate|skewX|skewY)\([0-9eE.,\s+-]*\)\s*,?)+$/;
const oneOf = (...values: string[]) => new RegExp(`^(?:${values.join('|')})$`);

// SVG attribute -> [React prop, accepted values]. Anything else rejects the whole icon.
const ATTRIBUTES: Record<string, [string, RegExp]> = {
  d: ['d', PATH_DATA],
  points: ['points', POINTS],
  fill: ['fill', PAINT],
  'fill-rule': ['fillRule', oneOf('nonzero', 'evenodd')],
  'clip-rule': ['clipRule', oneOf('nonzero', 'evenodd')],
  'fill-opacity': ['fillOpacity', NUMBER],
  opacity: ['opacity', NUMBER],
  stroke: ['stroke', PAINT],
  'stroke-width': ['strokeWidth', LENGTH],
  'stroke-linecap': ['strokeLinecap', oneOf('butt', 'round', 'square')],
  'stroke-linejoin': ['strokeLinejoin', oneOf('miter', 'round', 'bevel')],
  'stroke-miterlimit': ['strokeMiterlimit', NUMBER],
  'stroke-opacity': ['strokeOpacity', NUMBER],
  transform: ['transform', TRANSFORM],
  cx: ['cx', LENGTH], cy: ['cy', LENGTH], r: ['r', LENGTH], rx: ['rx', LENGTH], ry: ['ry', LENGTH],
  x: ['x', LENGTH], y: ['y', LENGTH], width: ['width', LENGTH], height: ['height', LENGTH],
  x1: ['x1', LENGTH], y1: ['y1', LENGTH], x2: ['x2', LENGTH], y2: ['y2', LENGTH],
};

// Belt and braces: none of these can pass the grammar below anyway.
const FORBIDDEN = /<\s*script|<\s*foreignobject|<\s*use|<\s*image|<\s*style|\son[a-z]+\s*=|javascript:|href|url\(|<!|<\?|&/i;
const ELEMENT = /\s*<([a-z]+)((?:\s+[a-z][a-z0-9-]*="[^"<>]*")*)\s*\/>/y;
const ATTRIBUTE = /\s+([a-z][a-z0-9-]*)="([^"<>]*)"/g;

// The shapes of an Iconify body, or null if it holds anything but self-closing shapes
// with known attributes and plain values (no text, groups, links, styles or events).
export function parseIconBody(body: unknown): IconNode[] | null {
  if (typeof body !== 'string' || !body.trim() || body.length > MAX_ICON_BODY || FORBIDDEN.test(body)) return null;
  const nodes: IconNode[] = [];
  ELEMENT.lastIndex = 0;
  while (ELEMENT.lastIndex < body.length) {
    if (!body.slice(ELEMENT.lastIndex).trim()) break;
    const match = ELEMENT.exec(body);
    if (!match || !TAGS.has(match[1]) || nodes.length >= MAX_NODES) return null;
    const props: Record<string, string> = {};
    for (const [, name, value] of match[2].matchAll(ATTRIBUTE)) {
      const rule = ATTRIBUTES[name];
      if (!rule || rule[0] in props || !rule[1].test(value.trim())) return null;
      props[rule[0]] = value.trim();
    }
    nodes.push({ tag: match[1] as IconTag, props });
  }
  return nodes.length ? nodes : null;
}

export function isSafeIconBody(body: unknown) {
  return parseIconBody(body) !== null;
}

// Icon size from the Iconify set: positive, reasonable view box dimensions only.
export function isIconSize(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 && value <= 4096;
}
