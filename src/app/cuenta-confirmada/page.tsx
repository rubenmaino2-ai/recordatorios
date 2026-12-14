export default async function CuentaConfirmada({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  return (
    <main className="flex flex-1 items-center justify-center p-6">
      <div className="w-full max-w-sm space-y-3 rounded-xl border bg-card p-6 text-center">
        {error ? (
          <>
            <h1 className="text-lg font-semibold">El link no sirvió</h1>
            <p className="text-sm text-muted-foreground">
              Puede haber vencido o ya estar usado. Volvé a la app, entrá en Ajustes y pedí el mail de nuevo.
            </p>
          </>
        ) : (
          <>
            <h1 className="text-lg font-semibold">Mail confirmado</h1>
            <p className="text-sm text-muted-foreground">
              Volvé a la app de Recordatorios, entrá en Ajustes y ponele una contraseña a tu cuenta.
            </p>
          </>
        )}
      </div>
    </main>
  );
}
