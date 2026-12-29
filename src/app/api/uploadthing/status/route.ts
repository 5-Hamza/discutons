import { NextResponse } from "next/server";

/** Indique si UploadThing est configuré (sans exposer le jeton). */
export async function GET() {
  return NextResponse.json({
    enabled: Boolean(process.env.UPLOADTHING_TOKEN),
  });
}
