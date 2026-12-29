import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/session";

/** Annuaire des autres utilisateurs (pour démarrer un message privé). */
export async function GET() {
  const user = await requireUser();
  if (!user) return NextResponse.json({ error: "Non authentifié" }, { status: 401 });

  const users = await prisma.user.findMany({
    where: { id: { not: user.id } },
    select: { id: true, name: true, image: true, lastSeenAt: true, email: true },
    orderBy: { name: "asc" },
    take: 100,
  });

  return NextResponse.json({ users });
}
