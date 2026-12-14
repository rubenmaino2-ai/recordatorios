import Link from "next/link";
import { Settings } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { rec, type Tarea } from "@/lib/datos";
import { diaLocal, instanteDesdeLocal } from "@/lib/fechas";
import { Grabador } from "./grabador";
import { Agenda } from "./agenda";
import { ActivarAvisos } from "./activar-avisos";
import { Alarma } from "./alarma";
import { SincronizarNativo } from "./sincronizar-nativo";

export const dynamic = "force-dynamic";

export default async function Inicio({ searchParams }: { searchParams: Promise<{ tarea?: string; grabar?: string; alarma?: string }> }) {
  const { tarea: tareaResaltada, grabar, alarma } = await searchParams;
  const supabase = await createClient();

  const inicioHoy = instanteDesdeLocal(diaLocal(), "00:00").toISOString();
  const [{ data: pendientes }, { data: hechasHoy }] = await Promise.all([
    rec(supabase).from("tareas").select("*").eq("estado", "pendiente").order("avisar_at").limit(500),
    rec(supabase).from("tareas").select("*").eq("estado", "hecha").gte("hecha_at", inicioHoy).order("hecha_at", { ascending: false }),
  ]);

  const tareaAlarma =
    alarma === "1" && tareaResaltada
      ? ((pendientes ?? []) as Tarea[]).find((t) => t.id === tareaResaltada) ?? null
      : null;

  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-5 px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-10">
      <header className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">Mi agenda</h1>
          <p className="text-sm text-muted-foreground capitalize">
            {new Date().toLocaleDateString("es-AR", {
              timeZone: "America/Argentina/Buenos_Aires",
              weekday: "long",
              day: "numeric",
              month: "long",
            })}
          </p>
        </div>
        <Link href="/ajustes" aria-label="Ajustes" className="rounded-full p-2 text-muted-foreground hover:text-foreground">
          <Settings className="size-5" />
        </Link>
      </header>

      <SincronizarNativo
        firma={((pendientes ?? []) as Tarea[]).map((t) => `${t.id}:${t.proximo_aviso_at}:${t.titulo}`).join("|")}
      />
      <Alarma inicial={tareaAlarma ? { id: tareaAlarma.id, titulo: tareaAlarma.titulo } : null} />

      <ActivarAvisos />

      <Grabador autoIniciar={grabar === "1"} />

      <Agenda
        pendientes={(pendientes ?? []) as Tarea[]}
        hechasHoy={(hechasHoy ?? []) as Tarea[]}
        resaltada={tareaResaltada ?? null}
      />
    </main>
  );
}
