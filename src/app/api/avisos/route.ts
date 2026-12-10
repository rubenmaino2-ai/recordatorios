import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { enviarPush, type MensajePush, type Suscripcion } from "@/lib/push";
import { cuandoAmigable } from "@/lib/fechas";

/**
 * Despachador de avisos. Lo llama cada minuto el cron de Supabase
 * (pg_cron + pg_net) con "Authorization: Bearer CRON_SECRET".
 *
 * 1. Resumen de la mañana (agenda del día) a quien le toque.
 * 2. Recordatorios cuyo próximo aviso ya llegó. La base, en el mismo paso,
 *    agenda el siguiente "¿ya lo hiciste?" hasta que se marque hecho.
 */
export const maxDuration = 60;
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  return despachar(request);
}
export async function POST(request: Request) {
  return despachar(request);
}

async function despachar(request: Request) {
  const secreto = process.env.CRON_SECRET;
  if (!secreto || request.headers.get("authorization") !== `Bearer ${secreto}`) {
    return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  }

  const db = createAdminClient().schema("recordatorios");

  const [resumenes, avisos] = await Promise.all([
    db.rpc("tomar_resumenes"),
    db.rpc("tomar_avisos", { p_limite: 300 }),
  ]);
  if (resumenes.error) console.error("[avisos] tomar_resumenes:", resumenes.error.message);
  if (avisos.error) console.error("[avisos] tomar_avisos:", avisos.error.message);

  type Resumen = { id_usuario: string; para_hoy: number; atrasadas: number; titulos: string[] | null };
  type Aviso = { id: string; id_usuario: string; titulo: string; avisar_at: string; avisos_enviados: number };
  const listaResumenes = (resumenes.data ?? []) as Resumen[];
  const listaAvisos = (avisos.data ?? []) as Aviso[];

  const usuarios = [...new Set([...listaResumenes.map((r) => r.id_usuario), ...listaAvisos.map((a) => a.id_usuario)])];
  if (!usuarios.length) return NextResponse.json({ resumenes: 0, avisos: 0 });

  const { data: subs } = await db
    .from("suscripciones")
    .select("endpoint, p256dh, auth, id_usuario")
    .in("id_usuario", usuarios);
  const porUsuario = new Map<string, Suscripcion[]>();
  for (const s of subs ?? []) {
    porUsuario.set(s.id_usuario, [...(porUsuario.get(s.id_usuario) ?? []), s]);
  }

  const vencidas = new Set<string>();
  let enviados = 0;
  async function mandar(idUsuario: string, m: MensajePush) {
    for (const s of porUsuario.get(idUsuario) ?? []) {
      const r = await enviarPush(s, m);
      if (r === "ok") enviados++;
      if (r === "vencida") vencidas.add(s.endpoint);
    }
  }

  const envios: Promise<void>[] = [];

  for (const r of listaResumenes) {
    const partes: string[] = [];
    if (r.para_hoy) partes.push(`${r.para_hoy} para hoy`);
    if (r.atrasadas) partes.push(`${r.atrasadas} atrasada${r.atrasadas === 1 ? "" : "s"}`);
    const lista = (r.titulos ?? []).map((t) => `• ${t}`).join("\n");
    envios.push(
      mandar(r.id_usuario, {
        titulo: `☀️ Buen día. Tenés ${partes.join(" y ")}`,
        cuerpo: lista,
        tag: "resumen",
        url: "/",
      })
    );
  }

  for (const a of listaAvisos) {
    const primera = a.avisos_enviados <= 1;
    envios.push(
      mandar(a.id_usuario, {
        titulo: primera ? `⏰ ${a.titulo}` : `¿Ya lo hiciste? ${a.titulo}`,
        cuerpo: primera
          ? `Recordatorio de ${cuandoAmigable(a.avisar_at)}.`
          : `Era para ${cuandoAmigable(a.avisar_at)}. Te lo vuelvo a preguntar hasta que lo marques hecho (aviso ${a.avisos_enviados}).`,
        tag: `tarea-${a.id}`,
        url: `/?tarea=${a.id}`,
        idTarea: a.id,
        tituloTarea: a.titulo,
        acciones: true,
      })
    );
  }

  await Promise.all(envios);

  if (vencidas.size) {
    await db.from("suscripciones").delete().in("endpoint", [...vencidas]);
  }

  return NextResponse.json({ resumenes: listaResumenes.length, avisos: listaAvisos.length, enviados });
}
