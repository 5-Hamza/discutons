# Schéma de base de données

Moteur : **PostgreSQL**. ORM : **Prisma 7** (`prisma/schema.prisma`).

Le fichier source de vérité est [`prisma/schema.prisma`](../prisma/schema.prisma). Les migrations SQL sont dans `prisma/migrations/`.

## Diagramme relationnel

```
User 1---* RoomMember *---1 Room
User 1---* Message
User 1---* Conversation (userA / userB)
Conversation 1---* Message
Conversation 1---* ConversationRead *---1 User
Room 1---* Message
User 1---* PushSubscription
User 1---* Room (createdBy)
```

## Tables

### User

Compte local (pas d'OAuth). `passwordHash` n'est jamais renvoyé au client.

| Colonne | Type | Notes |
| --- | --- | --- |
| id | String (cuid) | PK |
| email | String | unique, normalisé en minuscules |
| passwordHash | String | bcrypt |
| name | String | nom affiché |
| image | String? | URL d'avatar |
| lastSeenAt | DateTime | dernière déconnexion socket |
| createdAt / updatedAt | DateTime | |

### Room

| Colonne | Type | Notes |
| --- | --- | --- |
| slug | String | unique, utilisé dans l'URL |
| isPrivate | Boolean | `true` = invitation obligatoire |
| createdById | String | FK User |

### RoomMember

Appartenance + curseur de lecture.

| Colonne | Type | Notes |
| --- | --- | --- |
| roomId + userId | | unique |
| role | OWNER \| MEMBER | le propriétaire invite |
| lastReadAt | DateTime | « marquer comme lu » |

### Conversation

Message privé 1-à-1. Contrainte unique `(userAId, userBId)` avec `userAId < userBId`.

### ConversationRead

Curseur de lecture par participant (`conversationId + userId` unique).

### Message

Un message appartient **soit** à un salon (`roomId`), **soit** à une conversation (`conversationId`). Le serveur n'écrit jamais les deux à la fois.

| Colonne | Type | Notes |
| --- | --- | --- |
| content | String | texte sanitizé |
| imageUrl | String? | URL UploadThing validée |
| senderId | String | FK User |

Index : `(roomId, createdAt)`, `(conversationId, createdAt)`.

### PushSubscription

Un navigateur = un `endpoint` unique. `p256dh` et `auth` sont les clés du Push API.

## Règles d'intégrité applicatives

- Inscription : e-mail unique, mot de passe ≥ 8 caractères.
- Lecture d'un salon privé : membre obligatoire.
- Lecture d'une conversation : participant obligatoire.
- Suppression d'un utilisateur : cascade sur memberships, messages, abonnements.

## Prisma schema

```prisma
generator client {
  provider = "prisma-client"
  output   = "../src/generated/prisma"
}

datasource db {
  provider = "postgresql"
}

model User {
  id           String    @id @default(cuid())
  email        String    @unique
  passwordHash String
  name         String
  image        String?
  lastSeenAt   DateTime  @default(now())
  createdAt    DateTime  @default(now())
  updatedAt    DateTime  @updatedAt

  ownedRooms         Room[]              @relation("RoomOwner")
  memberships        RoomMember[]
  sentMessages       Message[]           @relation("MessageSender")
  conversationsA     Conversation[]      @relation("ConversationUserA")
  conversationsB     Conversation[]      @relation("ConversationUserB")
  conversationReads  ConversationRead[]
  pushSubscriptions  PushSubscription[]
}

enum RoomRole {
  OWNER
  MEMBER
}

model Room {
  id          String   @id @default(cuid())
  name        String
  slug        String   @unique
  description String?
  isPrivate   Boolean  @default(false)
  createdById String
  createdAt   DateTime @default(now())
  updatedAt   DateTime @updatedAt

  createdBy User         @relation("RoomOwner", fields: [createdById], references: [id], onDelete: Cascade)
  members   RoomMember[]
  messages  Message[]

  @@index([isPrivate])
}

model RoomMember {
  id         String   @id @default(cuid())
  roomId     String
  userId     String
  role       RoomRole @default(MEMBER)
  lastReadAt DateTime @default(now())
  joinedAt   DateTime @default(now())

  room Room @relation(fields: [roomId], references: [id], onDelete: Cascade)
  user User @relation(fields: [userId], references: [id], onDelete: Cascade)

  @@unique([roomId, userId])
  @@index([userId])
}

model Conversation {
  id        String   @id @default(cuid())
  userAId   String
  userBId   String
  createdAt DateTime @default(now())
  updatedAt DateTime @updatedAt

  userA    User               @relation("ConversationUserA", fields: [userAId], references: [id], onDelete: Cascade)
  userB    User               @relation("ConversationUserB", fields: [userBId], references: [id], onDelete: Cascade)
  messages Message[]
  reads    ConversationRead[]

  @@unique([userAId, userBId])
  @@index([userAId])
  @@index([userBId])
}

model ConversationRead {
  id             String   @id @default(cuid())
  conversationId String
  userId         String
  lastReadAt     DateTime @default(now())

  conversation Conversation @relation(fields: [conversationId], references: [id], onDelete: Cascade)
  user         User         @relation(fields: [userId], references: [id], onDelete: Cascade)

  @@unique([conversationId, userId])
}

model Message {
  id             String   @id @default(cuid())
  content        String
  imageUrl       String?
  senderId       String
  roomId         String?
  conversationId String?
  createdAt      DateTime @default(now())

  sender       User          @relation("MessageSender", fields: [senderId], references: [id], onDelete: Cascade)
  room         Room?         @relation(fields: [roomId], references: [id], onDelete: Cascade)
  conversation Conversation? @relation(fields: [conversationId], references: [id], onDelete: Cascade)

  @@index([roomId, createdAt])
  @@index([conversationId, createdAt])
  @@index([senderId])
}

model PushSubscription {
  id        String   @id @default(cuid())
  userId    String
  endpoint  String   @unique
  p256dh    String
  auth      String
  createdAt DateTime @default(now())

  user User @relation(fields: [userId], references: [id], onDelete: Cascade)

  @@index([userId])
}
```

## Commandes

```bash
npx prisma migrate dev --name init   # développement
npx prisma migrate deploy            # production
npx prisma generate                  # client TypeScript
```
