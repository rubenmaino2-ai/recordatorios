import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { interpretar } from "@/lib/ia";

// Recibe el texto dictado (Chrome ya pasó la voz a texto) y devuelve lo que
// entendió, SIN guardar nada: la persona confirma en pantalla y recién ahí
// se guarda.
export const maxDuration = 30;

export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sin sesión" }, { status: 401 });

  const { texto: crudo } = (await request.json().catch(() => ({}))) as { texto?: string };
  const texto = String(crudo ?? "").trim().slice(0, 2000);
  if (!texto) {
    return NextResponse.json({ error: "No se escuchó nada. Probá de nuevo, más cerca del micrófono." }, { status: 400 });
  }

  try {
    const r = await interpretar(texto);
    return NextResponse.json({ transcripcion: texto, ...r });
  } catch (e) {
    console.error("[voz]", e);
    const msg = (e as Error).message ?? "";
    return NextResponse.json(
      {
        error: msg.includes("GEMINI_API_KEY")
          ? "Falta configurar la clave de Gemini."
          : msg === "LIMITE"
            ? "Llegaste al límite gratis por un rato. Probá en un minuto o usá Escribir."
            : "No pude entenderlo. Probá de nuevo.",
      },
      { status: 500 }
    );
  }
}
