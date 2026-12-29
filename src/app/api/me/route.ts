import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/session";

/** Profil de l'utilisateur connecté. */
export async function GET() {
  const sessionUser = await requireUser();
  if (!sessionUser) return NextResponse.json({ error: "Non authentifié" }, { status: 401 });

  const user = await prisma.user.findUnique({
    where: { id: sessionUser.id },
    select: { id: true, name: true, email: true, image: true },
  });

  return NextResponse.json({ user });
}
