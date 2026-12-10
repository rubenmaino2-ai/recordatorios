import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { interpretar, transcribir } from "@/lib/ia";

// Recibe el audio grabado (o un texto escrito) y devuelve lo que entendió,
// SIN guardar nada: la persona confirma en pantalla y recién ahí se guarda.
export const maxDuration = 60;

export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sin sesión" }, { status: 401 });

  try {
    const form = await request.formData();
    const audio = form.get("audio");
    let texto = String(form.get("texto") ?? "").trim();

    if (audio instanceof Blob && audio.size > 0) {
      if (audio.size > 20 * 1024 * 1024) {
        return NextResponse.json({ error: "El audio es muy largo. Probá con uno más corto." }, { status: 400 });
      }
      texto = await transcribir(audio);
    }

    if (!texto) {
      return NextResponse.json({ error: "No se escuchó nada. Probá de nuevo, más cerca del micrófono." }, { status: 400 });
    }

    const r = await interpretar(texto);
    return NextResponse.json({ transcripcion: texto, ...r });
  } catch (e) {
    console.error("[voz]", e);
    const msg = (e as Error).message ?? "";
    return NextResponse.json(
      { error: msg.includes("OPENAI_API_KEY") ? "Falta configurar la clave de OpenAI." : "No pude procesar el audio. Probá de nuevo." },
      { status: 500 }
    );
  }
}
