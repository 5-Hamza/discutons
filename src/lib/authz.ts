import { prisma } from "@/lib/prisma";

/** Vérifie qu'un utilisateur est membre d'un salon. */
export async function assertRoomMember(roomId: string, userId: string) {
  const membership = await prisma.roomMember.findUnique({
    where: { roomId_userId: { roomId, userId } },
    include: { room: true },
  });
  if (!membership) {
    throw new Error("Accès au salon refusé.");
  }
  return membership;
}

/** Vérifie qu'un utilisateur participe à une conversation privée. */
export async function assertConversationMember(
  conversationId: string,
  userId: string,
) {
  const conversation = await prisma.conversation.findUnique({
    where: { id: conversationId },
  });
  if (
    !conversation ||
    (conversation.userAId !== userId && conversation.userBId !== userId)
  ) {
    throw new Error("Accès à la conversation refusé.");
  }
  return conversation;
}

/** Un salon privé n'est visible / rejoignable que par ses membres. */
export async function canAccessRoom(roomId: string, userId: string) {
  const room = await prisma.room.findUnique({
    where: { id: roomId },
    include: { members: { where: { userId }, select: { id: true } } },
  });
  if (!room) return false;
  if (!room.isPrivate) return true;
  return room.members.length > 0;
}
