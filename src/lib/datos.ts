import type { SupabaseClient } from "@supabase/supabase-js";

export type Tarea = {
  id: string;
  titulo: string;
  transcripcion: string | null;
  avisar_at: string;
  estado: "pendiente" | "hecha";
  avisos_enviados: number;
  proximo_aviso_at: string;
  creada_at: string;
  hecha_at: string | null;
};

export type Preferencias = {
  insistir_cada_min: number;
  hora_inicio: string;
  hora_fin: string;
  hora_resumen: string;
};

export const PREFERENCIAS_POR_DEFECTO: Preferencias = {
  insistir_cada_min: 30,
  hora_inicio: "08:00",
  hora_fin: "21:00",
  hora_resumen: "08:00",
};

/** Esquema propio de la app (tiene que estar en "Exposed schemas" de Supabase). */
export function rec(supabase: SupabaseClient) {
  return supabase.schema("recordatorios");
}

export async function leerPreferencias(supabase: SupabaseClient): Promise<Preferencias> {
  const { data } = await rec(supabase)
    .from("preferencias")
    .select("insistir_cada_min, hora_inicio, hora_fin, hora_resumen")
    .maybeSingle();
  if (!data) return PREFERENCIAS_POR_DEFECTO;
  const hhmm = (t: string) => t.slice(0, 5);
  return {
    insistir_cada_min: data.insistir_cada_min,
    hora_inicio: hhmm(data.hora_inicio),
    hora_fin: hhmm(data.hora_fin),
    hora_resumen: hhmm(data.hora_resumen),
  };
}
