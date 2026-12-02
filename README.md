# OPBN - OP: Bataille Navale Private Server

Serveur prive pour le jeu mobile OP: Bataille Navale (aussi connu sous les noms Bounty Pirates, Duel Pirates, Voyage Chronicles, Heros de Grand Line, Pirate Reborn, OPYonko Combat).

## Fonctionnalites

- Serveur HTTP (Express.js) pour la config, le login, la liste de serveurs et les notices
- Serveur TCP pour le gameplay en temps reel (combat, chat, guildes, etc.)
- Base de donnees SQLite pour les comptes, personnages, pets, guildes, mails
- Systeme de login avec creation automatique de compte
- Liste de serveurs configurable (N1, N2, A1...)
- Systeme de gacha basique
- Chat en temps reel
- Mail de bienvenue avec ressources de depart
- Outil de patch de l'APK pour rediriger vers le serveur prive

## Installation

```bash
cd server
npm install
```

## Lancement

```bash
# Demarrer le serveur (HTTP port 8080, TCP port 9100)
cd server
npm start

# Avec ports personnalises
HTTP_PORT=8080 TCP_PORT=9100 PUBLIC_HOST=VOTRE_IP npm start
```

## Patcher l'APK

Le jeu se connecte par defaut aux serveurs Morlia. Pour le rediriger vers votre serveur :

```bash
python3 tools/patch-apk.py chemin/vers/OPYonkoCombat.apk VOTRE_IP:8080
```

Cela genere un `patched_OPYonkoCombat.apk` que vous installez sur votre appareil Android.

## Architecture

```
server/
  src/
    index.js              # Point d'entree, serveurs HTTP + TCP
    routes/
      config.js           # /version_config.json, /LocalConfig.json
      login.js            # POST /login, /login/guest, /login/query_state
      server-list.js      # /server/server_list.json
      notice.js           # /notice/notice.json
      sdk.js              # /sdk/init
    protocol/
      tcp-server.js       # Serveur TCP pour le gameplay
      byte-buffer.js      # Serialisation binaire (ByteBuffer)
      message-handler.js  # Gestionnaire des messages Req/Res
    services/
      database.js         # SQLite (comptes, roles, pets, guildes, mails, chat)

tools/
  patch-apk.py            # Patcher l'APK pour rediriger vers le serveur prive
```

## Protocole

Le jeu utilise :
- **HTTP** pour : version_config, liste de serveurs, login SDK, notices, resources
- **TCP** (port 9100) pour : gameplay (combat, chat, guildes, boutique, gacha...)
- **JSON** pour la serialisation des donnees HTTP
- **ByteBuffer** (binaire Big-Endian) pour le protocole TCP
- Format TCP : `[4 bytes taille][4 bytes MsgId][payload]`

## Configuration des serveurs

Vous pouvez ajouter/modifier les serveurs dans `server/src/routes/server-list.js` :
- Serveurs **N** (groupId: 1) : reset quotidien a 5h UTC
- Serveurs **A** (groupId: 2) : reset quotidien a 0h UTC
