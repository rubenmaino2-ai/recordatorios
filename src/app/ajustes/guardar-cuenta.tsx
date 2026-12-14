"use client";

import { useActionState, useState } from "react";
import { guardarConMail, ponerClave } from "../acciones";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PasswordInput } from "@/components/ui/password-input";
import { Label } from "@/components/ui/label";

/**
 * Para quien entró libre: guardar la cuenta con mail (paso 1, link al mail) y
 * contraseña (paso 2), así no pierde sus tareas si cambia de celu.
 */
export function GuardarCuenta({
  anonimo,
  mailPendiente,
  faltaClave,
}: {
  anonimo: boolean;
  mailPendiente: string | null;
  faltaClave: boolean;
}) {
  const [mail, accionMail, mandando] = useActionState(guardarConMail, null);
  const [clave, accionClave, guardando] = useActionState(ponerClave, null);
  const [cambiar, setCambiar] = useState(false);

  if (!anonimo && !faltaClave) return null;
  if (clave?.ok)
    return (
      <section className="rounded-xl border bg-card p-4 text-sm">
        Listo, tu cuenta quedó guardada. Desde otro celu entrás con tu mail y esta contraseña.
      </section>
    );

  // Paso 2: mail confirmado, falta la contraseña.
  if (!anonimo && faltaClave)
    return (
      <section className="space-y-3 rounded-xl border border-primary/50 bg-card p-4">
        <h2 className="font-medium">Ponele una contraseña</h2>
        <p className="text-sm text-muted-foreground">Tu mail ya está confirmado. Con esto entrás desde otro celu.</p>
        <form action={accionClave} className="space-y-3">
          <div className="space-y-2">
            <Label htmlFor="password">Contraseña</Label>
            <PasswordInput id="password" name="password" autoComplete="new-password" minLength={8} required />
          </div>
          <div className="space-y-2">
            <Label htmlFor="repetir">Repetila</Label>
            <PasswordInput id="repetir" name="repetir" autoComplete="new-password" minLength={8} required />
          </div>
          {clave?.error && <p className="text-sm text-destructive">{clave.error}</p>}
          <Button type="submit" className="w-full" disabled={guardando}>
            {guardando ? "Guardando..." : "Guardar contraseña"}
          </Button>
        </form>
      </section>
    );

  // Paso 1 hecho: esperando que toque el link.
  const esperando = (mail?.ok || mailPendiente) && !cambiar;
  return (
    <section className="space-y-3 rounded-xl border border-primary/50 bg-card p-4">
      <h2 className="font-medium">Guardá tu cuenta</h2>
      {esperando ? (
        <>
          <p className="text-sm text-muted-foreground">
            Te mandamos un mail{mailPendiente ? ` a ${mailPendiente}` : ""}. Tocá el link y después volvé acá.
          </p>
          <div className="flex gap-2">
            <Button className="flex-1" onClick={() => location.reload()}>
              Ya lo toqué
            </Button>
            <Button variant="outline" className="flex-1" onClick={() => setCambiar(true)}>
              Cambiar mail
            </Button>
          </div>
        </>
      ) : (
        <>
          <p className="text-sm text-muted-foreground">
            Entraste sin cuenta: tus tareas están solo en este celu. Si ponés tu mail, no las perdés al cambiar de
            celu o desinstalar la app.
          </p>
          <form action={(f) => { setCambiar(false); accionMail(f); }} className="space-y-3">
            <div className="space-y-2">
              <Label htmlFor="email">Tu mail</Label>
              <Input id="email" name="email" type="email" autoComplete="email" required />
            </div>
            {mail?.error && <p className="text-sm text-destructive">{mail.error}</p>}
            <Button type="submit" className="w-full" disabled={mandando}>
              {mandando ? "Mandando..." : "Mandarme el link"}
            </Button>
          </form>
        </>
      )}
    </section>
  );
}
