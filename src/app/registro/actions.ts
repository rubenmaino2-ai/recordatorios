"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export type EstadoRegistro = { error?: string; aviso?: string } | null;

export async function registrar(_prev: EstadoRegistro, formData: FormData): Promise<EstadoRegistro> {
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const password = String(formData.get("password") ?? "");
  const repetir = String(formData.get("repetir") ?? "");
  if (!email || !password) return { error: "Completá email y contraseña." };
  if (password.length < 8) return { error: "La contraseña tiene que tener al menos 8 caracteres." };
  if (password !== repetir) return { error: "Las dos contraseñas no coinciden." };

  const h = await headers();
  const origen = `${h.get("x-forwarded-proto") ?? "https"}://${h.get("host")}`;
  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: { emailRedirectTo: `${origen}/auth/confirmar` },
  });
  if (error) {
    console.error("[registro]", error.message);
    if (/already|registered/i.test(error.message)) return { error: "Ese email ya tiene cuenta. Entrá con tu contraseña." };
    if (/signups? not allowed|disabled/i.test(error.message)) return { error: "Por ahora no se pueden crear cuentas nuevas." };
    if (/rate limit/i.test(error.message)) return { error: "Hubo muchos registros seguidos. Probá en un rato." };
    return { error: "No pude crear la cuenta. Probá de nuevo." };
  }
  // Si el proyecto no pide confirmar el mail, ya queda adentro.
  if (data.session) redirect("/");
  return { aviso: `Te mandamos un mail a ${email}. Tocá el link para activar la cuenta y después entrá.` };
}
