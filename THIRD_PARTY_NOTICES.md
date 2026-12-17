# Mentions des tiers

## custom-brand-icons

- Projet : <https://github.com/elax46/custom-brand-icons> (auteurs indiqués par Iconify : Emanuele & rchiileea)
- Version : paquet npm `@iconify-json/cbi` 1.2.80 (devDependency, absent de l’image de production)
- Licence : MIT, selon le fichier LICENSE du dépôt depuis le 7 juillet 2026 (commit 65b2d662a1). Le paquet Iconify déclare MIT depuis sa version 1.2.79 (la 1.2.78 indiquait encore CC-BY-NC-SA-4.0, la licence antérieure du dépôt) ; `scripts/build-cbi-icons.mjs` et `scripts/build-icon-sets.mjs` refusent un paquet déclaré sous une autre licence.
- Fichiers copiés :
  - `src/generated/cbiIcons.ts` : tracés SVG des icônes de produits et des logos de marques utilisés par le logo automatique, produit par `scripts/build-cbi-icons.mjs` ; le texte de la licence y est repris dans un commentaire conservé dans le bundle du navigateur ;
  - `dist-server/icons/cbi.json.br` : jeu complet réduit pour la recherche d’icônes (voir plus bas), produit à la compilation par `scripts/build-icon-sets.mjs`, accompagné de `dist-server/icons/NOTICE.txt` qui reprend la licence.

```text
MIT License

Copyright (c) 2026

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## Couleurs de marques

Les couleurs de la table `BRANDS` (`src/utils/brandIcons.ts`) sont les valeurs `hex` du fichier `data/simple-icons.json` de [Simple Icons](https://github.com/simple-icons/simple-icons) 16.40.0, publiées sous CC0 1.0 Universal (<https://creativecommons.org/publicdomain/zero/1.0/>). Seules ces valeurs sont reprises, aucune icône Simple Icons. Elles peuvent être éclaircies à l’affichage pour rester lisibles sur le fond sombre de l’interface (contraste d’au moins 3:1).

## Marques

Les logos et formes de produits affichés sont des marques de leurs propriétaires respectifs. Le tableau de bord les utilise uniquement pour identifier les appareils du réseau local ; leur présence n’implique ni partenariat ni approbation. Les consoles Xbox et Nintendo et les Fire TV ne reçoivent pas d’icône automatique ; leurs icônes restent disponibles dans la recherche.

## Recherche d’icônes

Le jeu complet custom-brand-icons est réduit à la compilation par `scripts/build-icon-sets.mjs` (tracés, dimensions et alias) et placé, compressé, dans `dist-server/icons/`. Le serveur du tableau de bord le sert à l’éditeur de logo ; il n’est téléchargé depuis aucun CDN. Les icônes retirées (masquées) du jeu, les icônes de plus de 40 Ko et celles dont le SVG sort du sous-ensemble autorisé (formes simples, sans script, lien, style ni événement) sont écartées.
