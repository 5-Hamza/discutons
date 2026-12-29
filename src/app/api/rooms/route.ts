import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/session";
import { slugify } from "@/lib/utils";
import { ensureGeneralRoom } from "@/lib/ensure-general-room";

const createRoomSchema = z.object({
  name: z.string().trim().min(2).max(40),
  description: z.string().trim().max(200).optional(),
  isPrivate: z.boolean().optional(),
});

/** Liste les salons visibles : publics + privés dont l'utilisateur est membre. */
export async function GET() {
  const user = await requireUser();
  if (!user) return NextResponse.json({ error: "Non authentifié" }, { status: 401 });

  await ensureGeneralRoom(user.id);

  const rooms = await prisma.room.findMany({
    where: {
      OR: [{ isPrivate: false }, { members: { some: { userId: user.id } } }],
    },
    include: {
      members: {
        where: { userId: user.id },
        select: { lastReadAt: true, role: true },
      },
      _count: { select: { members: true } },
      messages: {
        orderBy: { createdAt: "desc" },
        take: 1,
        select: { createdAt: true, content: true },
      },
    },
    orderBy: { name: "asc" },
  });

  const payload = await Promise.all(
    rooms.map(async (room) => {
      const membership = room.members[0];
      const lastReadAt = membership?.lastReadAt ?? new Date(0);
      const unread = membership
        ? await prisma.message.count({
            where: {
              roomId: room.id,
              createdAt: { gt: lastReadAt },
              senderId: { not: user.id },
            },
          })
        : 0;

      return {
        id: room.id,
        name: room.name,
        slug: room.slug,
        description: room.description,
        isPrivate: room.isPrivate,
        memberCount: room._count.members,
        isMember: Boolean(membership),
        role: membership?.role ?? null,
        unread,
        lastMessage: room.messages[0] ?? null,
      };
    }),
  );

  return NextResponse.json({ rooms: payload });
}

/** Crée un salon public ou privé. Le créateur en devient propriétaire. */
export async function POST(request: Request) {
  const user = await requireUser();
  if (!user) return NextResponse.json({ error: "Non authentifié" }, { status: 401 });

  const parsed = createRoomSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Nom de salon invalide." }, { status: 400 });
  }

  const base = slugify(parsed.data.name) || "salon";
  let slug = base;
  let i = 1;
  while (await prisma.room.findUnique({ where: { slug } })) {
    slug = `${base}-${i++}`;
  }

  const room = await prisma.room.create({
    data: {
      name: parsed.data.name,
      slug,
      description: parsed.data.description,
      isPrivate: Boolean(parsed.data.isPrivate),
      createdById: user.id,
      members: { create: { userId: user.id, role: "OWNER" } },
    },
  });

  return NextResponse.json({ room }, { status: 201 });
}
