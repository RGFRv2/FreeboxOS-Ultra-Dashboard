import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  FRENCH_SYNONYMS, MAX_SEARCH_LIMIT, expandWord, joinCompounds, normalizeSearch, parseSearchLimit, searchIcons,
} from '../iconSearch.js';
import { IconCatalog, compactIconSet, getIconCatalog, validateIconSet, type CompactIconSet } from '../iconSets.js';
import { ICON_SETS, isSafeIconBody } from '../../../src/utils/iconSvg.js';

const path = (d = 'M0 0h24v24H0z') => `<path fill="currentColor" d="${d}"/>`;
const set = (icons: CompactIconSet['icons'], aliases = {}): CompactIconSet =>
  ({ prefix: 'cbi', version: '0', license: 'test', width: 24, height: 24, icons, aliases });

const catalog = new IconCatalog([set({
  'ring-doorbell': { body: path() },
  'eufy-doorbell': { body: path() },
  'aqara-g4': { body: path() },
  'apple-tv-box': { body: path() },
  'plug-eu': { body: path() },
  'bulb-candle': { body: path() },
  'robot-vacuum-alt': { body: path() },
  '3d-printer-nozzle': { body: path() },
  'tplink-router': { body: path() },
  'spotpear-custom-speaker': { body: path() },
  'lg-oled55': { body: path() },
  dishwasher: { body: path() },
}, { 'oled-tv': 'lg-oled55' })]);
const names = (query: string, limit?: number) => searchIcons(catalog, query, limit).map(icon => icon.name);

describe('icon search', () => {
  it('normalizes case and accents', () => {
    assert.equal(normalizeSearch('  Télé  CAMÉRA_extérieure! '), 'tele camera exterieure');
    assert.deepEqual(names('SONNETTE'), names('sonnette'));
    assert.deepEqual(names('Télé'), names('tele'));
  });

  it('translates a few French words', () => {
    assert.deepEqual(names('sonnette'), ['eufy-doorbell', 'ring-doorbell']);
    assert.deepEqual(names('télé'), ['lg-oled55', 'apple-tv-box']);
    assert.ok(names('prises').includes('plug-eu'));
    assert.ok(names('ampoule').includes('bulb-candle'));
    assert.ok(names('aspirateur').includes('robot-vacuum-alt'));
    assert.ok(names('imprimante').includes('3d-printer-nozzle'));
    assert.ok(names('routeur').includes('tplink-router'));
    assert.ok(names('enceinte').includes('spotpear-custom-speaker'));
    assert.deepEqual(expandWord('repeteur'), ['repeteur', 'repeater', 'extender']);
    assert.deepEqual(expandWord('thermostat'), ['thermostat']);
  });

  it('joins French compounds split by the normalization', () => {
    assert.deepEqual(joinCompounds(['lave', 'vaisselle']), ['lavevaisselle']);
    assert.deepEqual(joinCompounds(['lave', 'vaisselle', 'noir']), ['lavevaisselle', 'noir']);
    assert.deepEqual(joinCompounds(['lave', 'auto']), ['lave', 'auto']);
    assert.deepEqual(names('lave-vaisselle'), ['dishwasher']);
  });

  it('keeps the synonym table normalized', () => {
    for (const [word, synonyms] of Object.entries(FRENCH_SYNONYMS)) {
      assert.equal(normalizeSearch(word), word);
      for (const synonym of synonyms) assert.match(synonym, /^[a-z0-9]+$/, word);
    }
  });

  it('matches every word, on names and aliases', () => {
    assert.deepEqual(names('ring doorbell'), ['ring-doorbell']);
    assert.deepEqual(names('oled tv'), ['lg-oled55']);
    assert.deepEqual(names('bell'), ['eufy-doorbell', 'ring-doorbell']);
    assert.deepEqual(names('aqara'), ['aqara-g4']);
    assert.deepEqual(names('zzz'), []);
    assert.deepEqual(names('  --  '), []);
    assert.deepEqual(searchIcons(catalog, 'aqara')[0], { set: 'cbi', name: 'aqara-g4', body: path(), width: 24, height: 24 });
  });

  it('limits the results', () => {
    assert.equal(names('r').length, 3);
    assert.equal(names('r', 2).length, 2);
    assert.equal(names('r', 0).length, 1);
    assert.equal(parseSearchLimit(undefined), 30);
    assert.equal(parseSearchLimit('5'), 5);
    assert.equal(parseSearchLimit('0'), 1);
    assert.equal(parseSearchLimit('500'), MAX_SEARCH_LIMIT);
    for (const invalid of ['-1', '1.5', 'abc', '', ['5']]) assert.equal(parseSearchLimit(invalid), null);
  });

  it('finds icons by name or alias, never by inherited properties', () => {
    assert.equal(catalog.get('cbi', 'oled-tv')?.name, 'lg-oled55');
    assert.equal(catalog.get('cbi', 'constructor'), null);
    assert.equal(catalog.get('cbi', 'apple'), null);
    assert.equal(catalog.get('cbi', '../cbi'), null);
  });
});

describe('icon set', () => {
  it('keeps only usable icons and simple aliases', () => {
    const { set: compact, dropped } = compactIconSet({
      prefix: 'cbi', width: 24, height: 24,
      icons: {
        ok: { body: path() },
        hidden: { body: path(), hidden: true },
        evil: { body: '<path d="M0 0" onload="alert(1)"/>' },
        huge: { body: path('M0 0' + ' L1 1'.repeat(10_000)) },
        Upper: { body: path() },
      },
      aliases: { 'ok-alias': { parent: 'ok' }, chained: { parent: 'ok-alias' }, rotated: { parent: 'ok', rotate: 1 }, orphan: { parent: 'evil' } },
    }, { version: '1', license: 'MIT' });
    assert.deepEqual(Object.keys(compact.icons), ['ok']);
    assert.deepEqual(compact.icons.ok, { body: path() });
    assert.deepEqual(compact.aliases, { 'ok-alias': 'ok', chained: 'ok' });
    assert.deepEqual(dropped, { hidden: 1, svg: 1, size: 1, name: 1, alias: 2 });
    assert.throws(() => compactIconSet({ prefix: 'mdi', icons: {} }, { version: '1', license: 'MIT' }));
  });

  it('checks a set file, and every body again before serving it', () => {
    const tampered = validateIconSet({
      prefix: 'cbi', width: 24, height: 24,
      icons: {
        good: { body: path() }, bad: { body: '<script>alert(1)</script>' }, 'big-box': { body: path(), width: 1e9 },
        'no-body': { width: 24 }, Upper: { body: path() },
      },
      aliases: { alias: 'good', lost: 'missing', worse: 'bad' },
    }, 'cbi');
    assert.ok(tampered);
    assert.deepEqual(Object.keys(tampered.icons), ['good', 'bad']);
    assert.deepEqual(tampered.aliases, { alias: 'good', worse: 'bad' });
    const served = new IconCatalog([tampered]);
    assert.equal(served.get('cbi', 'good')?.body, path());
    assert.equal(served.get('cbi', 'bad'), null);
    assert.equal(served.get('cbi', 'worse'), null);
    assert.deepEqual(searchIcons(served, 'bad').map(icon => icon.name), []);
    assert.equal(validateIconSet({ prefix: 'mdi', width: 24, height: 24, icons: {}, aliases: {} }, 'cbi'), null);
  });

  it('loads the installed custom-brand-icons set with safe bodies', async () => {
    const real = await getIconCatalog();
    assert.deepEqual(real.loadedSets, [...ICON_SETS]);
    assert.deepEqual(ICON_SETS, ['cbi']);
    assert.ok(real.entries.length > 1_000);
    assert.equal(real.get('cbi', 'aqara-g4')?.set, 'cbi');
    const aqara = searchIcons(real, 'aqara', 60);
    assert.ok(aqara.length > 10 && aqara.every(icon => icon.set === 'cbi'));
    const found = (query: string, name: string) =>
      assert.ok(searchIcons(real, query, 60).some(icon => icon.name === name), `${query} -> ${name}`);
    found('sonnette', 'ring-doorbell');
    found('prise', 'plug-eu');
    found('ampoule', 'bulb-candle');
    found('serveur', 'server');
    found('volets', 'shutter-0');
    found('ventilateur', 'ceiling-fan');
    found('clim', 'air-conditioner');
    found('réfrigérateur', 'lg-fridge');
    found('lave vaisselle', 'dishwasher-salt');
    found('portable', 'laptop');
    found('détecteur fumée', 'smoke-detector');
    found('arrosage', 'sprinkler');
    found('purificateur', 'xiaomi-air-purifier');
    // Every translation finds at least one cbi icon.
    for (const [word, synonyms] of Object.entries(FRENCH_SYNONYMS)) {
      for (const synonym of synonyms) assert.ok(searchIcons(real, synonym, 1).length > 0, `${word} -> ${synonym}`);
    }
    for (const icon of searchIcons(real, 'a', 60)) assert.ok(isSafeIconBody(icon.body));
    // No automatic Xbox logo, but it can be chosen by hand.
    assert.ok(real.get('cbi', 'xbox'));
  });
});
