import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/session";

/** Rejoint un salon public. Les salons privés exigent une invitation. */
export async function POST(
  _request: Request,
  context: { params: Promise<{ roomId: string }> },
) {
  const user = await requireUser();
  if (!user) return NextResponse.json({ error: "Non authentifié" }, { status: 401 });

  const { roomId } = await context.params;
  const room = await prisma.room.findUnique({ where: { id: roomId } });
  if (!room) return NextResponse.json({ error: "Salon introuvable" }, { status: 404 });

  if (room.isPrivate) {
    const membership = await prisma.roomMember.findUnique({
      where: { roomId_userId: { roomId, userId: user.id } },
    });
    if (!membership) {
      return NextResponse.json(
        { error: "Ce salon est privé : une invitation est requise." },
        { status: 403 },
      );
    }
    return NextResponse.json({ room });
  }

  await prisma.roomMember.upsert({
    where: { roomId_userId: { roomId, userId: user.id } },
    update: {},
    create: { roomId, userId: user.id, role: "MEMBER" },
  });

  return NextResponse.json({ room });
}
