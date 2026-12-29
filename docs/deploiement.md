# Déploiement de Discutons

Ce document décrit un déploiement **auto-hébergé**. L'application n'est pas prévue pour Vercel serverless : Socket.io exige un processus Node persistant.

## Contraintes du serveur personnalisé

- Le point d'entrée est `server.ts` (`npm run dev` / `npm start`), pas `next start`.
- Next.js et Socket.io partagent le même port HTTP.
- Le proxy inverse (Nginx, Caddy, Traefik) doit :
  - transmettre `Upgrade` et `Connection` pour WebSocket ;
  - laisser passer le chemin `/socket.io/` ;
  - désactiver la mise en cache de `/socket.io/`.
- `output: "standalone"` de Next.js **ne trace pas** `server.ts`. Ne pas l'activer sans embarquer le serveur custom.
- La présence est en mémoire : **une seule instance** Node, sauf ajout de l'adaptateur Redis Socket.io.

Exemple Nginx :

```nginx
location /socket.io/ {
  proxy_pass http://127.0.0.1:3000;
  proxy_http_version 1.1;
  proxy_set_header Upgrade $http_upgrade;
  proxy_set_header Connection "upgrade";
  proxy_set_header Host $host;
}

location / {
  proxy_pass http://127.0.0.1:3000;
  proxy_http_version 1.1;
  proxy_set_header Host $host;
  proxy_set_header X-Forwarded-Proto $scheme;
}
```

## PostgreSQL

1. Créer une base et un utilisateur dédiés.
2. Définir `DATABASE_URL` (`postgresql://USER:PASSWORD@HOST:5432/DB?schema=public`).
3. Appliquer les migrations **avant** de démarrer l'app :

```bash
npx prisma migrate deploy
```

Ne pas utiliser `prisma migrate dev` en production.

## Variables d'environnement

| Variable | Obligatoire | Rôle |
| --- | --- | --- |
| `DATABASE_URL` | oui | Connexion PostgreSQL |
| `AUTH_SECRET` | oui | Chiffrement des JWT Auth.js (`openssl rand -base64 32`) |
| `AUTH_URL` | oui | URL publique (`https://chat.example.com`) |
| `NEXT_PUBLIC_APP_URL` | oui | Origine Socket.io / CORS |
| `NODE_ENV` | oui en prod | `production` |
| `PORT` | non | Défaut `3000` |
| `UPLOADTHING_TOKEN` | non | Upload d'images. Sans jeton, la fonction est inactive |
| `NEXT_PUBLIC_VAPID_PUBLIC_KEY` | non | Clé publique Web Push |
| `VAPID_PRIVATE_KEY` | non | Clé privée Web Push |
| `VAPID_SUBJECT` | non | `mailto:` ou URL de contact VAPID |

Ne jamais committer `.env`. Un modèle est fourni dans `.env.example`.

## Auth.js

- `AUTH_SECRET` doit être long et unique par environnement.
- En HTTPS, les cookies de session passent en `secure`.
- `AUTH_URL` doit correspondre à l'URL vue par le navigateur.

## UploadThing

1. Créer une application sur [https://uploadthing.com](https://uploadthing.com).
2. Copier le jeton `UPLOADTHING_TOKEN` (format v7).
3. Redémarrer le serveur.

Sans ce jeton, Discutons fonctionne (texte, salons, messages privés) mais l'envoi d'images est désactivé. Aucune valeur factice ne doit être inventée.

## Web Push (VAPID)

Générer une paire réelle :

```bash
npm run vapid:generate
# équivalent : npx web-push generate-vapid-keys
```

Renseigner les trois variables VAPID puis redémarrer. Les notifications exigent HTTPS (sauf `localhost`). Sans clés, le bouton Notifications informe que la fonction n'est pas configurée.

## Build et démarrage

```bash
npm ci
npx prisma migrate deploy
npm run build
NODE_ENV=production npm start
```

`npm run build` exécute `prisma generate` puis `next build`. Le runtime de production reste `tsx server.ts` afin de charger le serveur Socket.io.

## Santé

- `GET /` : page d'accueil
- `GET /api/auth/session` : session Auth.js
- WebSocket : `GET /socket.io/?EIO=4&transport=polling` (handshake Engine.io)

## Sauvegardes

Sauvegarder PostgreSQL (`pg_dump`). Les fichiers image vivent chez UploadThing, pas sur le disque de l'application.
