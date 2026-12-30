import { prisma } from "@/lib/prisma";
import { assertConversationMember, assertRoomMember } from "@/lib/authz";
import { isAllowedImageUrl, sanitizeMessageContent } from "@/lib/sanitize";
import { sendPushToUser } from "@/lib/push";
import { getChatServer } from "@/server/chat-server";
import type { ChatMessage, PublicUser } from "@/lib/socket-types";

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

function serializeMessage(message: {
  id: string;
  content: string;
  imageUrl: string | null;
  createdAt: Date;
  roomId: string | null;
  conversationId: string | null;
  sender: { id: string; name: string; image: string | null };
}): ChatMessage {
  return {
    id: message.id,
    content: message.content,
    imageUrl: message.imageUrl,
    createdAt: message.createdAt.toISOString(),
    roomId: message.roomId,
    conversationId: message.conversationId,
    sender: toPublicUser(message.sender),
  };
}

export type DeliverMessageInput = {
  sender: { id: string; name: string };
  roomId?: string;
  conversationId?: string;
  content: string;
  imageUrl?: string | null;
};

export type DeliverMessageResult =
  | { ok: true; message: ChatMessage }
  | { ok: false; error: string };

/**
 * Enregistre un message puis le diffuse aux membres du salon / de la conversation.
 * Partagé par Socket.io (`message:send`) et par le repli HTTP des Route Handlers,
 * afin que l'envoi aboutisse même sans connexion temps réel.
 */
export async function deliverMessage(
  input: DeliverMessageInput,
): Promise<DeliverMessageResult> {
  const io = getChatServer();
  const sender = input.sender;

  try {
    const content = sanitizeMessageContent(input.content ?? "");
    const imageUrl =
      input.imageUrl && isAllowedImageUrl(input.imageUrl) ? input.imageUrl : null;

    if (!content && !imageUrl) {
      return { ok: false, error: "Le message est vide." };
    }

    if (input.roomId) {
      await assertRoomMember(input.roomId, sender.id);
      const message = await prisma.message.create({
        data: {
          content,
          imageUrl,
          senderId: sender.id,
          roomId: input.roomId,
        },
        include: { sender: { select: { id: true, name: true, image: true } } },
      });

      const serialized = serializeMessage(message);
      io?.to(roomChannel(input.roomId)).emit("message:new", serialized);

      // Notifier les membres hors ligne ou absents du salon.
      const members = await prisma.roomMember.findMany({
        where: { roomId: input.roomId, userId: { not: sender.id } },
        select: { userId: true },
      });
      const room = await prisma.room.findUnique({
        where: { id: input.roomId },
        select: { slug: true, name: true },
      });
      await Promise.all(
        members.map((member) =>
          sendPushToUser(member.userId, {
            title: room?.name ?? "Discutons",
            body: content || "Image",
            url: `/chat/salons/${room?.slug ?? ""}`,
          }),
        ),
      );
      return { ok: true, message: serialized };
    }

    if (input.conversationId) {
      const conversation = await assertConversationMember(
        input.conversationId,
        sender.id,
      );
      const message = await prisma.message.create({
        data: {
          content,
          imageUrl,
          senderId: sender.id,
          conversationId: input.conversationId,
        },
        include: { sender: { select: { id: true, name: true, image: true } } },
      });

      const serialized = serializeMessage(message);
      io?.to(conversationChannel(input.conversationId)).emit("message:new", serialized);

      const recipientId =
        conversation.userAId === sender.id
          ? conversation.userBId
          : conversation.userAId;
      // Si le destinataire n'a pas encore rejoint le canal DM, on le notifie
      // sur son canal personnel pour rafraîchir la barre latérale.
      const sockets = await io
        ?.in(conversationChannel(input.conversationId))
        .fetchSockets();
      const recipientPresent = (sockets ?? []).some(
        (s) => s.data.user.id === recipientId,
      );
      if (!recipientPresent) {
        io?.to(userChannel(recipientId)).emit("message:new", serialized);
      }
      await sendPushToUser(recipientId, {
        title: sender.name,
        body: content || "Image",
        url: `/chat/messages/${input.conversationId}`,
      });
      return { ok: true, message: serialized };
    }

    return { ok: false, error: "Destinataire manquant." };
  } catch {
    return { ok: false, error: "Envoi du message impossible." };
  }
}
