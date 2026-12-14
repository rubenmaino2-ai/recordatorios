"use client";

import Link from "next/link";
import { useActionState } from "react";
import { registrar } from "./actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PasswordInput } from "@/components/ui/password-input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export default function RegistroPage() {
  const [state, formAction, pending] = useActionState(registrar, null);

  return (
    <main className="flex flex-1 items-center justify-center p-6">
      <Card className="w-full max-w-sm">
        <CardHeader>
          <CardTitle>Crear cuenta</CardTitle>
          <CardDescription>Gratis. Tus recordatorios los ves solo vos.</CardDescription>
        </CardHeader>
        <CardContent>
          {state?.aviso ? (
            <div className="space-y-4">
              <p className="text-sm">{state.aviso}</p>
              <Button asChild className="w-full">
                <Link href="/login">Ir a entrar</Link>
              </Button>
            </div>
          ) : (
            <form action={formAction} className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="email">Email</Label>
                <Input id="email" name="email" type="email" autoComplete="email" required />
              </div>
              <div className="space-y-2">
                <Label htmlFor="password">Contraseña</Label>
                <PasswordInput id="password" name="password" autoComplete="new-password" minLength={8} required />
              </div>
              <div className="space-y-2">
                <Label htmlFor="repetir">Repetí la contraseña</Label>
                <PasswordInput id="repetir" name="repetir" autoComplete="new-password" minLength={8} required />
              </div>
              {state?.error && <p className="text-sm text-destructive">{state.error}</p>}
              <Button type="submit" className="w-full" disabled={pending}>
                {pending ? "Creando..." : "Crear cuenta"}
              </Button>
              <p className="text-center text-sm text-muted-foreground">
                ¿Ya tenés cuenta? <Link href="/login" className="underline">Entrá</Link>
              </p>
            </form>
          )}
        </CardContent>
      </Card>
    </main>
  );
}
