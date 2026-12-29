import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/session";

const inviteSchema = z.object({
  email: z.string().email(),
});

/** Invite un utilisateur dans un salon (réservé au propriétaire). */
export async function POST(
  request: Request,
  context: { params: Promise<{ roomId: string }> },
) {
  const user = await requireUser();
  if (!user) return NextResponse.json({ error: "Non authentifié" }, { status: 401 });

  const { roomId } = await context.params;
  const membership = await prisma.roomMember.findUnique({
    where: { roomId_userId: { roomId, userId: user.id } },
  });
  if (!membership || membership.role !== "OWNER") {
    return NextResponse.json({ error: "Seul le propriétaire peut inviter." }, { status: 403 });
  }

  const parsed = inviteSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "E-mail invalide." }, { status: 400 });
  }

  const invitee = await prisma.user.findUnique({
    where: { email: parsed.data.email.trim().toLowerCase() },
  });
  if (!invitee) {
    return NextResponse.json({ error: "Aucun compte avec cet e-mail." }, { status: 404 });
  }

  await prisma.roomMember.upsert({
    where: { roomId_userId: { roomId, userId: invitee.id } },
    update: {},
    create: { roomId, userId: invitee.id, role: "MEMBER" },
  });

  return NextResponse.json({ ok: true, user: { id: invitee.id, name: invitee.name } });
}
