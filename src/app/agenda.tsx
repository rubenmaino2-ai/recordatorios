"use client";

import { useEffect, useState, useTransition } from "react";
import { BellRing, Check, Clock, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import type { Tarea } from "@/lib/datos";
import { cuandoAmigable, diaLocal, fechaHoraLocal, hora, instanteDesdeLocal, isoDesdeInputLocal, sumarDias } from "@/lib/fechas";
import { borrarRecordatorio, editarRecordatorio, marcarHecha, posponer } from "./acciones";

type Grupo = { clave: string; titulo: string; tareas: Tarea[]; tono?: "mal" };

function agrupar(pendientes: Tarea[], ahora: Date): Grupo[] {
  const hoy = diaLocal(ahora);
  const manana = sumarDias(hoy, 1);
  const g: Record<string, Tarea[]> = { atrasadas: [], hoy: [], manana: [], despues: [] };
  for (const t of pendientes) {
    const d = diaLocal(new Date(t.avisar_at));
    if (new Date(t.avisar_at) < ahora && d < hoy) g.atrasadas.push(t);
    else if (d === hoy) g.hoy.push(t);
    else if (d === manana) g.manana.push(t);
    else if (d > hoy) g.despues.push(t);
    else g.atrasadas.push(t);
  }
  return [
    { clave: "atrasadas", titulo: "Atrasadas", tareas: g.atrasadas, tono: "mal" as const },
    { clave: "hoy", titulo: "Hoy", tareas: g.hoy },
    { clave: "manana", titulo: "Mañana", tareas: g.manana },
    { clave: "despues", titulo: "Más adelante", tareas: g.despues },
  ].filter((x) => x.tareas.length);
}

export function Agenda({
  pendientes,
  hechasHoy,
  resaltada,
}: {
  pendientes: Tarea[];
  hechasHoy: Tarea[];
  resaltada: string | null;
}) {
  const [ahora, setAhora] = useState(() => new Date());
  const [abierta, setAbierta] = useState<string | null>(resaltada);

  useEffect(() => {
    const t = setInterval(() => setAhora(new Date()), 60_000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    if (resaltada) document.getElementById(`t-${resaltada}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [resaltada]);

  const grupos = agrupar(pendientes, ahora);

  if (!grupos.length && !hechasHoy.length) {
    return (
      <p className="py-8 text-center text-sm text-muted-foreground">
        No tenés nada anotado. Tocá el micrófono y decime qué tenés que hacer.
      </p>
    );
  }

  return (
    <div className="space-y-6">
      {grupos.map((g) => (
        <section key={g.clave} className="space-y-2">
          <h2
            className={cn(
              "text-xs font-semibold uppercase tracking-wider",
              g.tono === "mal" ? "text-destructive" : "text-muted-foreground"
            )}
          >
            {g.titulo} · {g.tareas.length}
          </h2>
          <ul className="space-y-2">
            {g.tareas.map((t) => (
              <Fila
                key={t.id}
                tarea={t}
                ahora={ahora}
                abierta={abierta === t.id}
                onAbrir={() => setAbierta(abierta === t.id ? null : t.id)}
                mostrarDia={g.clave === "atrasadas" || g.clave === "despues"}
              />
            ))}
          </ul>
        </section>
      ))}

      {hechasHoy.length > 0 && (
        <section className="space-y-2">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-success">Hechas hoy · {hechasHoy.length}</h2>
          <ul className="space-y-1">
            {hechasHoy.map((t) => (
              <FilaHecha key={t.id} tarea={t} />
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

function Fila({
  tarea,
  ahora,
  abierta,
  onAbrir,
  mostrarDia,
}: {
  tarea: Tarea;
  ahora: Date;
  abierta: boolean;
  onAbrir: () => void;
  mostrarDia: boolean;
}) {
  const [pending, start] = useTransition();
  const [titulo, setTitulo] = useState(tarea.titulo);
  const [cuando, setCuando] = useState(fechaHoraLocal(tarea.avisar_at));
  const vencida = new Date(tarea.avisar_at) <= ahora;

  function correr(fn: () => Promise<{ error?: string }>, ok?: string) {
    start(async () => {
      const r = await fn();
      if (r.error) toast.error(r.error);
      else if (ok) toast.success(ok);
    });
  }

  const manana9 = instanteDesdeLocal(sumarDias(diaLocal(ahora), 1), "09:00").toISOString();

  return (
    <li
      id={`t-${tarea.id}`}
      className={cn(
        "rounded-lg border bg-card transition-opacity",
        vencida && "border-destructive/40",
        pending && "opacity-50"
      )}
    >
      <div className="flex items-start gap-3 p-3">
        <button
          aria-label="Marcar hecha"
          disabled={pending}
          onClick={() => {
            navigator.vibrate?.(30);
            correr(() => marcarHecha(tarea.id, true), "¡Bien! Hecho.");
          }}
          className={cn(
            "mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full border-2",
            vencida ? "border-destructive" : "border-primary"
          )}
        />
        <button className="min-w-0 flex-1 text-left" onClick={onAbrir}>
          <p className="leading-snug">{tarea.titulo}</p>
          <p className={cn("mt-0.5 flex items-center gap-2 text-xs", vencida ? "text-destructive" : "text-muted-foreground")}>
            <span>{mostrarDia ? cuandoAmigable(tarea.avisar_at, ahora) : hora(tarea.avisar_at)}</span>
            {tarea.avisos_enviados > 1 && (
              <span className="inline-flex items-center gap-1">
                <BellRing className="size-3" /> {tarea.avisos_enviados} avisos
              </span>
            )}
            {vencida && new Date(tarea.proximo_aviso_at) > ahora && (
              <span>· te pregunto de nuevo {hora(tarea.proximo_aviso_at)}</span>
            )}
          </p>
        </button>
      </div>

      {abierta && (
        <div className="space-y-3 border-t px-3 pt-3 pb-3">
          {tarea.transcripcion && (
            <p className="text-xs italic text-muted-foreground">&ldquo;{tarea.transcripcion}&rdquo;</p>
          )}
          <Input value={titulo} onChange={(e) => setTitulo(e.target.value)} />
          <Input type="datetime-local" value={cuando} onChange={(e) => setCuando(e.target.value)} />
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              disabled={pending || (titulo === tarea.titulo && cuando === fechaHoraLocal(tarea.avisar_at))}
              onClick={() => {
                const iso = isoDesdeInputLocal(cuando);
                if (!iso) return toast.error("Fecha inválida");
                correr(() => editarRecordatorio(tarea.id, titulo, iso), "Guardado");
              }}
            >
              Guardar
            </Button>
            <Button size="sm" variant="outline" disabled={pending} onClick={() => correr(() => posponer(tarea.id, 60), "Te aviso en 1 hora")}>
              <Clock className="size-4" /> 1 hora
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={pending}
              onClick={() => correr(() => editarRecordatorio(tarea.id, tarea.titulo, manana9), "Pasado a mañana 9:00")}
            >
              Mañana 9:00
            </Button>
            <Button
              size="sm"
              variant="ghost"
              className="ml-auto text-destructive"
              disabled={pending}
              onClick={() => {
                if (confirm("¿Borrar este recordatorio?")) correr(() => borrarRecordatorio(tarea.id), "Borrado");
              }}
            >
              <Trash2 className="size-4" />
            </Button>
          </div>
        </div>
      )}
    </li>
  );
}

function FilaHecha({ tarea }: { tarea: Tarea }) {
  const [pending, start] = useTransition();
  return (
    <li className={cn("flex items-center gap-3 px-3 py-1.5 text-sm text-muted-foreground", pending && "opacity-50")}>
      <button
        aria-label="Desmarcar"
        disabled={pending}
        onClick={() =>
          start(async () => {
            const r = await marcarHecha(tarea.id, false);
            if (r.error) toast.error(r.error);
          })
        }
        className="flex size-5 shrink-0 items-center justify-center rounded-full bg-success text-success-foreground"
      >
        <Check className="size-3.5" />
      </button>
      <span className="line-through">{tarea.titulo}</span>
    </li>
  );
}
