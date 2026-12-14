"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export async function login(_prev: unknown, formData: FormData) {
  const email = String(formData.get("email") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  if (!email || !password) return { error: "Completá email y contraseña." };

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) return { error: "Email o contraseña incorrectos." };

  redirect("/");
}

/** Entrar sin cuenta: usuario anónimo de Supabase. Lo suyo queda en este celu. */
export async function empezarSinCuenta() {
  const supabase = await createClient();
  const { error } = await supabase.auth.signInAnonymously();
  if (error) {
    console.error("[login] anónimo", error.message);
    if (/disabled|not allowed/i.test(error.message))
      return { error: "La entrada libre todavía no está habilitada." };
    if (/rate limit/i.test(error.message)) return { error: "Hubo muchas entradas seguidas. Probá en un rato." };
    return { error: "No pude entrar. Probá de nuevo." };
  }
  redirect("/");
}
