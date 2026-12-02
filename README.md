# OPBN - OP: Bataille Navale Server

Serveur privé pour le jeu mobile OP: Bataille Navale (aussi connu sous les noms Bounty Pirates, Duel Pirates, Voyage Chronicles, Héros de Grand Line, Pirate Reborn).

## Status

🔧 En cours de développement - Analyse de l'APK et reverse engineering du protocole réseau.

## Architecture prévue

- **API Server** : Backend HTTP/WebSocket compatible avec le client mobile
- **Base de données** : PostgreSQL pour les données joueurs/personnages
- **Cache** : Redis pour les sessions et données temps réel
- **Game Logic** : Logique de jeu (gacha, combat, progression)

## Structure des serveurs

Le jeu original avait plusieurs types de serveurs :
- Serveurs **N** (numérotés) : Serveurs d'origine pour les anciens joueurs
- Serveurs **A/NA/W** : Serveurs plus récents pour les nouveaux joueurs
- Pas d'inter-serveurs entre les groupes
- Heures de reset quotidien différentes selon le type de serveur
