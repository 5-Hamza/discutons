import { NextResponse } from "next/server";
import { isPushConfigured } from "@/lib/push";

/** Expose la clé publique VAPID si les notifications sont configurées. */
export async function GET() {
  if (!isPushConfigured()) {
    return NextResponse.json({ enabled: false, publicKey: null });
  }
  return NextResponse.json({
    enabled: true,
    publicKey: process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY,
  });
}
