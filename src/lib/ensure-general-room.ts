import { prisma } from "@/lib/prisma";

/**
 * Garantit l'existence du salon public « Général » et y ajoute l'utilisateur.
 * Le premier inscrit en devient propriétaire.
 */
export async function ensureGeneralRoom(userId: string) {
  let room = await prisma.room.findUnique({ where: { slug: "general" } });

  if (!room) {
    room = await prisma.room.create({
      data: {
        name: "Général",
        slug: "general",
        description: "Salon public ouvert à tous les membres.",
        isPrivate: false,
        createdById: userId,
        members: {
          create: { userId, role: "OWNER" },
        },
      },
    });
    return room;
  }

  await prisma.roomMember.upsert({
    where: { roomId_userId: { roomId: room.id, userId } },
    update: {},
    create: { roomId: room.id, userId, role: "MEMBER" },
  });

  return room;
}
