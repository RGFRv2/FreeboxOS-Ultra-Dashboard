// Icon search over the custom-brand-icons set loaded by iconSets.ts: case and accent
// insensitive, on icon names and alias names, with a few French words translated.
import type { IconData, IconSet } from '../../src/utils/iconSvg.js';

export const MAX_SEARCH_LIMIT = 60;
export const DEFAULT_SEARCH_LIMIT = 30;
export const MAX_QUERY_LENGTH = 64;
const MAX_QUERY_WORDS = 6;

// French word (normalized: lowercase, no accents) -> English words used by the cbi icon
// names. The French word itself is searched too. Only translations that find cbi icons.
export const FRENCH_SYNONYMS: Record<string, string[]> = {
  sonnette: ['doorbell'],
  interphone: ['doorbell'],
  prise: ['plug', 'socket'],
  multiprise: ['powerstrip', 'plug', 'socket'],
  ampoule: ['bulb', 'lightbulb'],
  lampe: ['lamp', 'lightbulb'],
  eclairage: ['light', 'lamp', 'lightbulb'],
  lumiere: ['light', 'lamp', 'lightbulb'],
  enceinte: ['speaker'],
  tele: ['tv', 'television'],
  televiseur: ['tv', 'television'],
  television: ['tv', 'television'],
  camera: ['camera'],
  imprimante: ['printer'],
  aspirateur: ['robot'],
  thermostat: ['thermostat'],
  routeur: ['router'],
  repeteur: ['repeater', 'extender'],
  box: ['router', 'tvbox'],
  decodeur: ['tvbox', 'router'],
  serveur: ['server'],
  telephone: ['phone'],
  ordinateur: ['desktop', 'computer'],
  pc: ['desktop', 'computer'],
  portable: ['laptop'],
  tablette: ['tablet'],
  montre: ['watch'],
  serrure: ['lock'],
  capteur: ['sensor'],
  detecteur: ['detector', 'sensor'],
  fumee: ['smoke'],
  alarme: ['alarm'],
  portail: ['gate'],
  garage: ['garage'],
  volet: ['shutter', 'blind', 'rollershutter'],
  store: ['blind'],
  ventilateur: ['fan'],
  climatisation: ['airconditioner'],
  climatiseur: ['airconditioner'],
  clim: ['airconditioner'],
  frigo: ['fridge'],
  refrigerateur: ['fridge'],
  congelateur: ['fridge'],
  lavevaisselle: ['dishwasher'],
  four: ['oven'],
  arrosage: ['sprinkler'],
  piscine: ['pool'],
  purificateur: ['airpurifier', 'purifier'],
};

export function normalizeSearch(value: string) {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ').trim();
}

// Words to look for in place of one query word: the word, then its translations.
// A French plural ("prises") uses the translations of its singular.
function synonymsOf(word: string) {
  return FRENCH_SYNONYMS[word] ?? (word.endsWith('s') ? FRENCH_SYNONYMS[word.slice(0, -1)] : undefined);
}

export function expandWord(word: string) {
  return [...new Set([word, ...(synonymsOf(word) ?? [])])];
}

// Joins the halves of a French compound split by normalizeSearch ("lave linge" -> "lavelinge")
// when the joined word is in the synonym table.
export function joinCompounds(words: string[]) {
  const joined: string[] = [];
  for (let index = 0; index < words.length; index++) {
    const pair = words[index] + (words[index + 1] ?? '');
    if (index + 1 < words.length && synonymsOf(pair)) {
      joined.push(pair);
      index++;
    } else {
      joined.push(words[index]);
    }
  }
  return joined;
}

export interface SearchEntry {
  set: IconSet;
  name: string;
  words: string[];
  // Names without separators, for "bell" in "doorbell".
  joined: string;
}

// aliases: other names of the icon in the set.
export function searchEntry(set: IconSet, name: string, aliases: string[] = []): SearchEntry {
  const pieces = [name, ...aliases].map(normalizeSearch);
  const words = [...new Set(pieces.flatMap(piece => piece.split(' ')).filter(Boolean))];
  return { set, name, words, joined: pieces.map(piece => piece.replace(/ /g, '')).join(' ') };
}

function wordScore(entry: SearchEntry, word: string) {
  if (entry.words.includes(word)) return 3;
  if (entry.words.some(candidate => candidate.startsWith(word))) return 2;
  return word.length >= 3 && entry.joined.includes(word) ? 1 : 0;
}

// Score of an icon for the query, 0 when one of the query words is missing.
export function scoreEntry(entry: SearchEntry, words: string[]) {
  let total = 0;
  for (const word of words) {
    let best = 0;
    expandWord(word).forEach((alternative, index) => {
      // A translation counts slightly less than the word typed.
      best = Math.max(best, wordScore(entry, alternative) * (index === 0 ? 1 : 0.9));
    });
    if (!best) return 0;
    total += best;
  }
  const phrase = words.join(' ');
  if (entry.name.replace(/-/g, ' ') === phrase) total += 5;
  return total;
}

export function parseSearchLimit(value: unknown) {
  if (value === undefined) return DEFAULT_SEARCH_LIMIT;
  if (typeof value !== 'string' || !/^\d{1,4}$/.test(value)) return null;
  return Math.min(MAX_SEARCH_LIMIT, Math.max(1, Number(value)));
}

export interface IconLookup {
  entries: SearchEntry[];
  get(set: IconSet, name: string): IconData | null;
}

export function searchIcons(catalog: IconLookup, query: string, limit = DEFAULT_SEARCH_LIMIT): IconData[] {
  const words = [...new Set(joinCompounds(normalizeSearch(query.slice(0, MAX_QUERY_LENGTH)).split(' ').filter(Boolean)))]
    .slice(0, MAX_QUERY_WORDS);
  if (!words.length) return [];
  const max = Math.min(MAX_SEARCH_LIMIT, Math.max(1, Math.floor(limit)));
  return catalog.entries
    .map(entry => ({ entry, score: scoreEntry(entry, words) }))
    .filter(match => match.score > 0)
    .sort((a, b) => b.score - a.score || a.entry.name.length - b.entry.name.length
      || a.entry.name.localeCompare(b.entry.name))
    .slice(0, max)
    .map(match => catalog.get(match.entry.set, match.entry.name))
    .filter((icon): icon is IconData => icon !== null);
}
