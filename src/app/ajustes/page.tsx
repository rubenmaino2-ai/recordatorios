import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { leerPreferencias } from "@/lib/datos";
import { cerrarSesion } from "../acciones";
import { Button } from "@/components/ui/button";
import { FormAjustes } from "./form";
import { VersionApp } from "./version-app";
import { GuardarCuenta } from "./guardar-cuenta";

export const dynamic = "force-dynamic";

export default async function Ajustes() {
  const supabase = await createClient();
  const [prefs, { data: auth }] = await Promise.all([leerPreferencias(supabase), supabase.auth.getUser()]);

  const u = auth.user;
  const anonimo = !!u?.is_anonymous;

  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-6 px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-10">
      <header className="flex items-center gap-2">
        <Link href="/" aria-label="Volver" className="rounded-full p-2 text-muted-foreground hover:text-foreground">
          <ArrowLeft className="size-5" />
        </Link>
        <h1 className="text-xl font-semibold tracking-tight">Ajustes</h1>
      </header>

      <GuardarCuenta
        anonimo={anonimo}
        mailPendiente={u?.new_email ?? null}
        faltaClave={u?.user_metadata?.falta_clave === true}
      />

      <FormAjustes prefs={prefs} />

      <section className="space-y-2 rounded-xl border bg-card p-4">
        <h2 className="font-medium">App para Android</h2>
        <p className="text-sm text-muted-foreground">
          Con la app instalada, el aviso suena como alarma y te lee la tarea aunque el celu esté bloqueado.
        </p>
        <Button asChild variant="outline" className="w-full">
          <a href="/descargas/recordatorios.apk" download>
            Descargar app Android
          </a>
        </Button>
        <VersionApp />
      </section>

      <form action={cerrarSesion} className="mt-auto space-y-2 text-center">
        <p className="text-xs text-muted-foreground">{anonimo ? "Sin cuenta (solo en este celu)" : u?.email}</p>
        {anonimo && (
          <p className="text-xs text-destructive">Si cerrás sesión sin guardar la cuenta, perdés tus tareas.</p>
        )}
        <Button variant="outline" type="submit" className="w-full">
          Cerrar sesión
        </Button>
      </form>
    </main>
  );
}
