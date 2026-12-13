import { NextResponse } from "next/server";
import { z } from "zod";
import { gnaniConfigured, gnaniTTS } from "@/lib/gnani";

export const maxDuration = 60;

const BodySchema = z.object({ text: z.string().min(1).max(2048) });

export async function POST(request: Request) {
  if (!gnaniConfigured()) {
    return NextResponse.json(
      { error: "Voice requires a Gnani API key (GNANI_API_KEY not set on the server)." },
      { status: 503 }
    );
  }
  let body: z.infer<typeof BodySchema>;
  try {
    body = BodySchema.parse(await request.json());
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }
  try {
    const { audio, contentType } = await gnaniTTS(body.text);
    return new NextResponse(audio, {
      headers: { "Content-Type": contentType, "Cache-Control": "no-store" },
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Gnani TTS failed." },
      { status: 502 }
    );
  }
}
