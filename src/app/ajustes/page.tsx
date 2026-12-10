import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { leerPreferencias } from "@/lib/datos";
import { cerrarSesion } from "../acciones";
import { Button } from "@/components/ui/button";
import { FormAjustes } from "./form";

export const dynamic = "force-dynamic";

export default async function Ajustes() {
  const supabase = await createClient();
  const [prefs, { data: auth }] = await Promise.all([leerPreferencias(supabase), supabase.auth.getUser()]);

  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-6 px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-10">
      <header className="flex items-center gap-2">
        <Link href="/" aria-label="Volver" className="rounded-full p-2 text-muted-foreground hover:text-foreground">
          <ArrowLeft className="size-5" />
        </Link>
        <h1 className="text-xl font-semibold tracking-tight">Ajustes</h1>
      </header>

      <FormAjustes prefs={prefs} />

      <form action={cerrarSesion} className="mt-auto space-y-2 text-center">
        <p className="text-xs text-muted-foreground">{auth.user?.email}</p>
        <Button variant="outline" type="submit" className="w-full">
          Cerrar sesión
        </Button>
      </form>
    </main>
  );
}
