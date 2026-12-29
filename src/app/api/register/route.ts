import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { ensureGeneralRoom } from "@/lib/ensure-general-room";

const registerSchema = z.object({
  name: z.string().trim().min(2).max(40),
  email: z.string().email().max(120),
  password: z.string().min(8).max(128),
});

/** Inscription e-mail / mot de passe (sans fournisseur OAuth). */
export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const parsed = registerSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Nom, e-mail ou mot de passe invalide (8 caractères minimum)." },
      { status: 400 },
    );
  }

  const email = parsed.data.email.trim().toLowerCase();
  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) {
    return NextResponse.json(
      { error: "Un compte existe déjà avec cet e-mail." },
      { status: 409 },
    );
  }

  const passwordHash = await bcrypt.hash(parsed.data.password, 12);
  const user = await prisma.user.create({
    data: {
      email,
      name: parsed.data.name,
      passwordHash,
    },
    select: { id: true, email: true, name: true },
  });

  await ensureGeneralRoom(user.id);

  return NextResponse.json({ user }, { status: 201 });
}
