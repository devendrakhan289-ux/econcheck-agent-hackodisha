import { NextResponse } from "next/server";
import { gnaniConfigured, gnaniSTT } from "@/lib/gnani";

export const maxDuration = 60;

export async function POST(request: Request) {
  if (!gnaniConfigured()) {
    return NextResponse.json(
      { error: "Voice requires a Gnani API key (GNANI_API_KEY not set on the server)." },
      { status: 503 }
    );
  }
  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return NextResponse.json({ error: "Expected multipart form data." }, { status: 400 });
  }
  const file = form.get("audio_file");
  if (!(file instanceof Blob) || file.size === 0) {
    return NextResponse.json({ error: "Missing audio_file." }, { status: 400 });
  }
  if (file.size > 10 * 1024 * 1024) {
    return NextResponse.json({ error: "Audio too large (max 10 MB / 30 s)." }, { status: 413 });
  }
  try {
    const { transcript, model } = await gnaniSTT(file, "answer.wav");
    return NextResponse.json({ transcript, model: model ?? "prisma-v3.0", provider: "Gnani.ai" });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Gnani STT failed." },
      { status: 502 }
    );
  }
}
