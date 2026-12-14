"use client";

import { useActionState, useState } from "react";
import { empezarSinCuenta, login } from "./actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PasswordInput } from "@/components/ui/password-input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export default function LoginPage() {
  const [state, formAction, pending] = useActionState(login, null);
  const [libre, accionLibre, entrandoLibre] = useActionState(empezarSinCuenta, null);
  const [conMail, setConMail] = useState(false);

  return (
    <main className="flex flex-1 items-center justify-center p-6">
      <Card className="w-full max-w-sm">
        <CardHeader>
          <CardTitle>Recordatorios</CardTitle>
          <CardDescription>Dictale lo que tenés que hacer y te lo recuerda hasta que lo hagas.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <form action={accionLibre} className="space-y-2">
            <Button type="submit" className="w-full" disabled={entrandoLibre}>
              {entrandoLibre ? "Entrando..." : "Empezar"}
            </Button>
            <p className="text-center text-xs text-muted-foreground">
              Sin cuenta. Después, si querés, la guardás con tu mail desde Ajustes.
            </p>
            {libre?.error && <p className="text-sm text-destructive">{libre.error}</p>}
          </form>

          {!conMail ? (
            <Button variant="ghost" className="w-full" onClick={() => setConMail(true)}>
              Ya tengo cuenta
            </Button>
          ) : (
            <form action={formAction} className="space-y-4 border-t pt-4">
              <div className="space-y-2">
                <Label htmlFor="email">Email</Label>
                <Input id="email" name="email" type="email" autoComplete="email" required />
              </div>
              <div className="space-y-2">
                <Label htmlFor="password">Contraseña</Label>
                <PasswordInput id="password" name="password" autoComplete="current-password" required />
              </div>
              {state?.error && <p className="text-sm text-destructive">{state.error}</p>}
              <Button type="submit" variant="outline" className="w-full" disabled={pending}>
                {pending ? "Ingresando..." : "Ingresar"}
              </Button>
            </form>
          )}
        </CardContent>
      </Card>
    </main>
  );
}
