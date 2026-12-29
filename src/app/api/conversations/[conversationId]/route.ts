import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/session";
import { assertConversationMember } from "@/lib/authz";

/** Détail d'une conversation privée. */
export async function GET(
  _request: Request,
  context: { params: Promise<{ conversationId: string }> },
) {
  const user = await requireUser();
  if (!user) return NextResponse.json({ error: "Non authentifié" }, { status: 401 });

  const { conversationId } = await context.params;
  try {
    const conversation = await assertConversationMember(conversationId, user.id);
    const peerId =
      conversation.userAId === user.id ? conversation.userBId : conversation.userAId;
    const peer = await prisma.user.findUnique({
      where: { id: peerId },
      select: { id: true, name: true, image: true, lastSeenAt: true },
    });
    return NextResponse.json({ conversation: { id: conversation.id, peer } });
  } catch {
    return NextResponse.json({ error: "Accès refusé" }, { status: 403 });
  }
}
