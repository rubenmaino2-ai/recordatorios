"use server";

import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { rec } from "@/lib/datos";
import * as push from "@/lib/push";

type Resultado = { error?: string };

async function rpc(nombre: string, params: Record<string, unknown>): Promise<Resultado> {
  const supabase = await createClient();
  const { error } = await rec(supabase).rpc(nombre, params);
  if (error) {
    console.error(`[rpc] ${nombre}:`, error.message);
    return { error: error.message };
  }
  revalidatePath("/");
  return {};
}

export async function crearRecordatorios(
  items: { titulo: string; avisar_at: string }[],
  transcripcion: string | null
): Promise<Resultado> {
  for (const it of items) {
    const r = await rpc("crear_tarea", {
      p_titulo: it.titulo,
      p_avisar_at: it.avisar_at,
      p_transcripcion: transcripcion,
    });
    if (r.error) return r;
  }
  return {};
}

export async function editarRecordatorio(id: string, titulo: string, avisarAt: string) {
  return rpc("editar_tarea", { p_id: id, p_titulo: titulo, p_avisar_at: avisarAt });
}

export async function marcarHecha(id: string, hecha: boolean) {
  return rpc("marcar_hecha", { p_id: id, p_hecha: hecha });
}

export async function posponer(id: string, minutos: number) {
  return rpc("posponer_tarea", { p_id: id, p_minutos: minutos });
}

export async function borrarRecordatorio(id: string) {
  return rpc("borrar_tarea", { p_id: id });
}

export async function guardarSuscripcion(s: {
  endpoint: string;
  p256dh: string;
  auth: string;
  dispositivo: string;
}): Promise<Resultado> {
  return rpc("guardar_suscripcion", {
    p_endpoint: s.endpoint,
    p_p256dh: s.p256dh,
    p_auth: s.auth,
    p_dispositivo: s.dispositivo,
  });
}

export async function borrarSuscripcion(endpoint: string) {
  return rpc("borrar_suscripcion", { p_endpoint: endpoint });
}

/** Manda un aviso de prueba a todos los celulares suscriptos de quien mira. */
export async function probarAviso(): Promise<Resultado & { enviados?: number }> {
  try {
    const supabase = await createClient();
    const { data, error } = await rec(supabase).from("suscripciones").select("endpoint, p256dh, auth");
    if (error) return { error: `No pude leer tus celulares: ${error.message}` };
    if (!data?.length) return { error: "Este celular todavía no tiene los avisos activados. Tocá Activar de nuevo." };

    let enviados = 0;
    const fallas: string[] = [];
    for (const s of data) {
      const r = await push.enviarPush(s, {
        titulo: "🔔 Prueba de aviso",
        cuerpo: "Si ves esto, los recordatorios te van a llegar.",
        tag: `prueba-${Date.now()}`,
      });
      if (r === "ok") enviados++;
      else fallas.push(r);
      if (r === "vencida") await rec(supabase).rpc("borrar_suscripcion", { p_endpoint: s.endpoint });
    }
    if (enviados) return { enviados };
    return {
      error: fallas.includes("vencida")
        ? "El celular dio de baja los avisos. Tocá Activar de nuevo."
        : `No se pudo mandar el aviso (${push.ultimoError || "sin detalle"}).`,
    };
  } catch (e) {
    console.error("[probarAviso]", e);
    return { error: `Error al mandar la prueba: ${(e as Error).message}` };
  }
}

export async function guardarPreferencias(_prev: unknown, formData: FormData): Promise<Resultado & { ok?: boolean }> {
  const cada = Number(formData.get("insistir_cada_min"));
  const r = await rpc("guardar_preferencias", {
    p_insistir_cada_min: cada,
    p_hora_inicio: String(formData.get("hora_inicio") || "08:00"),
    p_hora_fin: String(formData.get("hora_fin") || "21:00"),
    p_hora_resumen: String(formData.get("hora_resumen") || "08:00"),
  });
  revalidatePath("/ajustes");
  return r.error ? r : { ok: true };
}

export async function cerrarSesion() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}

// ---- Guardar la cuenta (para quien entró libre, sin cuenta) ----------------

/** Paso 1: le pone un mail al usuario anónimo. Supabase manda el link. */
export async function guardarConMail(_prev: unknown, formData: FormData): Promise<Resultado & { ok?: boolean }> {
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: "Revisá el mail." };
  const h = await headers();
  const origen = `${h.get("x-forwarded-proto") ?? "https"}://${h.get("host")}`;
  const supabase = await createClient();
  const { error } = await supabase.auth.updateUser(
    { email, data: { falta_clave: true } },
    { emailRedirectTo: `${origen}/auth/confirmar` }
  );
  if (error) {
    console.error("[cuenta] mail", error.message);
    if (/already|registered|exists/i.test(error.message))
      return { error: "Ese mail ya tiene cuenta. Si es tuya, cerrá sesión y entrá con \"Ya tengo cuenta\"." };
    if (/rate limit/i.test(error.message)) return { error: "Se mandaron muchos mails seguidos. Probá en un rato." };
    return { error: "No pude mandar el mail. Probá de nuevo." };
  }
  revalidatePath("/ajustes");
  return { ok: true };
}

/** Paso 2: con el mail ya confirmado, la contraseña para entrar desde otro celu. */
export async function ponerClave(_prev: unknown, formData: FormData): Promise<Resultado & { ok?: boolean }> {
  const password = String(formData.get("password") ?? "");
  if (password.length < 8) return { error: "La contraseña tiene que tener al menos 8 caracteres." };
  if (password !== String(formData.get("repetir") ?? "")) return { error: "Las dos contraseñas no coinciden." };
  const supabase = await createClient();
  const { error } = await supabase.auth.updateUser({ password, data: { falta_clave: false } });
  if (error) {
    console.error("[cuenta] clave", error.message);
    if (/weak|short|characters/i.test(error.message)) return { error: "Esa contraseña es muy débil. Probá con una más larga." };
    return { error: "No pude guardar la contraseña. Probá de nuevo." };
  }
  revalidatePath("/ajustes");
  return { ok: true };
}
