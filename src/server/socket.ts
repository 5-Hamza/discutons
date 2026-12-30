import type { Server as HttpServer } from "node:http";
import { Server } from "socket.io";
import { getToken } from "next-auth/jwt";
import { prisma } from "@/lib/prisma";
import { assertConversationMember, assertRoomMember } from "@/lib/authz";
import type { ClientToServerEvents, PublicUser, ServerToClientEvents } from "@/lib/socket-types";
import { setChatServer, type ChatServer, type SocketData } from "@/server/chat-server";
import { deliverMessage } from "@/server/messages";
import {
  addPresence,
  listOnlineUserIds,
  removePresence,
} from "@/server/presence";

function roomChannel(roomId: string) {
  return `room:${roomId}`;
}

function conversationChannel(conversationId: string) {
  return `dm:${conversationId}`;
}

function userChannel(userId: string) {
  return `user:${userId}`;
}

function toPublicUser(user: { id: string; name: string; image: string | null }): PublicUser {
  return { id: user.id, name: user.name, image: user.image };
}

/**
 * Attache Socket.io au serveur HTTP Next.js.
 * Chaque connexion est authentifiée via le cookie de session Auth.js.
 */
export function attachSocketServer(httpServer: HttpServer) {
  const io: ChatServer = new Server<
    ClientToServerEvents,
    ServerToClientEvents,
    Record<string, never>,
    SocketData
  >(httpServer, {
    path: "/socket.io",
    cors: {
      origin: process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000",
      credentials: true,
    },
  });

  // Les Route Handlers (repli HTTP) diffusent sur les mêmes canaux.
  setChatServer(io);

  io.use(async (socket, next) => {
    try {
      const cookie = socket.handshake.headers.cookie ?? "";
      const token = await getToken({
        req: { headers: { cookie } },
        secret: process.env.AUTH_SECRET,
        secureCookie: process.env.NODE_ENV === "production",
      });

      const userId = typeof token?.id === "string" ? token.id : token?.sub;
      if (!userId) {
        next(new Error("Non authentifié"));
        return;
      }

      const user = await prisma.user.findUnique({
        where: { id: userId },
        select: { id: true, name: true, image: true },
      });
      if (!user) {
        next(new Error("Utilisateur introuvable"));
        return;
      }

      socket.data.user = toPublicUser(user);
      next();
    } catch (error) {
      next(error instanceof Error ? error : new Error("Auth socket impossible"));
    }
  });

  io.on("connection", (socket) => {
    const user = socket.data.user;
    socket.join(userChannel(user.id));

    const becameOnline = addPresence(user.id, socket.id);
    socket.emit("presence:sync", listOnlineUserIds());
    if (becameOnline) {
      io.emit("presence:update", {
        userId: user.id,
        online: true,
        lastSeenAt: new Date().toISOString(),
      });
    }

    socket.on("room:join", async (roomId, ack) => {
      try {
        await assertRoomMember(roomId, user.id);
        await socket.join(roomChannel(roomId));
        ack?.({ ok: true });
      } catch {
        socket.emit("error:app", { message: "Impossible de rejoindre ce salon." });
        ack?.({ ok: false });
      }
    });

    socket.on("room:leave", async (roomId) => {
      await socket.leave(roomChannel(roomId));
    });

    socket.on("conversation:join", async (conversationId, ack) => {
      try {
        await assertConversationMember(conversationId, user.id);
        await socket.join(conversationChannel(conversationId));
        ack?.({ ok: true });
      } catch {
        socket.emit("error:app", { message: "Impossible d'ouvrir cette conversation." });
        ack?.({ ok: false });
      }
    });

    socket.on("conversation:leave", async (conversationId) => {
      await socket.leave(conversationChannel(conversationId));
    });

    socket.on("message:send", async (payload, ack) => {
      const result = await deliverMessage({
        sender: { id: user.id, name: user.name },
        roomId: payload.roomId,
        conversationId: payload.conversationId,
        content: payload.content ?? "",
        imageUrl: payload.imageUrl,
      });

      if (result.ok) {
        ack?.({ ok: true, message: result.message });
        return;
      }

      socket.emit("error:app", { message: result.error });
      ack?.({ ok: false, error: result.error });
    });

    socket.on("typing:start", async (payload) => {
      await broadcastTyping(payload, true);
    });

    socket.on("typing:stop", async (payload) => {
      await broadcastTyping(payload, false);
    });

    async function broadcastTyping(
      payload: { roomId?: string; conversationId?: string },
      typing: boolean,
    ) {
      try {
        if (payload.roomId) {
          await assertRoomMember(payload.roomId, user.id);
          socket.to(roomChannel(payload.roomId)).emit("typing:update", {
            roomId: payload.roomId,
            user,
            typing,
          });
        } else if (payload.conversationId) {
          await assertConversationMember(payload.conversationId, user.id);
          socket.to(conversationChannel(payload.conversationId)).emit("typing:update", {
            conversationId: payload.conversationId,
            user,
            typing,
          });
        }
      } catch {
        // Ignorer les événements de frappe non autorisés.
      }
    }

    socket.on("read:mark", async (payload) => {
      try {
        const lastReadAt = new Date();
        if (payload.roomId) {
          await assertRoomMember(payload.roomId, user.id);
          await prisma.roomMember.update({
            where: { roomId_userId: { roomId: payload.roomId, userId: user.id } },
            data: { lastReadAt },
          });
          socket.to(roomChannel(payload.roomId)).emit("read:update", {
            roomId: payload.roomId,
            userId: user.id,
            lastReadAt: lastReadAt.toISOString(),
          });
        } else if (payload.conversationId) {
          await assertConversationMember(payload.conversationId, user.id);
          await prisma.conversationRead.upsert({
            where: {
              conversationId_userId: {
                conversationId: payload.conversationId,
                userId: user.id,
              },
            },
            update: { lastReadAt },
            create: {
              conversationId: payload.conversationId,
              userId: user.id,
              lastReadAt,
            },
          });
          socket.to(conversationChannel(payload.conversationId)).emit("read:update", {
            conversationId: payload.conversationId,
            userId: user.id,
            lastReadAt: lastReadAt.toISOString(),
          });
        }
      } catch {
        socket.emit("error:app", { message: "Impossible de marquer comme lu." });
      }
    });

    socket.on("disconnect", async () => {
      const becameOffline = removePresence(user.id, socket.id);
      if (becameOffline) {
        const lastSeenAt = new Date();
        await prisma.user
          .update({ where: { id: user.id }, data: { lastSeenAt } })
          .catch(() => undefined);
        io.emit("presence:update", {
          userId: user.id,
          online: false,
          lastSeenAt: lastSeenAt.toISOString(),
        });
      }
    });
  });

  return io;
}
