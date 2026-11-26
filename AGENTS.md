# AGENTS.md — Guide pour agent IA travaillant sur ExtensionSync

Ce fichier donne le contexte complet pour continuer le développement sans redécouvrir le projet.
Propriétaire : DevopsAbdel — dépôt `https://github.com/DevopsAbdel/ExtensionSync.git`.
État courant : `main` synchronisé avec `origin/main` au commit `c0818bb`.

---

## 1. But du projet

ExtensionSync est une extension Chromium **Manifest V3** (Chrome / Brave / Edge) qui permet de :

1. **Exporter** la liste des extensions installées dans un fichier JSON lisible.
2. **Importer** ce fichier sur un autre profil/PC et ouvrir les pages Web Store correspondantes.
3. **Synchroniser** un payload compact via `chrome.storage.sync` (cross-comptes) et/ou un endpoint REST.
4. **Rechercher** des extensions directement dans le Chrome Web Store depuis le popup.
5. **Installer en masse** les extensions sélectionnées via un agent local Node (`/install`) qui remplace les fichiers de préférences du navigateur.

Pas de build system, pas de dépendances npm, pas de framework : du JS natif + HTML + CSS.

---

## 2. Contraintes MV3 importantes

- `background.js` est un **service worker éphémère** : il peut être tué après ~30 s d'inactivité.
  - Aucun état global persistant. Tout est dans `chrome.storage`.
  - Tous les listeners `chrome.*` doivent être enregistrés **au niveau global, de façon synchrone**.
  - Les handlers `onMessage` qui répondent de façon asynchrone **doivent `return true`**.
- Le popup est recréé à chaque ouverture : `popup.js` réhydrate son état depuis le storage dans `DOMContentLoaded`.
- Aucun script inline (CSP `script-src 'self'`).
- **Installation silencieuse d'une extension par une autre est impossible en MV3.** L'agent local contourne ça en écrivant les `Preferences` du profil avec `location: 4` (unpacked / developer mode), navigateur fermé.
- Le Chrome Web Store envoie `Cross-Origin-Resource-Policy: same-site` : le worker ne peut pas lire les pages directement, même avec host permissions. Il faut un **proxy CORS**.
- `chrome.storage.sync` : max ~8 Ko par clé, ~100 Ko au total → payload découpé en chunks (`es_chunk_N` + `extensionsync_manifest`).
- `chrome.storage.local` **n'est pas synchronisé** entre machines. C'est la raison d'être du proxy public intégré.

---

## 3. Structure des fichiers

| Fichier | Rôle |
|---|---|
| `manifest.json` | MV3, permissions `management`, `downloads`, `storage`, `identity`, `contextMenus`, `commands` (Alt+Shift+E), `host_permissions` (`localhost`, `127.0.0.1`, `https://r.jina.ai/*`). |
| `background.js` | Source de vérité du payload, parsing Web Store, messages popup ⇄ worker, sync endpoint, résolution du proxy, ouverture de la vue persistante. |
| `popup.html` | UI 5 onglets : Search / Export / Import / Sync / Config. |
| `popup.css` | Thème neon cyber-dark (variables `--cyan`, `--violet`, fond `#0A0A0C`). |
| `popup.js` | Toute la logique UI : rendu, filtres, export, import, recherche store, installation. |
| `icons/` | icon16 / 48 / 128. |
| `tools/cors-proxy-node.js` | Serveur Node sans dépendance : `/cors?url=<CWS>` + `/install` (agent d'installation). Port par défaut 8123. |
| `tools/cors-proxy-worker.js` | Variante Cloudflare Worker du même contrat (`/cors?url=`, ACAO `*`). |
| `tools/start-cors-proxy.ps1` | Lance le proxy local en arrière-plan si le port 8123 est libre. |
| `tools/install-crx.js` | Parse CRX2/CRX3, dérive l'ID depuis la clé publique (SHA-256 → alphabet `a-p`), enregistre l'extension dans `Preferences` / `Secure Preferences`. |
| `tools/install-extensions.cmd` | Wrapper Windows : tue le navigateur, appelle `install-crx.js`, relance. |
| `tools/install-config.json` | `{ browser, crxDir, profile }` lu par l'agent local. Valeurs actuelles : brave, `C:\crx`, `Default`. |
| `README.md` | Doc utilisateur. |
| `AGENTS.md` | Ce fichier. |

---

## 4. Contrat de stockage (à garder synchrone entre popup.js et background.js)

Clés définies dans `STORAGE_KEYS` (`background.js`) :

| Clé | Storage | Contenu |
|---|---|---|
| `es_chunk_0..N` | sync | Fragments du payload (`~7000` octets max chacun). |
| `extensionsync_manifest` | sync | `{ chunkCount, extensionCount, sizeBytes }`. |
| `extensionsync_endpoint` | local | URL HTTPS du webhook custom (payload POSTé à chaque refresh). |
| `extensionsync_store_proxy` | local | URL du proxy custom. **Vide/absent = relay public automatique.** |
| `extensionsync_last_sync_at` | local | Timestamp du dernier refresh réussi. |
| `extensionsync_version` | local | Version du schéma (1). |
| `extensionsync_search_history` | local | `{ version: 1, entries: [{ query, ts }] }`, 50 max, dédupliqué, trié par dernière utilisation. |
| `extensionsync_search_context` | local | `{ version: 1, query, filters: { sort, verified, users, category, rating }, selection: [ids], previewId, savedAt }`. |

Autres clés internes :
- `es_meta_<extensionId>` (local) : cache `{ metaVersion: 2, author, rating, numRatings, users, updatedMs, category, categorySlug, verified, screenshots, permissions, optionalPermissions, hostPermissions, developerName, companyName, publisherType, country, website, contactEmail, supportEmail, supportWebsite, supportUrl, privacyUrl, businessModel, version, sizeLabel, languagesCount, ts }`, TTL 24 h (`META_TTL_MS`). Un cache sans `metaVersion: 2` est ignoré et refetché une fois (invalidation schema). Les champs `screenshots`/`permissions` sont aussi disponibles directement dans les résultats de recherche (`node[5]`/`node[16]` et `node[18]` du payload `ds:1`) : le popup ne charge la page détail que pour la date de mise à jour et les médias manquants.

**Règle d'or :** ne jamais lire ces clés en dur dans un seul fichier. `popup.js` et `background.js` doivent rester alignés.

---

## 5. Contrat de messages (popup → background)

Tous passent par `chrome.runtime.sendMessage` et reçoivent `{ ok, ... }`.

| `type` | Payload entrant | Réponse | Notes |
|---|---|---|---|
| `GET_PAYLOAD` | — | `{ ok, payload, lastSyncAt }` | Recalcule le payload si vide. Utilisé par l'import pour détecter les extensions déjà installées. |
| `REFRESH_PAYLOAD` | — | `{ ok, payload }` | Re-scan `management.getAll()`, réécrit chunks, POST endpoint, met à jour `last_sync_at`. |
| `PUSH_TO_CUSTOM_ENDPOINT` | — | `{ ok, pushed }` | Push sans re-scan. |
| `SET_CUSTOM_ENDPOINT` | `url` | `{ ok }` | HTTPS uniquement (validé côté popup). |
| `GET_CUSTOM_ENDPOINT` | — | `{ ok, endpoint }` | |
| `GET_STORE_META` | `ids: string[]` | `{ ok, metas: { [id]: meta } }` | Concurrence bornée à 3, cache 24 h. |
| `GET_STORE_SEARCH` | `query` | `{ ok, configured, results, error }` | `error` non-null = échec du relay (≠ zéro résultat). |
| `SET_STORE_PROXY` | `url` | `{ ok }` | Vide ou URL du relay intégré → supprime l'override. Invalide le cache meta. |
| `GET_STORE_PROXY` | — | `{ ok, proxy, activeProxy, isDefault }` | `proxy` reste `''` quand c'est l'auto (compatibilité with `localAgentUrl()`). |
| `OPEN_IN_TAB` | — | `{ ok }` | Ouvre `popup.html?tab=1`. |

Événements sans message :
- `management.onInstalled / onUninstalled / onEnabled / onDisabled` → `schedulePayloadRefresh()` (debounce 800 ms).
- `contextMenus.onClicked` et `runtime.onCommand` (`open-extension-sync`) → `openExtensionSync()`.
- `runtime.onInstalled` (reason `install`) → seed defaults + refresh initial.

---

## 6. Flux principaux

### 6.1 Initialisation du popup
`DOMContentLoaded` → `activateTab('search')` → masque le bouton « Open in tab » si `?tab=1` → wire les events → `loadExtensions()`.

`loadExtensions()` :
1. `chrome.management.getAll()`, exclut `chrome.runtime.id` et `ext.type !== 'extension'`.
2. Construit des records `{ name, id, version, enabled, mayDisable, installType, webStoreUrl, author/rating/users = null }`.
3. `enrichWithStoreMeta()` via `GET_STORE_META`.
4. `renderExportGrid()`, puis `REFRESH_PAYLOAD` best-effort.
5. En cas d'erreur `management`, fallback sur `GET_PAYLOAD`.

### 6.2 Export
`exportAll(appliedIds?)` → re-enumère **tout** via `management.getAll()` (source de vérité), filtre sur la sélection si fournie, `toBackupRecord()` (permissions triées, plus grosse icône), document `{ schema, metadata, extensions }`, fichier `yyyy-MM-dd_Extensions_{browser}_{profile}.json`.

⚠️ Le téléchargement passe par une ancre `<a download>` + blob URL cliquée dans le geste utilisateur. **Ne pas revenir à `chrome.downloads.download`** : Chromium ignore `filename` pour les data:/blob: (bug historique).

`detectBrowser()` check `navigator.brave.isBrave()` avant le UA (Brave retire « Brave » de son UA). `detectProfileLabel()` utilise `chrome.identity.getProfileUserInfo()` (email → partie locale) sinon `No_Profil`.

### 6.3 Import / Initialize Sync Launch
`handleImportFile()` valide le JSON, garde les records avec un `id` string → `renderImportDashboard()` :
- compare avec `GET_PAYLOAD` pour marquer « Installed » (case désactivée).
- `initializeSyncLaunch()` ouvre chaque URL (`webStoreUrl` ou `https://chromewebstore.google.com/detail/-/<id>`) avec `chrome.tabs.create` séquentiel + 350 ms entre chaque.

### 6.4 Recherche Web Store (proxy automatique)
**Comportement voulu : aucun réglage sur un nouveau PC.**

- `DEFAULT_STORE_PROXY = 'https://r.jina.ai'` dans `background.js` (et `DEFAULT_STORE_PROXY` miroir dans `popup.js`).
- `resolveStoreProxy()` : override local valide → sinon relay intégré.
- `buildProxyFetchUrl()` :
  - relay intégré → `https://r.jina.ai/<encodeURIComponent(targetCWS)>`
  - proxy custom → `<base>?url=<encodeURIComponent(targetCWS)>`, avec normalisation d'un `?url=` traînant.
- `proxyFetchHeaders()` ajoute `X-Return-Format: html` pour le relay (sinon Jina renvoie du Markdown et le parser ne trouve rien).
- `host_permissions` inclut `https://r.jina.ai/*` (nécessaire pour le fetch cross-origin du service worker).
- `parseStoreSearch()` cherche `AF_initDataCallback({key: 'ds:1'`, extrait le JSON, scanne récursivement les tableaux de 20 champs `[id, icon, name, rating, numRatings, ..., users, ..., category, ...]`. `parseVerifiedIds()` décode les tokens base64 des cartes.
- `searchWebStore()` renvoie `{ results, error }`. Si `error`, le popup affiche « Store search is temporarily unavailable (…) » ; le message « No extensions found on the Chrome Web Store. » est réservé à une recherche réellement sans résultat.

⚠️ Relay gratuit Jina : ~20 requêtes/min/IP. Les métadonnées sont cachées 24 h. Si tu ajoutes un autre relay, garde le contrat `error` distinct et mets à jour `manifest.json`.

### 6.4bis Search premium (badges, galerie, comparaison, stats)
- Les résultats `ds:1` contiennent déjà `screenshots` (`node[5]`, `node[16]`) et `permissions` (`node[18]`) : le popup les utilise directement, **sans fetch supplémentaire**. `ensureStoreDetail(id)` ne charge la page détail (via `GET_STORE_META`, cache 24 h) que pour la date de mise à jour et les médias manquants.
- Badges : `Verified` vient du store ; `Popular` (≥1M users), `Recent` (≤90 jours) et `Top rated` (≥4,5★, ≥1000 notes, vérifié) sont des heuristiques documentées dans les `title`.
- `renderOverviewCharts()` affiche distribution des notes, verified/non-verified et top catégories ; `insight-users` cumule les utilisateurs.
- `openCompareModal()` / `renderCompareTable()` construisent le tableau à partir de `state.storeSelection` (≥2). `exportSelectedStoreResults()` télécharge un JSON via ancre + blob URL.
- Galerie : vignettes `=s275-w275-h175`, clic → lightbox avec l’URL CDN brute (pleine taille). Toujours garder `error` distinct de « zéro résultat ».

### 6.4quater Workspace responsive (résultats prioritaires)
- Rails étroits : filtres **216–232 px**, Preview/Statistics **260–280 px** ; le reste va à la grille de cartes. `updateViewportLayout()` aligne `--store-cols` sur ces largeurs (drawers = 0 px réservé).
- >1600 px : `Filters | Results | Preview/Statistics` en 3 colonnes. 1200–1600 px : mêmes 3 colonnes, rails réduits (216/260).
- 900–1199 px : filtres inline, Preview/Statistics en drawer coulissant (bouton `toggle-insights-btn`, classe `body.insights-drawer-open`). <900 px **et popup 400 px** : les deux rails deviennent des drawers (`toggle-filters-btn`, `toggle-insights-btn`, `drawer-backdrop`, classes `body.filters-drawer-open` / `body.insights-drawer-open`) ; grille en 1 colonne.
- Preview reste l’onglet par défaut à la sélection ; placeholder « Select an extension to preview » si aucune extension choisie. Les filtres sont regroupés (`Sort & quality`, `Audience`) avec espacement réduit.
- Ne pas réintroduire de grands rails (320/340 px) ni de padding généreux dans `#store-results` : c'est la cause du gaspillage horizontal.
- ⚠️ Clic sur une carte = **sélection + preview + chargement du détail** (`setStoreSelected`), jamais navigation. Le Web Store ne s'ouvre que via le bouton `↗ Open Store` d'une carte (`data-action="open-store"`) ou `preview-open-store-btn` → `openStorePage()`. Garder `active: true` pour ces actions explicites.
- Preview actions : `preview-open-store-btn`, `preview-select-btn` (Select/Deselect), `preview-compare-btn` (ajoute l'id courant puis `openCompareModal()`), `preview-copy-btn` (`copyStoreUrl()` avec fallback `execCommand`). Le compare reste secondary : aucun clic sur carte ne doit ouvrir un onglet.
- Cartes de résultats : hauteur fixe **360 px**, `display:flex; flex-direction:column; overflow:hidden`, sections non compressibles et actions ancrées en bas par `margin-top:auto`. Structure : **Header** (icône 64 px centrée + titre 2 lignes max) → **badges** sur une seule ligne (`Verified`, `Recent` uniquement) → **metrics** `⭐ 4.6 (114) • 👥 100K Users` → **description** 2 lignes avec ellipsis → **actions** (`Preview`, `↗ Open Store`). Aucune donnée détaillée sur la carte : développeur, email, site, version, taille, permissions, captures, pays, modèle d'affaires et date de mise à jour vivent exclusivement dans le Preview. `renderCardBadges()` / `renderCardMetrics()` sont les seules sources de ces sections ; `updateCardDetail()` les rafraîchit après le detail fetch. Ne pas réintroduire `store-card-link`, `card-stats` ni métadonnées éparpillées.
- Onglet Statistics : Total Users est le KPI primaire (carte pleine largeur, typographie 32 px), `Selected = 0` passe en `.stat-card.is-muted`. Les barres de notes sont proportionnelles au nombre d'extensions notées et affichent `pct + count` ; les catégories gardent leur nom complet avec `title` (ellipse CSS, jamais `slice()`). Publishers affiche `verified/total verified (pct%)`. Les graphiques sont visibles aussi dans le popup compact (380–500 px) ; les textes secondaires utilisent les tokens AA (`--text-secondary`, `--text-muted`, `--text-faint` relevés).

### 6.4ter Persistance du contexte (popup ⇄ Open in Tab)
- Les deux clés `extensionsync_search_history` / `extensionsync_search_context` sont des objets versionnés (`version: 1`) lus/écrits **directement par `popup.js`** dans `chrome.storage.local` : aucun nouveau message n'a été ajouté au service worker. Leurs noms sont néanmoins répertoriés dans `STORAGE_KEYS` (`background.js`) pour respecter la règle d'or.
- `collectSearchContext()` snapshot la query, les 5 filtres (sort/verified/users/category/rating), la sélection et `previewId`. Sauvegarde **debounced 250 ms** sur chaque changement de filtre/sélection, et **synchrone (`await saveSearchContext()`)** avant `OPEN_IN_TAB` (la popup se ferme dès que l'onglet s'ouvre).
- `restoreSearchContext()` s'exécute au `DOMContentLoaded` : restaure query + filtres + sélection, puis relance la recherche avec `{ keepContext: true, recordHistory: false }`. Le drapeau `keepContext` évite de réinitialiser les filtres/sélection ; `recordHistory: false` évite qu'un simple rechargement remonte l'entrée dans l'historique.
- `normalizeHistory()` / `normalizeContext()` acceptent aussi les anciens formats (tableau brut, objet plat) et réécrivent au format v1 : migration future sans casser les données. Limite 50 entrées, déduplication insensible à la casse, tri par `ts` décroissant.
- UI : `store-history` s'affiche quand le champ est vide **ou** focus ; `mousedown` empêche le `blur` d'avaler le clic ; un clic sur le terme relance la recherche, `✕` supprime l'entrée, « Clear all » vide l'historique.

### 6.5 Métadonnées
`parseStoreMeta()` cherche `ds:0` sur la page détail : `author` (DOM « Developer »/« Offered by », puis `outer[10][7]`, puis manifest `item[18]`), `rating` (`item[3]`), `numRatings` (`item[4]`), `users` (`item[14]`), `updatedMs` (`outer[14][0]` en secondes, fallback texte « Updated »), `screenshots` (`outer[5]`), `permissions` (`JSON.parse(item[18])`), `category` (libellé DOM), `verified` (badge « Created by the owner… »). `getStoreMetas()` sert le cache puis fetch par lots de 3. Échec = champ `null`, jamais fatal.

⚠️ `parseVerifiedIds()` doit découper entre deux tokens `jslog` consécutifs : une fenêtre fixe de 5000 caractères produisait des faux positifs (badge d’une autre carte).

### 6.5bis Developer Insights (carte Preview)
- Ancres réelles (page détail `ds:0`) : `outer[10][7]` = nom développeur affiché, `outer[10][6]` = raison sociale, `outer[10][0]` = email développeur, dernière ligne de `outer[10][1]` = pays, `item[7]` (ou manifest `homepage_url`) = site web, `outer[26]` = site/URL support, `outer[33]` = privacy policy, `outer[13]` = version, `outer[15]` = taille (`65.56MiB`), `outer[16].length` = nombre de langues. `ds:1` fournit seulement `node[7]` (site) et `manifest.version` ; le reste vient de `GET_STORE_META`.
- ⚠️ Le store **n'expose aucun champ business model** (ni `Free`, `Premium`, ni `In-app purchases` structuré) → toujours `businessModel: null` → badge `Unknown`. Ne jamais déduire un modèle depuis la description marketing.
- ⚠️ Le store **n'expose que le libellé négatif** `Non-trader` / « has not identified itself as a trader » → `publisherType: 'non-professional'` ; sinon `null`. Ne jamais en déduire « Professional » (le badge vérifié est un autre signal).
- `supportEmail` n'existe pas dans le HTML : seul l'email développeur (`outer[10][0]`) est affiché, étiqueté « Contact email » ; « Support email » reste « Not provided by developer ».
- `computeTrust()` : poids fixes Vérifié 25 / Professional 20 / Website 20 / Contact email 20 / Privacy 15 = 100, signals absents = 0 et comptés comme inconnus. Score `—` si aucun signal connu. Ce n'est **pas** un score officiel Google ; le tooltip et la note le précisent.
- UI : la colonne droite est un onglet **Preview** (défaut, contient icône, captures, note, users, développeur, email, site, pays, modèle, dernière maj, bouton Store) et **Statistics** (KPI + 3 distributions). `<details id="dev-insights">` reste ouvert dans Preview ; les stats ne poussent plus la preview sous la ligne de flottaison. Champs absents → « Not provided by developer » ; groupes entièrement absents → masqués. Icônes texte (✉ 🌐 📍 🛡), badges Free/Freemium/Premium/Paid subscription/Unknown.

### 6.6 Install Selected (agent local)
`popup.js::installSelectedStoreResults()` :
1. `localAgentUrl()` : prend le proxy configuré s'il est localhost, sinon sonde `http://localhost:8123/cors?` (400 attendu = agent vivant).
2. `POST { ids }` à `/install` :
   - `202` → `{ present, missing }`, toast.
   - `409` → installation déjà en cours.
   - sinon erreur + log `tools/install.log`.
3. Si agent injoignable → `exportInstallIds()` télécharge `extensionsync-install.json` dans `Downloads` et l'utilisateur lance `tools/install-extensions.cmd`.

Côté agent (`cors-proxy-node.js`) :
- Refuse toute requête `/install` dont l'`Origin` ne commence pas par `chrome-extension://`.
- Valide les IDs `/^[a-p]{32}$/`.
- `readInstallConfig()` lit `install-config.json` (tolère un BOM).
- `runInstall()` : pour chaque ID, cherche `<id>.crx` dans `crxDir` **ou** une copie installée dans les profils Brave/Chrome/Edge → copie dans `<User Data>/ExtensionSync/<id>` → appelle `install-crx.js` (CRX ou `--register-id/--register-path`) → ferme et relance le navigateur si `relaunch !== false`.
- `install-crx.js` : lit/écrit `Preferences` + `Secure Preferences` du profil, `extensions.settings.<id>.location = 4`, décompresse le ZIP du CRX, dérive l'ID du SHA-256 de la clé publique.

---

## 7. Pièges déjà rencontrés (ne pas réintroduire)

1. **`?url=` dupliqué** : un proxy saisi avec `?url=` produisait `?url=&url=...` → 400 → « no extensions found ». `buildProxyFetchUrl()` normalise ça.
2. **Proxy dans `storage.local`** : perdu sur chaque nouveau PC. D'où le relay intégré.
3. **Brave UA** : `navigator.brave.isBrave()` avant le regex UA.
4. **`chrome.downloads.download` ignore `filename`** pour blob/data → utiliser l'ancre.
5. **`Buffer` n'existe pas dans un service worker MV3** → `atob` + `TextDecoder` (`base64DecodeToUtf8`).
6. **`contextMenus` / `onCommand` absents** peuvent faire échouer l'enregistrement du SW → garder les gardes `if (chrome.contextMenus)` / `if (chrome.runtime?.onCommand)`.
7. **État du popup vs worker** : le popup étant éphémère, ne jamais stocker de résultats de recherche dans le worker ; ils vivent dans `state` du popup.
8. **Cache meta lié au proxy** : `SET_STORE_PROXY` doit purger les clés `es_meta_*`.
9. **IDs d'extension = 32 caractères `[a-p]`** ; le parser search l'exige (`node.length === 20` + regex).

---

## 8. Commandes utiles

```powershell
# Depuis la racine du dépôt
node --check background.js
node --check popup.js
node -e "JSON.parse(require('fs').readFileSync('manifest.json','utf8'))"

# Proxy local (optionnel, override manuel)
node tools/cors-proxy-node.js 8123
powershell -File tools\start-cors-proxy.ps1

# Installer manuellement des CRX
node tools\install-crx.js --file "%USERPROFILE%\Downloads\extensionsync-install.json" --crx-dir C:\crx --browser brave --profile Default
node tools\install-crx.js --dry-run C:\crx\xxx.crx

# Git
git status -sb
git fetch origin --prune
```

Pour tester le relay intégré sans navigateur :

```powershell
$q = [uri]::EscapeDataString('https://chromewebstore.google.com/search/uBlock')
curl.exe -s -H "X-Return-Format: html" "https://r.jina.ai/$q"
```

La réponse doit contenir `AF_initDataCallback({key: 'ds:1'` et donner ~10 résultats pour `uBlock`.

---

## 9. Règles pour l'agent

- Écrire en français dans les réponses à l'utilisateur ; le code et les commentaires existants sont en anglais → rester cohérent.
- Ne pas ajouter de dépendance npm : le projet est volontairement sans build ni node_modules.
- Toujours committer et pousser sur `main` après chaque modification, sans attendre une validation supplémentaire (sauf demande explicite contraire de l'utilisateur).
- Avant de modifier une clé de storage ou un `type` de message, mettre à jour **les deux** fichiers (`popup.js`, `background.js`) et ce document.
- Après modification du manifest ou du service worker, rappeler à l'utilisateur de recharger l'extension dans `chrome://extensions`.
- Préférer `edit` pour les changements ciblés, `write` pour les nouveaux fichiers.
- Ne pas supprimer les fichiers `tools/` : ils sont le seul mécanisme d'installation automatique.
