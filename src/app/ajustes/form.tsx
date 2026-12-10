"use client";

import { useActionState, useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { Preferencias } from "@/lib/datos";
import { guardarPreferencias, probarAviso } from "../acciones";
import { suscribir } from "../activar-avisos";

const OPCIONES_INSISTIR = [
  { valor: 15, texto: "Cada 15 minutos" },
  { valor: 30, texto: "Cada 30 minutos" },
  { valor: 60, texto: "Cada 1 hora" },
  { valor: 120, texto: "Cada 2 horas" },
  { valor: 240, texto: "Cada 4 horas" },
];

export function FormAjustes({ prefs }: { prefs: Preferencias }) {
  const [state, action, pending] = useActionState(guardarPreferencias, null);
  const [probando, setProbando] = useState(false);

  useEffect(() => {
    if (state?.ok) toast.success("Guardado");
    if (state?.error) toast.error(state.error);
  }, [state]);

  return (
    <div className="space-y-8">
      <form action={action} className="space-y-5">
        <div className="space-y-2">
          <Label htmlFor="insistir">Si no lo marcás hecho, te vuelvo a preguntar</Label>
          <select
            id="insistir"
            name="insistir_cada_min"
            defaultValue={prefs.insistir_cada_min}
            className="h-10 w-full rounded-md border bg-input px-3 text-sm"
          >
            {OPCIONES_INSISTIR.map((o) => (
              <option key={o.valor} value={o.valor} className="bg-card">
                {o.texto}
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-2">
          <Label>Solo insisto en este horario</Label>
          <div className="flex items-center gap-2">
            <Input type="time" name="hora_inicio" defaultValue={prefs.hora_inicio} />
            <span className="text-muted-foreground">a</span>
            <Input type="time" name="hora_fin" defaultValue={prefs.hora_fin} />
          </div>
          <p className="text-xs text-muted-foreground">
            El primer aviso sale a la hora que dijiste. Las insistencias fuera de este horario pasan al día siguiente.
          </p>
        </div>

        <div className="space-y-2">
          <Label htmlFor="resumen">Resumen de la agenda del día</Label>
          <Input id="resumen" type="time" name="hora_resumen" defaultValue={prefs.hora_resumen} />
        </div>

        <Button type="submit" className="w-full" disabled={pending}>
          {pending ? "Guardando..." : "Guardar"}
        </Button>
      </form>

      <div className="space-y-2">
        <Label>Avisos en este celular</Label>
        <Button
          variant="outline"
          className="w-full"
          onClick={async () => {
            try {
              if (!("serviceWorker" in navigator)) throw new Error("este navegador no admite avisos");
              if (Notification.permission !== "granted") {
                toast.error(`El permiso de notificaciones está en "${Notification.permission}". Tocá Activar de nuevo.`);
                return;
              }
              const reg = await navigator.serviceWorker.ready;
              await reg.showNotification("📱 Prueba local", {
                body: "Este aviso lo genera el celu solo, sin internet.",
                icon: "/icons/icon-192.png",
                tag: `local-${Date.now()}`,
              });
              toast.success("Listo. Si no ves la notificación, están bloqueadas en los ajustes del celu.");
            } catch (e) {
              toast.error(`No pude mostrar la notificación: ${(e as Error).message}`);
            }
          }}
        >
          Probar notificación del celu
        </Button>
        <div className="flex gap-2">
          <Button
            variant="outline"
            className="flex-1"
            onClick={async () => {
              try {
                if (await suscribir()) toast.success("Avisos activados en este celular.");
              } catch (e) {
                toast.error(`No pude activar los avisos: ${(e as Error).message}`);
              }
            }}
          >
            Activar de nuevo
          </Button>
          <Button
            variant="outline"
            className="flex-1"
            disabled={probando}
            onClick={async () => {
              setProbando(true);
              try {
                const r = await probarAviso();
                if (r.error) toast.error(r.error);
                else toast.success("Mandé un aviso de prueba. Fijate en la barra de notificaciones.");
              } catch (e) {
                toast.error(`No pude mandar la prueba: ${(e as Error).message}`);
              } finally {
                setProbando(false);
              }
            }}
          >
            {probando ? "Mandando..." : "Probar aviso"}
          </Button>
        </div>
      </div>
    </div>
  );
}
