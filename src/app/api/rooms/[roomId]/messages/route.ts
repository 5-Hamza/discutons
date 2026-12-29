import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/session";
import { assertRoomMember } from "@/lib/authz";

const PAGE_SIZE = 30;

/** Historique paginé d'un salon (cursor = id du plus ancien message déjà chargé). */
export async function GET(
  request: Request,
  context: { params: Promise<{ roomId: string }> },
) {
  const user = await requireUser();
  if (!user) return NextResponse.json({ error: "Non authentifié" }, { status: 401 });

  const { roomId } = await context.params;
  try {
    await assertRoomMember(roomId, user.id);
  } catch {
    return NextResponse.json({ error: "Accès refusé" }, { status: 403 });
  }

  const { searchParams } = new URL(request.url);
  const cursor = searchParams.get("cursor");

  const messages = await prisma.message.findMany({
    where: { roomId },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: PAGE_SIZE + 1,
    ...(cursor
      ? {
          cursor: { id: cursor },
          skip: 1,
        }
      : {}),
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
