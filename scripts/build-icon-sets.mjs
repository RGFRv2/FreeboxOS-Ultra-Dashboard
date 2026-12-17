// Writes the custom-brand-icons set used by the icon search into dist-server/icons
// (run by npm run build:server):
//   node --import tsx scripts/build-icon-sets.mjs
// The set keeps only the bodies, sizes and aliases (see server/services/iconSets.ts),
// Brotli-compressed: @iconify-json/cbi stays a devDependency, outside the production image.
import { mkdirSync, writeFileSync } from 'node:fs';
import { brotliCompressSync, constants } from 'node:zlib';
import { ICON_SETS } from '../src/utils/iconSvg.ts';
import { compactFromPackages } from '../server/services/iconSets.ts';
import { CBI_LICENSE } from './build-cbi-icons.mjs';

const OUTPUT = new URL('../dist-server/icons/', import.meta.url);
mkdirSync(OUTPUT, { recursive: true });

const notices = [];
for (const prefix of ICON_SETS) {
  const { set, dropped } = compactFromPackages(prefix);
  if (set.license !== 'MIT') throw new Error(`@iconify-json/${prefix} ${set.version} is licensed ${set.license}, expected MIT`);
  const json = Buffer.from(JSON.stringify(set));
  const compressed = brotliCompressSync(json, {
    params: { [constants.BROTLI_PARAM_QUALITY]: 9, [constants.BROTLI_PARAM_SIZE_HINT]: json.length },
  });
  writeFileSync(new URL(`${prefix}.json.br`, OUTPUT), compressed);
  notices.push(`${prefix}: @iconify-json/${prefix} ${set.version}, license ${set.license}`);
  console.log(`${prefix}: ${Object.keys(set.icons).length} icons, ${Object.keys(set.aliases).length} aliases, `
    + `${json.length} bytes -> ${compressed.length} bytes; dropped ${JSON.stringify(dropped)}`);
}
writeFileSync(new URL('NOTICE.txt', OUTPUT), `Icon set used by the icon search. See THIRD_PARTY_NOTICES.md.
${notices.join('\n')}
Logos are trademarks of their owners, shown only to identify devices.

custom-brand-icons (https://github.com/elax46/custom-brand-icons) license:

${CBI_LICENSE}
`);
