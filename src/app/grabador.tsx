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
import { puenteNativo } from "@/lib/nativo";

type Item = { titulo: string; cuando: string /* datetime-local, hora AR */; hora_supuesta: boolean };
type Estado = "listo" | "grabando" | "procesando" | "confirmar" | "escribiendo";

const MAX_SEGUNDOS = 120;

// Reconocimiento de voz del propio navegador (Chrome en Android): gratis y
// sin mandar el audio a ningún servicio nuestro.
type Reconocedor = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  start: () => void;
  stop: () => void;
  abort: () => void;
  onresult: ((e: { resultIndex: number; results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
};

function crearReconocedor(): Reconocedor | null {
  const w = window as unknown as { SpeechRecognition?: new () => Reconocedor; webkitSpeechRecognition?: new () => Reconocedor };
  const C = w.SpeechRecognition ?? w.webkitSpeechRecognition;
  return C ? new C() : null;
}

export function Grabador({ autoIniciar = false }: { autoIniciar?: boolean }) {
  const [estado, setEstado] = useState<Estado>("listo");
  const [segundos, setSegundos] = useState(0);
  const [enVivo, setEnVivo] = useState("");
  const [items, setItems] = useState<Item[]>([]);
  const [transcripcion, setTranscripcion] = useState<string | null>(null);
  const [texto, setTexto] = useState("");
  const [guardando, startGuardar] = useTransition();

  const reconocedor = useRef<Reconocedor | null>(null);
  const finales = useRef("");
  const parcial = useRef("");
  const cancelado = useRef(false);
  const reloj = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    if (autoIniciar) empezar();
    return () => {
      cancelado.current = true;
      reconocedor.current?.abort();
      if (reloj.current) clearInterval(reloj.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** En la app Android: reconocimiento de voz nativo (anda mejor que el del WebView). */
  function empezarNativo(): boolean {
    const puente = puenteNativo();
    if (!puente) return false;
    cancelado.current = false;
    setEnVivo("");
    window.__vozNativa = (e) => {
      if (e.tipo === "parcial") {
        setEnVivo(e.texto);
        return;
      }
      if (reloj.current) clearInterval(reloj.current);
      if (cancelado.current) return;
      if (e.tipo === "error") {
        toast.message(e.texto || "No escuché nada. Tocá el micrófono y hablá.");
        setEstado("listo");
        return;
      }
      if (!e.texto.trim()) {
        toast.message("No escuché nada. Tocá el micrófono y hablá.");
        setEstado("listo");
        return;
      }
      void enviar(e.texto.trim());
    };
    puente.escuchar();
    setSegundos(0);
    setEstado("grabando");
    reloj.current = setInterval(() => {
      setSegundos((x) => {
        if (x + 1 >= MAX_SEGUNDOS) detener();
        return x + 1;
      });
    }, 1000);
    return true;
  }

  function empezar() {
    if (empezarNativo()) return;
    const r = crearReconocedor();
    if (!r) {
      toast.error("Este navegador no reconoce voz. Abrí la app desde Chrome o usá Escribir.");
      setEstado("escribiendo");
      return;
    }
    r.lang = "es-AR";
    r.continuous = true;
    r.interimResults = true;
    finales.current = "";
    parcial.current = "";
    cancelado.current = false;
    setEnVivo("");

    r.onresult = (e) => {
      let interino = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const res = e.results[i];
        if (res.isFinal) finales.current += res[0].transcript + " ";
        else interino += res[0].transcript;
      }
      parcial.current = interino;
      setEnVivo((finales.current + interino).trim());
    };
    r.onerror = (e) => {
      if (e.error === "not-allowed" || e.error === "service-not-allowed") {
        toast.error("No tengo permiso para usar el micrófono. Habilitalo en los permisos del navegador.");
      } else if (e.error === "network") {
        toast.error("Sin conexión para reconocer la voz. Usá Escribir.");
      }
    };
    r.onend = () => {
      if (reloj.current) clearInterval(reloj.current);
      reconocedor.current = null;
      const dicho = (finales.current + parcial.current).trim();
      if (cancelado.current) return;
      if (!dicho) {
        toast.message("No escuché nada. Tocá el micrófono y hablá.");
        setEstado("listo");
        return;
      }
      void enviar(dicho);
    };

    try {
      r.start();
    } catch {
      toast.error("No pude empezar a escuchar. Probá de nuevo.");
      return;
    }
    reconocedor.current = r;
    setSegundos(0);
    setEstado("grabando");
    navigator.vibrate?.(40);
    reloj.current = setInterval(() => {
      setSegundos((x) => {
        if (x + 1 >= MAX_SEGUNDOS) detener();
        return x + 1;
      });
    }, 1000);
  }

  function detener() {
    puenteNativo()?.detener();
    reconocedor.current?.stop();
    navigator.vibrate?.(40);
  }

  function cancelarGrabacion() {
    cancelado.current = true;
    puenteNativo()?.detener();
    reconocedor.current?.abort();
    if (reloj.current) clearInterval(reloj.current);
    setEstado("listo");
  }

  async function enviar(dicho: string) {
    setEstado("procesando");
    try {
      const res = await fetch("/api/voz", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ texto: dicho }),
        // Nunca más de 25 s de "Entendiendo...": después queda para anotar a mano.
        signal: AbortSignal.timeout(25_000),
      }).catch((e: Error) => {
        throw new Error(e.name === "TimeoutError" ? "Gemini tardó demasiado en responder." : "Sin conexión con el servidor.");
      });
      const datos = await res.json();
      if (!res.ok) throw new Error(datos.error || "No pude entenderlo.");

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
      // Si no se pudo interpretar (por ejemplo Gemini saturado), no se pierde
      // lo dicho: queda para anotarlo a mano, con la hora para corregir.
      toast.error((e as Error).message, { description: "Lo dejé para que pongas vos el día y la hora." });
      const enUnaHora = new Date(Date.now() + 60 * 60_000);
      enUnaHora.setMinutes(0, 0, 0);
      setTranscripcion(dicho);
      setItems([{ titulo: dicho, cuando: fechaHoraLocal(enUnaHora), hora_supuesta: false }]);
      setEstado("confirmar");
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
          <Button variant="outline" onClick={() => empezar()} disabled={guardando}>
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
          <Button className="flex-1" disabled={!texto.trim()} onClick={() => void enviar(texto.trim())}>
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
        onClick={() => (grabando ? detener() : empezar())}
        disabled={procesando}
        aria-label={grabando ? "Terminar de grabar" : "Grabar recordatorio"}
        className={cn(
          "relative flex size-36 items-center justify-center rounded-full border-2 transition-all",
          grabando
            ? "animate-pulse border-destructive bg-destructive/15 text-destructive shadow-[0_0_40px_rgb(255_77_109/45%)]"
            : "border-primary bg-primary/10 text-primary shadow-[0_0_40px_var(--hud-cyan-glow)] active:scale-95",
          procesando && "opacity-60"
        )}
      >
        {procesando ? (
          <Loader2 className="size-14 animate-spin" />
        ) : grabando ? (
          <Square className="size-12 fill-current" />
        ) : (
          <Mic className="size-16" />
        )}
      </button>

      {grabando && enVivo && <p className="max-w-full px-2 text-center text-sm italic">&ldquo;{enVivo}&rdquo;</p>}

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
