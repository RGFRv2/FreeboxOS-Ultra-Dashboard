# Freebox OS Ultra Dashboard

<div align="center">

![Freebox Ultra](https://img.shields.io/badge/Freebox-Ultra-red?style=for-the-badge)
![Freebox Delta](https://img.shields.io/badge/Freebox-Delta-red?style=for-the-badge)
![Freebox Pop](https://img.shields.io/badge/Freebox-Pop-red?style=for-the-badge)
![Beta](https://img.shields.io/badge/Status-BETA-orange?style=for-the-badge)
![Docker](https://img.shields.io/badge/Docker-Ready-blue?style=for-the-badge&logo=docker)
![React](https://img.shields.io/badge/React-19-blue?style=for-the-badge&logo=react)
![TypeScript](https://img.shields.io/badge/TypeScript-5.8-blue?style=for-the-badge&logo=typescript)
![License](https://img.shields.io/badge/License-MIT-green?style=for-the-badge)

**Un dashboard moderne et complet pour la Freebox Ultra, Delta & Pop**

[Installation Docker](#installation-docker-recommandee) | [Fonctionnalites](#fonctionnalites) | [Configuration](#configuration) | [Securite](#securite-docker) | [Developpement](#developpement) | [Tests](#tests)

</div>

---

![Dashboard Principal](img-capture/02.png)

> **Version BETA** - Ce projet est en cours de developpement. Des bugs peuvent etre presents et certaines fonctionnalites peuvent ne pas fonctionner comme prevu. N'hesitez pas a [signaler les problemes](../../issues) rencontres.

## Compatibilite

| Modele | Support | VMs |
|--------|---------|-----|
| **Freebox Ultra** | Complet | Oui |
| **Freebox Delta** | Complet | Oui |
| **Freebox Pop** | Complet | Non |
| **Freebox Mini 4K** | Test | Non |
| **Freebox Revolution** | Test | Non |

## Apercu

Freebox OS Ultra Dashboard est une interface web alternative pour gerer votre Freebox. Construit avec React 19 et Express 5, il offre une experience utilisateur fluide et moderne avec des donnees en temps reel.

### Captures d'ecran

<details>
<summary>Voir les captures d'ecran</summary>

![Screenshot 01](img-capture/02.png)
![Screenshot 02](img-capture/01.png)
![Screenshot 03](img-capture/03.png)
![Screenshot 04](img-capture/04.png)
![Screenshot 05](img-capture/05.png)
![Screenshot 06](img-capture/06.png)
![Screenshot 07](img-capture/07.png)
![Screenshot 08](img-capture/08.png)
![Screenshot 09](img-capture/09.png)
![Screenshot 10](img-capture/10.png)
![Screenshot 11](img-capture/11.png)
![Screenshot 12](img-capture/12.png)
![Screenshot 13](img-capture/13.png)
![Screenshot 14](img-capture/14.png)
![Screenshot 15](img-capture/15.png)
![Visualisation Reseau](img-capture/16.png)
![Visualisation Reseau - Recherche et filtres](img-capture/17.png)
![Accueil - Ping et coupures](img-capture/18.png)
![Analytique - Historique des coupures](img-capture/19.png)

<p align="center">
  <img src="img-capture/20.png" alt="Accueil sur mobile" width="300">
  <img src="img-capture/21.png" alt="Reseau sur mobile - Filtres" width="300">
</p>
</details>

## Installation Docker (Recommandee)

Docker est la methode recommandee pour deployer sur NAS (Synology, QNAP), Raspberry Pi ou serveurs.

### Prerequis
- Docker et Docker Compose installes
- Acces au meme reseau local que la Freebox

### Deux methodes de deploiement

Le `docker-compose.yml` du depot construit l'image depuis les sources (bloc `build:`). La CI publie aussi l'image sur GitHub Container Registry : `ghcr.io/rgfrv2/freeboxos-ultra-dashboard`, pour `linux/amd64` et `linux/arm64`. Tags : `latest` et `main` suivent la branche `main`. Le numero de version (par exemple `1.2.0`) et sa forme courte (`1.2`) ne sont publies qu'a chaque release (tag Git `v1.2.0`) : une image figee sur une version ne change donc plus.

#### Image pre-construite (ghcr.io)

Dans `docker-compose.yml`, remplacez le bloc `build:` du service `freebox-dashboard` par l'image, de preference figee sur une version :

```yaml
services:
  freebox-dashboard:
    image: ghcr.io/rgfrv2/freeboxos-ultra-dashboard:1.2.0
```

```bash
docker compose pull
docker compose up -d
```

**Avantages :**
- Demarrage rapide (pas de compilation)
- Image testee par la CI avant publication
- Bandeau de nouvelle version (voir [Mise a jour Docker](#mise-a-jour-docker))

Sans Docker Compose, cette commande reprend les reglages de `docker-compose.yml` :

```bash
docker run -d --name freebox-dashboard --restart unless-stopped \
  -p 7505:3000 \
  -v freebox_dashboard_data:/app/data \
  --read-only --tmpfs /tmp:size=16m \
  --cap-drop ALL --security-opt no-new-privileges:true \
  --cpus 1 --memory 256m --pids-limit 64 \
  ghcr.io/rgfrv2/freeboxos-ultra-dashboard:1.2.0
```

L'image definit deja `NODE_ENV=production`, `PORT=3000`, `FREEBOX_HOST=mafreebox.freebox.fr` et `FREEBOX_TOKEN_FILE=/app/data/freebox_token.json`. Les autres variables (voir [Configuration](#configuration)) se passent avec `-e` ou `--env-file`.

#### Build depuis les sources

Pour tester des modifications ou contribuer :

```bash
# Build et lancement avec docker-compose.yml
docker compose up -d --build

# Variante : conteneur freebox-dashboard-local, volume freebox_dashboard_data_local,
# serveur MCP construit depuis mcp-server/
docker-compose -f docker-compose.local.yml up -d --build
```

Une image construite localement ne connait pas son depot GitHub (`DASHBOARD_REPOSITORY` vide) : elle ne cherche pas de nouvelle version.

#### Mode developpement avec Hot Reload

Pour developper avec recompilation automatique et rafraichissement du navigateur :

```bash
# Lancer le mode dev avec hot reload
docker compose -f docker-compose.dev.yml up --build
```

# Exemple avec des ports alternatifs 
```bash 
DASHBOARD_PORT=5777 SERVER_PORT=5776 docker compose -f docker-compose.dev.yml up --build
```

- **Frontend** : http://localhost:3000 (Vite HMR - rafraichissement instantane)
- **Backend API** : http://localhost:3001 (redemarrage auto avec tsx watch)

Les modifications de fichiers sources sont automatiquement detectees et appliquees sans redemarrer le conteneur.

> **Note:** En mode developpement local (sans Docker), Vite utilise le port 5173 par defaut.

### Lancement rapide

```bash
# Cloner le depot
git clone https://github.com/RGFRv2/FreeboxOS-Ultra-Dashboard.git
cd FreeboxOS-Ultra-Dashboard

# Build et lancement (docker-compose.yml)
docker compose up -d --build

# Mot de passe genere au premier demarrage (si DASHBOARD_PASSWORD est vide)
docker compose logs freebox-dashboard | grep -A1 "Mot de passe du dashboard"
```

Le dashboard sera accessible sur :
- **http://localhost:7505** - depuis la machine hote
- **http://IP_DU_SERVEUR:7505** - depuis un autre appareil du reseau (remplacez `IP_DU_SERVEUR` par l'adresse IP de la machine ou Docker est installe, ex: `192.168.1.100`)

### Configuration Docker

Personnalisez le deploiement avec des variables d'environnement :

```bash
# Changer le port (defaut: 7505)
DASHBOARD_PORT=8080 docker-compose up -d

# Ou avec un fichier .env
echo "DASHBOARD_PORT=8080" > .env
docker-compose up -d
```

Ces deux variables ne servent qu'au fichier Compose :

| Variable | Defaut | Description |
|----------|--------|-------------|
| `DASHBOARD_PORT` | `7505` | Port d'acces au dashboard sur l'hote |
| `DASHBOARD_BIND` | `0.0.0.0` | Adresse d'ecoute sur l'hote : `127.0.0.1` pour un acces local uniquement, ou l'IP LAN de la machine |

`docker-compose.yml` transmet aussi au conteneur `VITE_LOGO_DEV_TOKEN`, `FREEBOX_HOST`, `DASHBOARD_PASSWORD`, `TRUST_PROXY`, `FREEBOX_ALLOWED_URLS`, `FREEBOX_TLS_VERIFY` et `DASHBOARD_UPDATE_CHECK`. Les autres variables du serveur (voir [Configuration](#configuration)) doivent etre ajoutees a la liste `environment` du service.

### Mise a jour Docker

L'image publiee connait son depot GitHub (`DASHBOARD_REPOSITORY`, fixe par la CI). Quand le dashboard est ouvert, le serveur compare au plus toutes les 6 h la version installee (`package.json`) au plus grand tag `vX.Y.Z` du depot, et un bandeau signale une version plus recente. La mise a jour reste manuelle (ou via Renovate si l'image est figee sur une version). Les images compilees localement ne consultent pas GitHub ; `DASHBOARD_UPDATE_CHECK=false` coupe la verification.

Apres un redeploiement, les onglets ouverts proposent **Actualiser** sous une minute ou au retour sur la page.

```bash
# Image pre-construite : changer le tag de l'image, puis
docker compose pull
docker compose up -d

# Build depuis les sources
git pull
docker compose up -d --build
```

### Persistance du token

Le token d'authentification est automatiquement sauvegarde dans un volume Docker (`freebox_dashboard_data`, monte sur `/app/data`). Il persiste entre les redemarrages et mises a jour du conteneur.

Le meme volume contient aussi :
- `dashboard_password` : le mot de passe genere au premier demarrage
- `.device-logos.json` : les logos choisis pour le reseau et par appareil
- `.outage_history.json` et `.outage_state.json` : l'historique des coupures
- `.outage_monitor_paused` : present apres une deconnexion explicite de la Freebox
- `.reboot_schedule.json` : le planning de redemarrage

Le serveur cree le token et ces fichiers avec les droits `0600`, sauf le planning de redemarrage.

### Commandes Docker utiles

```bash
# Voir les logs en temps reel
docker-compose logs -f

# Redemarrer le conteneur
docker-compose restart

# Arreter le conteneur
docker-compose down

# Mettre a jour vers la derniere version
git pull
docker-compose build --no-cache
docker-compose up -d
```

### Securite Docker

L'image Docker est configuree avec les bonnes pratiques de securite :
- Utilisateur non-root (`freebox`)
- Health check automatique
- Variables d'environnement configurables (pas de secrets hardcodes)

Ce fork durcit aussi le serveur et le conteneur. Le detail des failles corrigees est dans [SECURITY.md](SECURITY.md).

#### Acces au dashboard
- **Mot de passe obligatoire** - `DASHBOARD_PASSWORD`, ou un mot de passe aleatoire genere au premier demarrage (voir [Mot de passe du dashboard](#mot-de-passe-du-dashboard)). Le serveur ne garde en memoire qu'une empreinte scrypt salee.
- **Session** - Cookie `HttpOnly` et `SameSite=Strict`, valable 7 jours, avec `Secure` quand la requete arrive en HTTPS (derriere un proxy declare par `TRUST_PROXY`). Les sessions sont gardees en memoire : un redemarrage du serveur deconnecte les navigateurs.
- **Anti-bruteforce** - Apres 5 echecs, une adresse IP est bloquee jusqu'a 15 minutes apres le premier echec.
- **Toute l'API est protegee** - Chaque route `/api` exige une session, sauf `/api/health`, `/api/dashboard-auth/status` et `/api/dashboard-auth/login`. Le WebSocket `/ws/connection` aussi. Le controle a lieu avant la lecture du corps JSON.
- **Verification d'origine** - Les requetes qui modifient (autres que GET, HEAD, OPTIONS) et l'ouverture du WebSocket sont refusees si l'en-tete `Origin` ne correspond pas a l'hote (CSRF, detournement de WebSocket). `X-Forwarded-Host` n'est lu que depuis un proxy de confiance.
- **Pas de CORS en production** - Le frontend est servi par la meme origine. En developpement, seuls `http://localhost:3000` et `http://localhost:5173` sont acceptes.

#### En-tetes HTTP
Le serveur pose lui-meme ses en-tetes (sans helmet) :
- `Content-Security-Policy` : scripts limites a la meme origine, connexions a la meme origine et en WebSocket, images limitees a `img.logo.dev`, `cdn.jsdelivr.net` et aux adresses Freebox autorisees, `frame-ancestors 'none'`, `object-src 'none'`
- `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, `Cross-Origin-Opener-Policy: same-origin`
- `X-Powered-By` desactive

#### Liaison avec la Freebox
- **TLS verifie** - Le serveur n'accepte que les deux autorites racines Freebox (ECC et RSA) publiees dans le [SDK](https://dev.freebox.fr/sdk/os/), pour l'API comme pour le WebSocket. En acces par IP, le certificat est verifie au nom `mafreebox.freebox.fr`. `FREEBOX_TLS_VERIFY=false` coupe cette verification (deconseille, un avertissement s'affiche au demarrage) ; HTTPS reste obligatoire et les redirections sont refusees.
- **Adresses autorisees** - Le serveur ne contacte que `https://mafreebox.freebox.fr`, `FREEBOX_URL`, `https://<FREEBOX_LOCAL_IP>` et les adresses de `FREEBOX_ALLOWED_URLS`, en HTTPS.
- **Token dans un fichier** - Le token de l'application est ecrit dans `FREEBOX_TOKEN_FILE` avec les droits `0600`. Un fichier plus ouvert, laisse par une ancienne version, est corrige au chargement.
- **Ping sans shell** - La commande `ping` est lancee par `execFile`, et la cible doit etre une IP ou un nom d'hote valide.

#### Conteneur (`Dockerfile` et `docker-compose.yml`)
- **Utilisateur non root** - `freebox` (uid 1001). Les fichiers de l'application appartiennent a root ; seul `/app/data` est modifiable.
- **Serveur precompile** - Le backend est compile par esbuild (`dist-server/index.js`) et lance avec `node`.
- **Images de base figees** - `node:24.24.0-alpine3.25`.
- **Systeme de fichiers en lecture seule** - `read_only: true`, avec `/tmp` en tmpfs de 16 Mo.
- **Capacites retirees** - `cap_drop: ALL` (le ping passe par les sockets ICMP non privilegies) et `no-new-privileges:true`.
- **Limites** - 1 CPU, 256 Mo de memoire, 64 processus, 32 Mo reserves.
- **Health check** - `GET /api/health` toutes les 30 s.
- **Port publie** - Sur `0.0.0.0` par defaut ; `DASHBOARD_BIND=127.0.0.1` le limite a la machine hote.
- **Contexte de build** - `.dockerignore` exclut les fichiers `.env`, le token et les donnees.

Merci à [Loule95450](https://github.com/Loule95450) & [Rayandri](https://github.com/Rayandri) pour la pull-request.

## Integration MCP — Piloter la Freebox via Claude AI (Optionnel)

Le dashboard peut etre complete par un serveur [MCP (Model Context Protocol)](https://github.com/leto1210/mafreebox-mcpserver) qui permet de piloter votre Freebox en langage naturel depuis **Claude Desktop**. La version actuelle (v1.5.0) expose **116 outils** couvrant la quasi-totalite de l'API Freebox OS.

Exemples de commandes possibles :
- *"Quels appareils sont connectes en ce moment ?"*
- *"Montre-moi les telechargements en cours"*
- *"Quelle est la temperature de ma Freebox ?"*
- *"Ouvre le port 8080 vers mon serveur 192.168.1.10"*
- *"Demarre la VM Ubuntu"*
- *"Cree un repertoire sur le disque Freebox"*
- *"Montre-moi la configuration IPv6"*
- *"Liste les distributions VM disponibles"*

### Activation

Le serveur MCP est un **profil Docker Compose optionnel** — les utilisateurs qui n'en veulent pas ne sont pas impactes.

```bash
# Production (image pre-construite)
docker-compose --profile mcp up -d

# Developpement local (build depuis les sources)
docker-compose -f docker-compose.local.yml --profile mcp up -d --build
```

### Configuration Claude Desktop

Editez le fichier de configuration Claude Desktop :
- **macOS** : `~/Library/Application Support/Claude/claude_desktop_config.json`
- **Windows** : `%APPDATA%\Claude\claude_desktop_config.json`

```json
{
  "mcpServers": {
    "freebox": {
      "command": "docker",
      "args": [
        "run", "--rm", "-i",
        "-v", "freebox_mcp_data:/app/data",
        "-e", "FREEBOX_HOST=mafreebox.freebox.fr",
        "ghcr.io/leto1210/mafreebox-mcpserver:v1.5.0"
      ]
    }
  }
}
```

> **`-i` et non `-it`** : Claude Desktop communique via stdio sans TTY.

### Premiere connexion MCP

1. Dans Claude Desktop, demandez : **"Connecte-toi a ma Freebox"**
2. Claude appellera `freebox_authorize`
3. **Sur votre Freebox** : un message s'affiche sur l'ecran LCD
4. **Appuyez sur `>`** pour autoriser l'application
5. Demandez a Claude : **"Verifie si l'autorisation est accordee"**
6. Le token est sauvegarde — les prochaines sessions sont automatiques

> Pour plus de details, consultez le [README du serveur MCP](https://github.com/leto1210/mafreebox-mcpserver).

## Premiere connexion

Au premier lancement, vous devrez autoriser l'application sur la Freebox :

1. Accedez au dashboard (http://localhost:7505 ou votre IP)
2. Cliquez sur **"Connecter"** dans l'interface
3. **Sur votre Freebox** : Un message s'affichera sur l'ecran LCD
4. Appuyez sur la **fleche droite** (>) de la Freebox pour autoriser
5. L'application est maintenant connectee !

> **Note:** Pour certaines fonctionnalites (WPS, VPN, etc.), vous devrez peut-etre activer des permissions supplementaires dans Freebox OS > Parametres > Gestion des acces > Applications.

## Fonctionnalites

### Dashboard Principal
- **Debit en temps reel** - Surveillance du debit descendant/montant avec graphiques sparkline
- **Statut de connexion** - Etat de la ligne fibre, type de connexion, latence
- **Informations systeme** - Temperature CPU, utilisation memoire, uptime
- **Appareils connectes** - Liste des appareils sur le reseau local
- **Ping, gigue et perte** - 5 pings vers `8.8.8.8` a l'ouverture, puis toutes les 60 s : latence moyenne, gigue (ecart-type des temps de reponse) et perte de paquets. Route `GET /api/speedtest/ping` (`target`, `count` de 1 a 20).
- **Disponibilite sur 30 jours** - Un carre par jour (OK, incident, hors ligne, inconnu), redemarrages marques, pourcentage de disponibilite. Le resume des coupures sous la grille donne leur nombre, leur duree totale et la derniere coupure.

![Accueil - Ping et coupures](img-capture/18.png)

### WiFi
- **Gestion des reseaux** - Configuration des bandes 2.4GHz, 5GHz et 6GHz (Ultra uniquement)
- **WPS** - Activation/desactivation du WPS avec bouton push
- **Filtrage MAC** - Gestion de la liste blanche/noire
- **QR Code** - Generation de QR codes pour connexion rapide

### VPN
- **Multi-protocoles** - Support OpenVPN (routed/bridge), PPTP, WireGuard
- **Gestion des serveurs** - Demarrage/arret des serveurs VPN
- **Statistiques** - Nombre de connexions actives

### Telechargements
- **Gestionnaire complet** - Ajout de torrents, URLs directes
- **Progression en temps reel** - Vitesse, ETA, statut
- **Controle** - Pause, reprise, suppression

### Fichiers
- **Explorateur** - Navigation dans les fichiers de la Freebox
- **Operations** - Copie, deplacement, renommage, suppression
- **Partage** - Creation de liens de partage

### Telephonie
- **Journal d'appels** - Historique complet avec filtres
- **Contacts** - Gestion du repertoire
- **Repondeur** - Ecoute des messages vocaux

### TV
- **Guide des programmes** - EPG en temps reel
- **Chaines** - Liste des chaines disponibles
- **Enregistrements** - Gestion des enregistrements programmes

### Machines Virtuelles (Ultra/Delta uniquement)
- **Gestion des VMs** - Demarrage, arret, redemarrage
- **Ressources** - vCPU, memoire et disque alloues
- **Creation** - Assistant de creation de VMs

### Controle Parental
- **Profils** - Creation de profils par utilisateur
- **Filtres** - Blocage de sites et categories
- **Horaires** - Plages horaires d'acces

### Analytiques
- **Historique bande passante** - Graphiques sur 1h, 24h, 7j
- **Temperatures** - Evolution des temperatures du systeme
- **Statistiques reseau** - Donnees detaillees de connexion
- **Historique des coupures** - Les 30 derniers evenements avec leurs dates et durees, et un resume sur 30 jours (redemarrages, coupures internet, box injoignable)

### Historique des coupures et disponibilite
- **Releve cote serveur** - Le serveur interroge la box toutes les minutes (toutes les 10 s quand elle ne repond plus), meme sans navigateur ouvert
- **Trois types de coupures** - Redemarrage de la box (detecte par son uptime), box injoignable depuis le dashboard (3 echecs de suite), coupure internet (lien WAN pas `up`)
- **Dashboard eteint** - Un arret du dashboard de plus de 5 minutes est note a part et ne compte pas comme une coupure
- **Conservation** - 500 evenements et 400 jours au plus, dans le volume de donnees. Route `GET /api/connection/outages`
- **Pause** - Une deconnexion explicite de la Freebox arrete le releve jusqu'a la connexion suivante
- **Grille de l'accueil** - La disponibilite est calculee seulement sur le temps couvert par le releve. Les jours sans releve (avant son debut, ou dashboard eteint) apparaissent en vert pale quand l'uptime de la box prouve qu'elle etait allumee, en gris sinon

![Analytique - Historique des coupures](img-capture/19.png)

### Visualisation Reseau
- **Topologie interactive** - Carte du reseau avec la Freebox au centre, l'ISP et tous les appareils connectes
- **Flux animes** - Flux de particules animees pour le WiFi, lignes solides pour l'Ethernet
- **Debits des ports de la Freebox** - Debit total de chaque port utilise et nombre d'appareils branches dessus, au-dessus de la legende (en haut de la vue Liste sur telephone). La Freebox mesure le trafic par port, pas par appareil : les appareils qui partagent un port, derriere un switch par exemple, affichent le nom de ce port a la place d'un debit.
- **Pan & Zoom** - Navigation libre avec deplacement, zoom molette/boutons et reset
- **Logos des appareils** - Affichage automatique des icones de produits et des logos de marques (Apple, Samsung, Google, etc.), integres a l'application ([custom-brand-icons](https://github.com/elax46/custom-brand-icons)) ou via [logo.dev](https://logo.dev) (optionnel, voir [configuration](#logos-des-appareils-optionnel))
- **Mode sans cle** - Fonctionne sans cle API avec les icones integrees et des icones generiques (Lucide Icons)
- **Logos par appareil** - Reglage par defaut et exceptions par appareil, enregistres par le serveur et partages entre les navigateurs (`PUT /api/lan/logos`, voir [Logos du reseau et des appareils](#logos-du-réseau-et-des-appareils))
- **Filtres et recherche** - Puces par bande (2.4 GHz, 5 GHz, 6 GHz si la box le gere, Ethernet) et par force du signal Wi-Fi (Fort a partir de -60 dBm, Moyen a partir de -70 dBm, Faible en dessous), avec le nombre d'appareils pour chacune. La recherche porte sur le nom, l'IP et l'adresse MAC, sans tenir compte des accents. Les appareils retenus restent affiches avec leur chemin jusqu'a la Freebox.
- **Repeteurs Wi-Fi Free** - Repeteurs detectes par l'API repeteur de la Freebox (a defaut par leur modele, leur type ou leur nom), appareils rattaches au repeteur qui les sert, groupes « via <repeteur> », nombre de repeteurs et d'appareils relies dans l'en-tete. Un repeteur peut etre redemarre depuis sa fiche (`POST /api/lan/repeaters/:id/reboot`).

![Visualisation Reseau](img-capture/16.png)
![Visualisation Reseau - Recherche et filtres](img-capture/17.png)

### Version mobile
- **Barre de navigation en bas** - Sous 768 px : Accueil, Reseau, Stats, Reglages et **Menu**. Le menu ouvre les autres pages, la deconnexion et le redemarrage de la Freebox. La barre tient compte de la zone basse de l'iPhone (`safe-area-inset-bottom`).
- **Page Reseau** - Vue Liste par defaut sur telephone (bouton Liste / Graphique), panneau Filtres et recherche repliable, carte sur toute la hauteur de l'ecran, zoom par pincement a deux doigts.
- **Cibles tactiles** - Boutons de la carte d'au moins 40 px, champs de saisie en 16 px (pas de zoom automatique sur iOS), commandes visibles sans survol sur les ecrans tactiles.
- **Grille de disponibilite** - Toucher un jour affiche son detail sous la grille.

<p align="center">
  <img src="img-capture/20.png" alt="Accueil sur mobile" width="300">
  <img src="img-capture/21.png" alt="Reseau sur mobile - Filtres" width="300">
</p>

### Bandeau de mise a jour
- **Rechargement apres redeploiement** - Quand le serveur sert un nouveau build, les onglets ouverts affichent « Mise a jour installee » et un bouton **Actualiser**.
- **Nouvelle version** - Avec l'image publiee, un bandeau signale un tag `vX.Y.Z` plus recent sur GitHub, avec un lien vers la release. Il peut etre masque pour cette version.
- **Verification** - Le navigateur interroge `GET /api/dashboard/version` toutes les 60 s et au retour sur l'onglet ; le serveur consulte GitHub au plus toutes les 6 h. Details dans [Mise a jour Docker](#mise-a-jour-docker).

## Logos des appareils (optionnel)

La page **Visualisation Reseau** peut afficher les logos des marques (Apple, Samsung, Google, Raspberry Pi, etc.) a cote de chaque appareil connecte. Une quarantaine d'icones de produits (HomePod, iPhone, prise Tapo, pont Hue, NAS, Chromecast, PS5...) et environ 35 logos de marques, tous issus de [custom-brand-icons](https://github.com/elax46/custom-brand-icons) (licence MIT), sont **integres a l'application**, sans requete externe ni cle. Ils sont dessines dans la couleur de la marque, eclaircie au besoin pour rester lisible sur fond sombre, ou en gris quand la couleur n'est pas connue. Pour les autres marques, les images peuvent venir de [logo.dev](https://logo.dev), de facon **entierement optionnelle**. En mode **Automatique**, l'icone du produit reconnu passe en premier, puis le logo integre de la marque, puis logo.dev si une cle est configuree, puis l'icone generique. Les consoles Xbox et Nintendo et les Fire TV ne recoivent pas d'icone automatique ; leurs icones restent disponibles dans la recherche.

### Obtenir une clé gratuite

1. Créez un compte sur [logo.dev](https://logo.dev). L’offre **Community** est gratuite, sans carte bancaire (500 000 images par mois).
2. Dans le tableau de bord, ouvrez **API keys** et copiez la **clé publique** (publishable key), qui commence par `pk_`.
3. Ajoutez-la au fichier `.env` de la stack, à côté du fichier Compose :

```bash
VITE_LOGO_DEV_TOKEN=pk_votre_cle_ici
```

4. Avec Docker Compose, la clé est lue au démarrage du conteneur : pas besoin de reconstruire l’image. Recréez le conteneur depuis le dossier du fichier Compose.

```bash
docker compose up -d --force-recreate freebox-dashboard
```

Un simple `restart` ne recharge pas les variables du fichier `.env`. Actualisez ensuite la page réseau.

Avec un fichier Compose personnalisé, ajoutez `VITE_LOGO_DEV_TOKEN=${VITE_LOGO_DEV_TOKEN:-}` à la liste `environment` du service `freebox-dashboard`. En développement sans Docker, relancez `npm run dev`.

La clé publique est visible dans le navigateur. Utilisez uniquement une clé publique `pk_`, jamais une clé secrète `sk_` : le serveur ignore toute autre valeur.

logo.dev permet de limiter une clé publique à certains sites (**Allowed domains only**). Cette option compare l’en-tête `Referer` des requêtes, que le tableau de bord n’envoie pas (`Referrer-Policy: no-referrer`, pour ne pas révéler son adresse) : avec elle, logo.dev refuse toutes les images et les icônes génériques s’affichent. Laissez-la désactivée pour cette clé.

### Ce qui est envoyé à logo.dev

Seul un nom de domaine de marque part vers `img.logo.dev`, avec la clé : par exemple `apple.com`. En mode **Automatique**, ce domaine vient d’une liste fixe du code, choisie à partir du fabricant de l’adresse MAC, du fabricant UPnP, du type d’appareil Freebox, des types de services mDNS ou du nom de l’appareil ; en mode **Marque**, c’est le domaine que vous saisissez. Le nom, l’adresse IP et l’adresse MAC des appareils ne sont jamais transmis à logo.dev.

Un nom d’appareil saisi à la main sur la Freebox prime sur le fabricant. Les fabricants de puces et de modules Wi-Fi (Espressif, Intel, LiteON…) et les adresses MAC aléatoires sont ignorés. Sans marque reconnue, l’appareil garde l’icône de son type.

### Logos du réseau et des appareils

Dans **Paramètres → Système → Logos des périphériques**, choisissez le réglage par défaut. **Automatique** détecte la marque de chaque appareil, **Icône générique** utilise son type, **Rechercher une icône** applique une icône trouvée par mot-clé (voir ci-dessous) et **Marque** applique un même domaine (par exemple `sony.com`) à tous les appareils sans exception individuelle.

Cliquez sur un appareil dans le graphique réseau ou la liste d’accueil pour définir une exception. Pour un répéteur, ouvrez **Modifier le logo**. **Par défaut du réseau** supprime l’exception. **Automatique** force la détection pour cet appareil, même si le réseau utilise les icônes génériques.

Le serveur du tableau de bord enregistre uniquement les modes, les domaines et les noms d’icônes dans `.device-logos.json`, dans le même volume que le jeton Freebox. Les navigateurs connectés à cette instance récupèrent les préférences au prochain rafraîchissement des appareils. Les anciens choix locaux peuvent être repris dans l’éditeur puis enregistrés pour les partager. Le domaine choisi est transmis à logo.dev pour l’aperçu.

**Image locale** conserve le fichier (PNG, JPEG ou WebP de 256 Ko maximum) dans ce navigateur uniquement, par adresse MAC ou identifiant. Un fichier SVG (512 Ko maximum) est accepté : le navigateur le convertit en PNG de 256 px avant de l’enregistrer, et le SVG lui-même n’est ni conservé ni envoyé au serveur. Elle est prioritaire sur les réglages partagés. **Retirer l’image locale** rétablit le logo partagé sans modifier les autres navigateurs.

### Rechercher une icône

Dans l’éditeur de logo, **Rechercher une icône** cherche par mot-clé, en français ou en anglais (`sonnette`, `prise`, `aqara`, `doorbell`, `apple`…), parmi les quelque 1 900 icônes de [custom-brand-icons](https://github.com/elax46/custom-brand-icons) (produits et marques de la domotique, licence MIT), servies par le serveur du tableau de bord lui-même, sans CDN ni requête externe.

La couleur peut être celle de la marque (si elle est connue, éclaircie au besoin pour rester lisible sur fond sombre), celle du thème ou une couleur personnalisée. Le choix est partagé comme les autres réglages, sous la forme `icon:cbi:<nom>`, suivie de `:theme` ou `:#rrggbb` pour une autre couleur que celle de la marque (par exemple `icon:cbi:aqara-g4:theme`). Le jeu complet, réduit et compressé à la compilation (environ 1,4 Mo), est chargé par le serveur à la première recherche. Seules des formes SVG simples sont acceptées et dessinées, sans script, lien ni style. Les détails des licences sont dans [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

### Sans logos

Si aucune clé n’est configurée (`VITE_LOGO_DEV_TOKEN` vide, absente ou invalide), le tableau de bord n’envoie **aucune requête** à logo.dev : chaque appareil affiche l’icône intégrée de son produit ou de sa marque s’il en existe une, sinon l’**icône générique** de son type (Lucide Icons), sans erreur. Les images locales restent disponibles. Une image logo.dev qui ne se charge pas est elle aussi remplacée par l’icône générique.

## Configuration

Le serveur lit ces variables d'environnement au demarrage. Hors Docker, il lit aussi un fichier `.env` place a la racine du projet. Avec Docker, voir [Configuration Docker](#configuration-docker) pour celles que `docker-compose.yml` transmet deja.

| Variable | Role | Defaut | Exemple | Usage |
|----------|------|--------|---------|-------|
| `DASHBOARD_PASSWORD` | Mot de passe du dashboard (voir ci-dessous) | _(vide)_ : mot de passe genere au premier demarrage | `une-phrase-de-passe-longue` | Normal |
| `FREEBOX_HOST` | Nom d'hote de la Freebox, pour l'API et le WebSocket natif | `mafreebox.freebox.fr` | `mafreebox.freebox.fr` | Normal |
| `FREEBOX_URL` | URL complete de l'API Freebox, prioritaire sur `FREEBOX_HOST` pour l'API. HTTPS obligatoire | `https://<FREEBOX_HOST>` | `https://mafreebox.freebox.fr` | Normal (rare) |
| `FREEBOX_LOCAL_IP` | IP de l'option « IP locale » de la fenetre de connexion, ajoutee aux adresses autorisees en HTTPS | `192.168.1.254` | `192.168.1.254` | Normal (rare) |
| `FREEBOX_ALLOWED_URLS` | Adresses de Freebox supplementaires, separees par des virgules (HTTPS uniquement) | _(vide)_ | `https://192.168.1.1` | Normal (rare) |
| `FREEBOX_TOKEN_FILE` | Fichier du token de l'application. Son dossier recoit aussi le mot de passe genere, les logos et l'historique des coupures | `.freebox_token` a la racine du projet ; `/app/data/freebox_token.json` dans l'image | `/app/data/freebox_token.json` | Normal |
| `FREEBOX_TLS_VERIFY` | `false` coupe la verification du certificat de la Freebox (deconseille) | _(vide)_ : verification active | `false` | Depannage |
| `TRUST_PROXY` | A definir uniquement derriere un reverse proxy HTTPS : `true`, un nombre de proxys, ou une liste d'adresses ou de sous-reseaux | _(vide)_ : en-tetes `X-Forwarded-*` ignores | `1`, `loopback`, `10.0.0.0/8` | Normal (avec proxy) |
| `DASHBOARD_UPDATE_CHECK` | `false` desactive la recherche de nouvelle version sur GitHub | _(vide)_ | `false` | Normal |
| `DASHBOARD_REPOSITORY` | Depot GitHub `proprietaire/nom` dont les tags `vX.Y.Z` sont compares a la version installee. Fixe par la CI dans l'image publiee | _(vide)_ : pas de verification | `RGFRv2/FreeboxOS-Ultra-Dashboard` | Normal (fixe par l'image) |
| `VITE_LOGO_DEV_TOKEN` | Cle publique [logo.dev](https://logo.dev) (`pk_...`), lue au demarrage du conteneur | _(vide)_ : icones integrees et generiques | `pk_votre_cle_ici` | Normal |
| `FREEBOX_APP_ID` | Identifiant de l'application aupres de la Freebox | `fr.freeboxos.dashboard` | `fr.freeboxos.dashboard` | Normal (rare, avant la premiere autorisation) |
| `FREEBOX_APP_NAME` | Nom affiche dans Freebox OS > Gestion des acces | `Freebox Dashboard` | `Freebox Dashboard` | Normal (rare) |
| `FREEBOX_APP_VERSION` | Version envoyee a la Freebox | `1.0.0` | `1.0.0` | Normal (rare) |
| `FREEBOX_DEVICE_NAME` | Nom de l'appareil envoye a la Freebox lors de l'enregistrement | `Dashboard Web App` | `Dashboard Web App` | Normal (rare) |
| `FREEBOX_API_VERSION` | Version de l'API Freebox utilisee | `v14` | `v15` | Developpement |
| `PORT` | Port d'ecoute du serveur, prioritaire sur `SERVER_PORT` | `3001` ; `3000` dans l'image | `3000` | Normal |
| `SERVER_PORT` | Port d'ecoute si `PORT` est absent ; port publie de l'API dans `docker-compose.dev.yml` | `3001` | `3001` | Developpement |
| `HOST` | Adresse d'ecoute du serveur | `0.0.0.0` | `127.0.0.1` (hors Docker, acces local uniquement) | Normal |
| `NODE_ENV` | `production` sert le frontend compile et desactive CORS | _(vide)_ ; `production` dans l'image | `production` | Normal (fixe par l'image) |
| `MOCK_FREEBOX_MODEL` | Simule un modele de Freebox : `ultra`, `delta`, `pop`, `revolution` | _(vide)_ | `pop` | Developpement |

### Mot de passe du dashboard

Le dashboard demande un mot de passe avant tout acces a l'API.

- Si `DASHBOARD_PASSWORD` est defini, il est utilise tel quel. Un avertissement s'affiche s'il fait moins de 12 caracteres.
- Sinon, le serveur reprend le mot de passe stocke dans `dashboard_password`, dans le dossier de `FREEBOX_TOKEN_FILE` (`/app/data` dans l'image).
- S'il n'existe pas, le serveur en genere un au premier demarrage, l'enregistre dans ce fichier (droits `0600`) et l'affiche une seule fois dans les logs :

```bash
docker compose logs freebox-dashboard | grep -A1 "Mot de passe du dashboard"

# Pour le relire plus tard
docker compose exec freebox-dashboard cat /app/data/dashboard_password
```

Pour en changer, definissez `DASHBOARD_PASSWORD` puis recreez le conteneur (`docker compose up -d`), ou supprimez `dashboard_password` pour en generer un nouveau au redemarrage.

## Installation alternative (Node.js)

### Option 1 : Lancement direct

```bash
# Cloner le depot
git clone https://github.com/RGFRv2/FreeboxOS-Ultra-Dashboard.git
cd FreeboxOS-Ultra-Dashboard

# Installer les dependances
npm install

# Build du frontend
npm run build

# Lancer le serveur
npm start
```

Le serveur sera accessible sur `http://localhost:3001`. Il ecoute sur toutes les interfaces : ajoutez `HOST=127.0.0.1` dans `.env` pour le limiter a la machine. Le mot de passe genere s'affiche au premier demarrage et reste dans le fichier `dashboard_password` a la racine du projet (voir [Mot de passe du dashboard](#mot-de-passe-du-dashboard)).

### Option 2 : PM2 (Production)

PM2 permet de garder l'application en ligne 24/7 avec redemarrage automatique.

```bash
# Installer PM2
npm install -g pm2

# Build et lancer
npm run build
pm2 start npm --name "freebox-dashboard" -- start

# Demarrage automatique au boot
pm2 startup
pm2 save
```

## Developpement

### Mode Developpement

```bash
npm install
npm run dev
```

- Frontend : http://localhost:5173 (hot-reload)
- Backend API : http://localhost:3001

### Build Production

```bash
npm run build
```

## Tests

```bash
npm test
```

Le lanceur integre de Node (`node --import tsx --test`) execute les tests de `server/routes/__tests__`, `server/services/__tests__` et `src/utils/__tests__`.

Sans Node sur la machine, l'etape `builder` du `Dockerfile` contient les sources et les dependances de developpement :

```bash
docker build --target builder -t freebox-dashboard:test .
docker run --rm --network none freebox-dashboard:test npm test
```

La CI lance `npm ci` puis `npm test` (Node 22) et ne construit l'image que si les tests passent.

## Architecture du projet

```
freebox-os-ultra-dashboard/
├── src/                          # Frontend React
│   ├── api/                      # Client API
│   ├── components/
│   │   ├── layout/               # Header, Footer, Sidebar
│   │   ├── modals/               # Modals (WiFi, VPN, VM, etc.)
│   │   ├── ui/                   # Composants reutilisables (Toggle, Card, etc.)
│   │   └── widgets/              # Widgets du dashboard
│   ├── hooks/                    # Hooks React personnalises
│   ├── pages/                    # Pages (Dashboard, TV, Phone, etc.)
│   ├── stores/                   # State management (Zustand)
│   ├── types/                    # Types TypeScript
│   └── utils/                    # Utilitaires (formatters, helpers)
│
├── server/                       # Backend Express
│   ├── middleware/               # Middlewares (error handler, mot de passe du dashboard)
│   ├── routes/                   # Routes API
│   │   ├── auth.ts               # Authentification Freebox
│   │   ├── connection.ts         # Statut connexion
│   │   ├── wifi.ts               # Configuration WiFi
│   │   ├── lan.ts                # Appareils reseau
│   │   ├── downloads.ts          # Gestionnaire telechargements
│   │   ├── fs.ts                 # Systeme de fichiers
│   │   ├── vm.ts                 # Machines virtuelles
│   │   ├── calls.ts              # Journal d'appels
│   │   ├── tv.ts                 # TV et enregistrements
│   │   └── ...
│   ├── services/
│   │   ├── freeboxApi.ts         # Client API Freebox
│   │   ├── freeboxTls.ts         # Verification TLS (CA Freebox)
│   │   ├── modelDetection.ts     # Detection modele Freebox
│   │   ├── outageMonitor.ts      # Releve des coupures (toutes les minutes)
│   │   ├── outageTracker.ts      # Detection des redemarrages et coupures
│   │   ├── pingParser.ts         # Lecture de la sortie de ping
│   │   ├── repeaterTopology.ts   # Rattachement aux repeteurs Wi-Fi
│   │   ├── logoPreferences.ts    # Logos enregistres par le serveur
│   │   ├── dashboardUpdates.ts   # Recherche de nouvelle version
│   │   └── ...
│   ├── routes/__tests__/         # Tests des routes
│   ├── services/__tests__/       # Tests des services
│   └── types/                    # Types backend
│
├── dist/                         # Build frontend (production)
├── Dockerfile                    # Build Docker multi-stage
├── docker-compose.yml            # Configuration Docker Compose
└── package.json
```

## Technologies

| Categorie | Technologies |
|-----------|-------------|
| **Frontend** | React 19, TypeScript 5.8, Vite 6, Recharts, Lucide Icons |
| **State** | Zustand |
| **Backend** | Express 5, Node.js 24 (image Docker), TypeScript |
| **API** | Freebox OS API v14/v15 |
| **Style** | Tailwind CSS |
| **Deploiement** | Docker, PM2 |

## API Freebox

Ce projet utilise l'API officielle Freebox OS. Documentation : [dev.freebox.fr](https://dev.freebox.fr/sdk/os/)

### Endpoints implementes

| Endpoint | Description |
|----------|-------------|
| `/api/dashboard-auth` | Mot de passe du dashboard (statut, connexion, deconnexion) |
| `/api/auth` | Authentification et gestion du token |
| `/api/connection` | Statut de connexion internet, historique des coupures (`/outages`) |
| `/api/system` | Informations systeme, reboot |
| `/api/wifi` | Configuration WiFi (bandes, WPS, etc.) |
| `/api/lan` | Appareils reseau, repeteurs, logos (`/logos`), Wake-on-LAN |
| `/api/speedtest` | Ping, gigue, perte et debit |
| `/api/downloads` | Gestionnaire de telechargements |
| `/api/fs` | Systeme de fichiers |
| `/api/vm` | Machines virtuelles |
| `/api/calls` | Journal d'appels |
| `/api/contacts` | Repertoire telephonique |
| `/api/tv` | Guide TV et enregistrements |
| `/api/parental` | Controle parental |
| `/api/settings` | Parametres systeme |
| `/api/dashboard/version` | Build servi et nouvelle version disponible (image de production) |

## FAQ

<details>
<summary><strong>L'application ne se connecte pas a la Freebox</strong></summary>

1. Verifiez que vous etes sur le meme reseau local que la Freebox
2. Si vous utilisez Docker, assurez-vous que le conteneur peut atteindre `mafreebox.freebox.fr`
3. Verifiez que l'API Freebox est activee (Freebox OS > Parametres > Mode avance > API)
</details>

<details>
<summary><strong>Erreur "Droits insuffisants"</strong></summary>

Certaines fonctionnalites necessitent des permissions supplementaires :
1. Allez dans Freebox OS > Parametres > Gestion des acces > Applications
2. Trouvez "Freebox Dashboard"
3. Activez les permissions necessaires (Modification des reglages, etc.)
</details>

<details>
<summary><strong>Le token a expire apres redemarrage Docker</strong></summary>

Verifiez que le volume Docker est bien configure :
```bash
docker volume ls | grep freebox
```
Le volume `freebox_dashboard_data` doit exister et persister.
</details>

<details>
<summary><strong>L'onglet VMs n'apparait pas</strong></summary>

L'onglet VMs n'est visible que sur les modeles Freebox Ultra et Delta. La Freebox Pop ne supporte pas les machines virtuelles.
</details>

## Contribution

Les contributions sont les bienvenues !

### Guidelines

- Respectez le style de code existant
- Ajoutez des types TypeScript pour tout nouveau code
- Testez vos modifications avant de soumettre
- Documentez les nouvelles fonctionnalites

## Licence

Ce projet est sous licence MIT. Voir le fichier [LICENSE](LICENSE) pour plus de details. Les icones integrees et leurs licences sont listees dans [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

### Design

Le design de ce dashboard a ete realise par **[@powl_d](https://x.com/powl_d)**. Merci pour ce magnifique travail !

### Remerciements

- [Free](https://www.free.fr) pour la Freebox et son API ouverte
- [Freebox SDK](https://dev.freebox.fr) pour la documentation
- La communaute open source pour les excellentes bibliotheques utilisees

---

<div align="center">

**Fait avec amour pour les utilisateurs de Freebox Ultra, Delta & Pop**

</div>
