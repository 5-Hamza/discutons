# Discutons

Application de chat en temps réel : salons publics et privés, messages privés, présence, indicateur de frappe, historique paginé, images et notifications navigateur.

## Prérequis

- Node.js 20.9 ou plus
- PostgreSQL 16 (ou compatible)
- npm

## Installation locale

```bash
git clone <url-du-depot>
cd discutons
cp .env.example .env
```

Renseigner au minimum dans `.env` :

- `DATABASE_URL`
- `AUTH_SECRET` (`openssl rand -base64 32`)
- `AUTH_URL` et `NEXT_PUBLIC_APP_URL` (ex. `http://localhost:3000`)

Créer la base puis appliquer les migrations :

```bash
npm install
npx prisma migrate deploy
npm run dev
```

L'application écoute sur [http://localhost:3000](http://localhost:3000). Le serveur de développement est un serveur Node personnalisé (`server.ts`) qui héberge Next.js **et** Socket.io.

## Comptes de test

Créer deux comptes via `/register`, puis ouvrir deux navigateurs (ou une fenêtre privée) pour vérifier la présence, la frappe et les messages privés.

## Fonctionnalités optionnelles

| Fonction | Variables | Si absentes |
| --- | --- | --- |
| Images | `UPLOADTHING_TOKEN` | Le bouton d'envoi d'image est désactivé |
| Notifications Web Push | `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | Le bouton Notifications indique que les clés manquent |

Générer les clés VAPID :

```bash
npm run vapid:generate
```

## Documentation

- [Architecture temps réel](docs/architecture.md)
- [Schéma de base de données](docs/schema.md)
- [Déploiement](docs/deploiement.md)

## Scripts

| Commande | Rôle |
| --- | --- |
| `npm run dev` | Serveur custom (Next + Socket.io) en développement |
| `npm run build` | Génère Prisma Client puis compile Next.js |
| `npm start` | Lance le serveur custom en production |
| `npm run db:migrate` | Crée / applique une migration en développement |
| `npm run db:deploy` | Applique les migrations en production |
| `npm run vapid:generate` | Affiche une paire de clés VAPID |
