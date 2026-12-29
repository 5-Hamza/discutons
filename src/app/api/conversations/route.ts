import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/session";
import { orderedPair } from "@/lib/utils";

const startSchema = z.object({
  userId: z.string().min(1),
});

/** Liste les conversations privées de l'utilisateur. */
export async function GET() {
  const user = await requireUser();
  if (!user) return NextResponse.json({ error: "Non authentifié" }, { status: 401 });

  const conversations = await prisma.conversation.findMany({
    where: { OR: [{ userAId: user.id }, { userBId: user.id }] },
    include: {
      userA: { select: { id: true, name: true, image: true, lastSeenAt: true } },
      userB: { select: { id: true, name: true, image: true, lastSeenAt: true } },
      reads: { where: { userId: user.id } },
      messages: {
        orderBy: { createdAt: "desc" },
        take: 1,
        include: { sender: { select: { id: true, name: true } } },
      },
    },
    orderBy: { updatedAt: "desc" },
  });

  const payload = await Promise.all(
    conversations.map(async (conversation) => {
      const peer = conversation.userAId === user.id ? conversation.userB : conversation.userA;
      const lastReadAt = conversation.reads[0]?.lastReadAt ?? new Date(0);
      const unread = await prisma.message.count({
        where: {
          conversationId: conversation.id,
          createdAt: { gt: lastReadAt },
          senderId: { not: user.id },
        },
      });
      return {
        id: conversation.id,
        peer,
        unread,
        lastMessage: conversation.messages[0]
          ? {
              content: conversation.messages[0].content,
              createdAt: conversation.messages[0].createdAt.toISOString(),
              senderId: conversation.messages[0].senderId,
            }
          : null,
      };
    }),
  );

  return NextResponse.json({ conversations: payload });
}

/** Ouvre ou crée une conversation privée avec un autre utilisateur. */
export async function POST(request: Request) {
  const user = await requireUser();
  if (!user) return NextResponse.json({ error: "Non authentifié" }, { status: 401 });

  const parsed = startSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success || parsed.data.userId === user.id) {
    return NextResponse.json({ error: "Destinataire invalide." }, { status: 400 });
  }

  const peer = await prisma.user.findUnique({ where: { id: parsed.data.userId } });
  if (!peer) return NextResponse.json({ error: "Utilisateur introuvable" }, { status: 404 });

  const [userAId, userBId] = orderedPair(user.id, peer.id);
  const conversation = await prisma.conversation.upsert({
    where: { userAId_userBId: { userAId, userBId } },
    update: {},
    create: {
      userAId,
      userBId,
      reads: {
        create: [{ userId: user.id }, { userId: peer.id }],
      },
    },
  });

  return NextResponse.json({ conversation });
}
