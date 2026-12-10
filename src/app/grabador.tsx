"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { Keyboard, Loader2, Mic, RotateCcw, Square, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { cuandoAmigable, fechaHoraLocal, isoDesdeInputLocal } from "@/lib/fechas";
import { crearRecordatorios } from "./acciones";

type Item = { titulo: string; cuando: string /* datetime-local, hora AR */; hora_supuesta: boolean };
type Estado = "listo" | "grabando" | "procesando" | "confirmar" | "escribiendo";

const MAX_SEGUNDOS = 120;

export function Grabador({ autoIniciar = false }: { autoIniciar?: boolean }) {
  const [estado, setEstado] = useState<Estado>("listo");
  const [segundos, setSegundos] = useState(0);
  const [nivel, setNivel] = useState(0);
  const [items, setItems] = useState<Item[]>([]);
  const [transcripcion, setTranscripcion] = useState<string | null>(null);
  const [texto, setTexto] = useState("");
  const [guardando, startGuardar] = useTransition();

  const recorder = useRef<MediaRecorder | null>(null);
  const trozos = useRef<Blob[]>([]);
  const stream = useRef<MediaStream | null>(null);
  const reloj = useRef<ReturnType<typeof setInterval> | null>(null);
  const animacion = useRef<number | null>(null);

  useEffect(() => {
    if (autoIniciar) void empezar();
    return () => limpiar();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function limpiar() {
    if (reloj.current) clearInterval(reloj.current);
    if (animacion.current) cancelAnimationFrame(animacion.current);
    stream.current?.getTracks().forEach((t) => t.stop());
    stream.current = null;
    setNivel(0);
  }

  async function empezar() {
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      toast.error("Este navegador no puede grabar audio. Usá Escribir.");
      return;
    }
    try {
      const s = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
      stream.current = s;
      const tipo = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg"].find((t) => MediaRecorder.isTypeSupported(t));
      const r = new MediaRecorder(s, tipo ? { mimeType: tipo } : undefined);
      trozos.current = [];
      r.ondataavailable = (e) => e.data.size && trozos.current.push(e.data);
      r.onstop = () => {
        const blob = new Blob(trozos.current, { type: r.mimeType || "audio/webm" });
        limpiar();
        void enviar(blob);
      };
      r.start(250);
      recorder.current = r;
      setSegundos(0);
      setEstado("grabando");
      navigator.vibrate?.(40);

      reloj.current = setInterval(() => {
        setSegundos((x) => {
          if (x + 1 >= MAX_SEGUNDOS) detener();
          return x + 1;
        });
      }, 1000);

      // Medidor de volumen, para ver que está escuchando.
      const ctx = new AudioContext();
      const analizador = ctx.createAnalyser();
      analizador.fftSize = 256;
      ctx.createMediaStreamSource(s).connect(analizador);
      const datos = new Uint8Array(analizador.frequencyBinCount);
      const medir = () => {
        analizador.getByteTimeDomainData(datos);
        let max = 0;
        for (const v of datos) max = Math.max(max, Math.abs(v - 128));
        setNivel(Math.min(1, max / 64));
        animacion.current = requestAnimationFrame(medir);
      };
      medir();
    } catch {
      toast.error("No tengo permiso para usar el micrófono. Habilitalo en los permisos del navegador.");
      limpiar();
      setEstado("listo");
    }
  }

  function detener() {
    if (recorder.current && recorder.current.state !== "inactive") {
      recorder.current.stop();
      navigator.vibrate?.(40);
    }
  }

  function cancelarGrabacion() {
    if (recorder.current) {
      recorder.current.onstop = null;
      if (recorder.current.state !== "inactive") recorder.current.stop();
    }
    limpiar();
    setEstado("listo");
  }

  async function enviar(audio: Blob | null, textoEscrito?: string) {
    setEstado("procesando");
    try {
      const form = new FormData();
      if (audio) form.append("audio", audio, "audio");
      if (textoEscrito) form.append("texto", textoEscrito);
      const res = await fetch("/api/voz", { method: "POST", body: form });
      const datos = await res.json();
      if (!res.ok) throw new Error(datos.error || "No pude procesar el audio.");

      setTranscripcion(datos.transcripcion ?? null);
      const lista: Item[] = (datos.recordatorios ?? []).map(
        (r: { titulo: string; avisar_at: string; hora_supuesta: boolean }) => ({
          titulo: r.titulo,
          cuando: fechaHoraLocal(r.avisar_at),
          hora_supuesta: r.hora_supuesta,
        })
      );
      if (!lista.length) {
        toast.message(datos.aclaracion || "No entendí qué recordarte.", {
          description: datos.transcripcion ? `Escuché: "${datos.transcripcion}"` : undefined,
        });
        setEstado("listo");
        return;
      }
      setItems(lista);
      setEstado("confirmar");
    } catch (e) {
      toast.error((e as Error).message);
      setEstado("listo");
    }
  }

  function guardar() {
    const datos = items.map((i) => ({ titulo: i.titulo.trim(), avisar_at: isoDesdeInputLocal(i.cuando) }));
    if (datos.some((d) => !d.titulo || !d.avisar_at)) {
      toast.error("Revisá que cada recordatorio tenga texto, día y hora.");
      return;
    }
    startGuardar(async () => {
      const r = await crearRecordatorios(datos as { titulo: string; avisar_at: string }[], transcripcion);
      if (r.error) {
        toast.error(r.error);
        return;
      }
      toast.success(datos.length === 1 ? "Anotado. Te aviso." : `Anoté ${datos.length} recordatorios.`);
      setItems([]);
      setTranscripcion(null);
      setTexto("");
      setEstado("listo");
    });
  }

  if (estado === "confirmar") {
    return (
      <section className="corner-bracket space-y-4 rounded-xl border bg-card p-4">
        <div className="flex items-center justify-between">
          <h2 className="font-medium">{items.length === 1 ? "¿Lo anoto así?" : `¿Anoto estos ${items.length}?`}</h2>
          <button className="text-muted-foreground" aria-label="Descartar" onClick={() => setEstado("listo")}>
            <X className="size-5" />
          </button>
        </div>
        {transcripcion && <p className="text-sm italic text-muted-foreground">&ldquo;{transcripcion}&rdquo;</p>}
        <ul className="space-y-3">
          {items.map((it, i) => (
            <li key={i} className="space-y-2 rounded-lg border bg-background/40 p-3">
              <Input
                value={it.titulo}
                onChange={(e) => setItems((l) => l.map((x, j) => (j === i ? { ...x, titulo: e.target.value } : x)))}
              />
              <div className="flex items-center gap-2">
                <Input
                  type="datetime-local"
                  value={it.cuando}
                  onChange={(e) =>
                    setItems((l) => l.map((x, j) => (j === i ? { ...x, cuando: e.target.value, hora_supuesta: false } : x)))
                  }
                  className="flex-1"
                />
                {items.length > 1 && (
                  <button
                    className="text-muted-foreground"
                    aria-label="Quitar"
                    onClick={() => setItems((l) => l.filter((_, j) => j !== i))}
                  >
                    <X className="size-4" />
                  </button>
                )}
              </div>
              <p className="text-xs text-muted-foreground">
                Te aviso {isoDesdeInputLocal(it.cuando) ? cuandoAmigable(isoDesdeInputLocal(it.cuando)!) : "—"}
                {it.hora_supuesta && " (no dijiste hora, puse la de la mañana)"}
              </p>
            </li>
          ))}
        </ul>
        <div className="flex gap-2">
          <Button variant="outline" onClick={() => void empezar()} disabled={guardando}>
            <RotateCcw className="size-4" /> Repetir
          </Button>
          <Button className="flex-1" onClick={guardar} disabled={guardando}>
            {guardando ? "Guardando..." : "Anotar"}
          </Button>
        </div>
      </section>
    );
  }

  if (estado === "escribiendo") {
    return (
      <section className="space-y-3 rounded-xl border bg-card p-4">
        <Textarea
          autoFocus
          rows={3}
          placeholder="Ej: mañana a las 10 llamar al proveedor de alambre"
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
        />
        <div className="flex gap-2">
          <Button variant="outline" onClick={() => setEstado("listo")}>
            Cancelar
          </Button>
          <Button className="flex-1" disabled={!texto.trim()} onClick={() => void enviar(null, texto.trim())}>
            Listo
          </Button>
        </div>
      </section>
    );
  }

  const grabando = estado === "grabando";
  const procesando = estado === "procesando";

  return (
    <section className="flex flex-col items-center gap-3 py-2">
      <button
        type="button"
        onClick={() => (grabando ? detener() : void empezar())}
        disabled={procesando}
        aria-label={grabando ? "Terminar de grabar" : "Grabar recordatorio"}
        className={cn(
          "relative flex size-36 items-center justify-center rounded-full border-2 transition-all",
          grabando
            ? "border-destructive bg-destructive/15 text-destructive"
            : "border-primary bg-primary/10 text-primary shadow-[0_0_40px_var(--hud-cyan-glow)] active:scale-95",
          procesando && "opacity-60"
        )}
        style={grabando ? { boxShadow: `0 0 ${20 + nivel * 60}px rgb(255 77 109 / ${0.3 + nivel * 0.5})` } : undefined}
      >
        {procesando ? (
          <Loader2 className="size-14 animate-spin" />
        ) : grabando ? (
          <Square className="size-12 fill-current" />
        ) : (
          <Mic className="size-16" />
        )}
      </button>

      <p className="h-5 text-sm text-muted-foreground">
        {procesando
          ? "Entendiendo..."
          : grabando
            ? `Te escucho... ${Math.floor(segundos / 60)}:${String(segundos % 60).padStart(2, "0")} · tocá para terminar`
            : "Tocá y decime qué y cuándo"}
      </p>

      {grabando ? (
        <Button variant="ghost" size="sm" onClick={cancelarGrabacion}>
          Cancelar
        </Button>
      ) : (
        !procesando && (
          <Button variant="ghost" size="sm" onClick={() => setEstado("escribiendo")}>
            <Keyboard className="size-4" /> Escribir
          </Button>
        )
      )}
    </section>
  );
}
