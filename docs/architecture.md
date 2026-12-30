# Architecture temps réel de Discutons

## Vue d'ensemble

Discutons est une application Next.js 16 (App Router) servie par un **serveur Node personnalisé**. Ce processus unique :

1. délègue les pages et les Route Handlers à Next.js ;
2. attache **Socket.io** sur le même serveur HTTP (`/socket.io`).

Les messages, la frappe, la présence et les accusés de lecture transitent par Socket.io. L'historique, l'authentification, les salons et les conversations sont exposés en HTTP (Route Handlers) et persistés dans PostgreSQL via Prisma.

```
Navigateur  --HTTPS/WSS-->  server.ts (Node)
                              |-- Next.js (pages, API, Auth.js)
                              |-- Socket.io (événements temps réel)
                              +-- Prisma --> PostgreSQL
```

Un hébergement serverless (fonctions isolées, `next start` seul) **ne peut pas** maintenir les connexions WebSocket. Voir [deploiement.md](./deploiement.md).

## Authentification

- Auth.js (NextAuth v5) avec le fournisseur **Credentials** (e-mail + mot de passe).
- Mots de passe hachés avec bcrypt (coût 12).
- Sessions **JWT** chiffrées (`AUTH_SECRET`), cookie `httpOnly`, `sameSite=lax`, `secure` en production.
- Le proxy Next.js 16 redirige les visiteurs non connectés hors de `/chat` (contrôle optimiste).
- Chaque Route Handler et le handshake Socket.io **revérifient** la session. Le proxy n'est pas une frontière d'autorisation.

Le socket lit le cookie de session, décode le JWT (`getToken`) et charge l'utilisateur en base. Une connexion sans session valide est refusée.

## Salons et autorisation

| Type | Visibilité | Entrée |
| --- | --- | --- |
| Public | Listé pour tout utilisateur connecté | `POST /api/rooms/:id/join` |
| Privé | Visible uniquement des membres | Invitation par le propriétaire (`POST /api/rooms/:id/invite`) |

Avant `room:join`, l'envoi d'un message ou la lecture de l'historique, le serveur vérifie `RoomMember`. Un salon privé n'est jamais joignable sans appartenance.

À l'inscription, l'utilisateur est ajouté au salon public **Général**.

## Messages privés

Une `Conversation` relie exactement deux utilisateurs. La paire est normalisée (`userAId < userBId`) pour éviter les doublons. Seuls ces deux comptes peuvent lire l'historique, rejoindre le canal Socket.io `dm:<id>` ou envoyer un message.

## Flux d'un message

1. Le client émet `message:send` (texte et/ou URL d'image) et attend l'accusé `{ ok, message }`.
2. Le serveur (`src/server/messages.ts`) sanitise le texte (DOMPurify, aucune balise conservée) et valide l'URL d'image (hôtes UploadThing uniquement).
3. Prisma enregistre le message.
4. Socket.io diffuse `message:new` au canal du salon ou de la conversation.
5. Pour un message privé, le destinataire reçoit aussi l'événement sur `user:<id>` (barre latérale).
6. Une notification Web Push est tentée si les clés VAPID sont présentes.

Si le canal temps réel n'est pas connecté (ou si l'accusé n'arrive pas), le client envoie le
même message en HTTP : `POST /api/rooms/:id/messages` ou
`POST /api/conversations/:id/messages`. Ces routes passent par la même fonction serveur et
diffusent le message via Socket.io, de sorte qu'un message est toujours enregistré puis affiché.
En cas d'échec, le brouillon est conservé et une erreur est affichée.

Le client affiche le texte comme nœud texte React (pas de `dangerouslySetInnerHTML`).

## Historique paginé

`GET /api/rooms/:id/messages?cursor=` et `GET /api/conversations/:id/messages?cursor=` renvoient 30 messages, du plus ancien au plus récent dans la page. Le curseur est l'identifiant du message le plus ancien déjà chargé. Le client préfixe les pages précédentes et conserve la position de défilement.

## Frappe et présence

- `typing:start` / `typing:stop` sont relayés aux autres membres du canal, après contrôle d'accès. Le client coupe la frappe après 1,2 s d'inactivité.
- La présence est tenue **en mémoire** dans le processus Node (`userId -> sockets`). Le premier socket marque l'utilisateur en ligne ; le dernier `disconnect` le marque hors ligne et met à jour `lastSeenAt`.
- Cette carte mémoire ne se partage pas entre plusieurs instances. Un déploiement multi-nœuds exigerait l'adaptateur Redis de Socket.io.

## Lecture

`read:mark` met à jour `RoomMember.lastReadAt` ou `ConversationRead.lastReadAt`. Les compteurs de non-lus de la barre latérale comparent `createdAt` à ce curseur.

## Auto-scroll

Le fil ne suit le bas que si l'utilisateur s'y trouve déjà (seuil de 80 px). Charger l'historique vers le haut ne force pas le retour en bas.

## Images

UploadThing (`chatImage`, `avatar`) exige une session. Sans `UPLOADTHING_TOKEN`, l'UI désactive l'envoi. Les URL acceptées sont limitées à `utfs.io` et `*.ufs.sh`.

## Notifications Web Push

Le service worker `public/sw.js` affiche les notifications. Le client s'abonne avec la clé publique VAPID. Le serveur envoie via `web-push`. Les abonnements expirés (HTTP 404/410) sont supprimés. Sans clés VAPID, l'API répond que la fonction est désactivée.

## XSS

Toute entrée de message passe par `sanitizeMessageContent` **côté serveur** avant persistance. Le rendu client n'interprète pas le HTML.
