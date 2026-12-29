import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/session";

/** Détail d'un salon par slug, avec contrôle d'accès pour les salons privés. */
export async function GET(
  _request: Request,
  context: { params: Promise<{ slug: string }> },
) {
  const user = await requireUser();
  if (!user) return NextResponse.json({ error: "Non authentifié" }, { status: 401 });

  const { slug } = await context.params;
  const room = await prisma.room.findUnique({
    where: { slug },
    include: {
      members: {
        include: { user: { select: { id: true, name: true, image: true, lastSeenAt: true } } },
      },
    },
  });
  if (!room) return NextResponse.json({ error: "Salon introuvable" }, { status: 404 });

  const isMember = room.members.some((m) => m.userId === user.id);
  if (room.isPrivate && !isMember) {
    return NextResponse.json({ error: "Accès refusé" }, { status: 403 });
  }

  return NextResponse.json({
    room: {
      id: room.id,
      name: room.name,
      slug: room.slug,
      description: room.description,
      isPrivate: room.isPrivate,
      isMember,
      members: room.members.map((m) => ({
        role: m.role,
        lastReadAt: m.lastReadAt,
        user: m.user,
      })),
    },
  });
}
