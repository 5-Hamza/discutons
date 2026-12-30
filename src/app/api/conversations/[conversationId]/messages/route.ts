import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/session";
import { assertConversationMember } from "@/lib/authz";
import { deliverMessage } from "@/server/messages";

const PAGE_SIZE = 30;

/**
 * Envoi d'un message privé en HTTP (repli quand Socket.io n'est pas connecté).
 * Le message est enregistré puis diffusé comme un message temps réel.
 */
export async function POST(
  request: Request,
  context: { params: Promise<{ conversationId: string }> },
) {
  const user = await requireUser();
  if (!user) return NextResponse.json({ error: "Non authentifié" }, { status: 401 });

  const { conversationId } = await context.params;
  const body = (await request.json().catch(() => null)) as
    | { content?: string; imageUrl?: string | null }
    | null;

  const result = await deliverMessage({
    sender: { id: user.id, name: user.name ?? "" },
    conversationId,
    content: body?.content ?? "",
    imageUrl: body?.imageUrl ?? null,
  });

  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: 400 });
  }

  return NextResponse.json({ message: result.message }, { status: 201 });
}

/** Historique paginé d'une conversation privée. */
export async function GET(
  request: Request,
  context: { params: Promise<{ conversationId: string }> },
) {
  const user = await requireUser();
  if (!user) return NextResponse.json({ error: "Non authentifié" }, { status: 401 });

  const { conversationId } = await context.params;
  try {
    await assertConversationMember(conversationId, user.id);
  } catch {
    return NextResponse.json({ error: "Accès refusé" }, { status: 403 });
  }

  const { searchParams } = new URL(request.url);
  const cursor = searchParams.get("cursor");

  const messages = await prisma.message.findMany({
    where: { conversationId },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: PAGE_SIZE + 1,
    ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
    include: { sender: { select: { id: true, name: true, image: true } } },
  });

  const hasMore = messages.length > PAGE_SIZE;
  const page = hasMore ? messages.slice(0, PAGE_SIZE) : messages;

  return NextResponse.json({
    messages: page.reverse().map((m) => ({
      ...m,
      createdAt: m.createdAt.toISOString(),
    })),
    nextCursor: hasMore ? page[0]?.id ?? null : null,
  });
}
