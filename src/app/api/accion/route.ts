import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { rec } from "@/lib/datos";

// Botones de la notificación ("Ya lo hice" / "En 1 hora"). Lo llama el
// service worker con la cookie de sesión del celular.
export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sin sesión" }, { status: 401 });

  const { id, accion } = (await request.json().catch(() => ({}))) as { id?: string; accion?: string };
  if (!id || (accion !== "hecha" && accion !== "posponer")) {
    return NextResponse.json({ error: "Pedido inválido" }, { status: 400 });
  }

  const { error } =
    accion === "hecha"
      ? await rec(supabase).rpc("marcar_hecha", { p_id: id, p_hecha: true })
      : await rec(supabase).rpc("posponer_tarea", { p_id: id, p_minutos: 60 });

  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({ ok: true });
}
