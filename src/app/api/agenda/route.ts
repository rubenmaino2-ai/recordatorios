import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { leerPreferencias, rec } from "@/lib/datos";

// Lo usa la app Android para programar las alarmas del celu: los
// recordatorios pendientes con su próximo aviso. Autentica con la misma
// cookie de sesión del WebView.
export const dynamic = "force-dynamic";

export async function GET() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sin sesión" }, { status: 401 });

  const [{ data, error }, prefs] = await Promise.all([
    rec(supabase)
      .from("tareas")
      .select("id, titulo, avisar_at, proximo_aviso_at, avisos_enviados")
      .eq("estado", "pendiente")
      .order("proximo_aviso_at")
      .limit(300),
    leerPreferencias(supabase),
  ]);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  return NextResponse.json({ ahora: new Date().toISOString(), preferencias: prefs, tareas: data ?? [] });
}
