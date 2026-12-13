import { NextResponse, connection } from "next/server";
import { gnaniConfigured } from "@/lib/gnani";

export async function GET() {
  // Read GNANI_API_KEY at request time, never at build time.
  await connection();
  return NextResponse.json({ configured: gnaniConfigured(), provider: "Gnani.ai" });
}
