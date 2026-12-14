"use client";

import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { AlarmClock, Check, Clock, Trash2, Volume2, VolumeX } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { borrarRecordatorio, marcarHecha, posponer } from "./acciones";

type Activa = { id: string; titulo: string };

/**
 * Pantalla de alarma: suena (pitidos) y lee la tarea en voz alta, una y otra
 * vez, hasta que se toque "Ya lo hice", "En 1 hora" o "Silenciar".
 *
 * Se abre sola al tocar la notificación (?alarma=1) o si llega un aviso con
 * la app abierta. Android no deja que una notificación web lea en voz alta
 * sola: la voz suena cuando la app está en pantalla.
 */
export function Alarma({ inicial }: { inicial: Activa | null }) {
  const [activa, setActiva] = useState<Activa | null>(inicial);
  const [bloqueado, setBloqueado] = useState(false);
  const [pending, start] = useTransition();
  const router = useRouter();

  const ctx = useRef<AudioContext | null>(null);
  const ciclo = useRef<ReturnType<typeof setTimeout> | null>(null);
  const sonando = useRef(false);

  const callar = useCallback(() => {
    sonando.current = false;
    if (ciclo.current) clearTimeout(ciclo.current);
    window.speechSynthesis?.cancel();
    void ctx.current?.close().catch(() => {});
    ctx.current = null;
    navigator.vibrate?.(0);
  }, []);

  const pitidos = useCallback(async () => {
    const c = ctx.current ?? new AudioContext();
    ctx.current = c;
    if (c.state === "suspended") await c.resume().catch(() => {});
    if (c.state !== "running") throw new Error("bloqueado");
    // Tres pitidos dobles, tipo despertador.
    const t0 = c.currentTime;
    for (let i = 0; i < 3; i++) {
      for (let j = 0; j < 2; j++) {
        const t = t0 + i * 0.7 + j * 0.18;
        const o = c.createOscillator();
        const g = c.createGain();
        o.type = "square";
        o.frequency.value = 1046;
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(0.35, t + 0.01);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.14);
        o.connect(g).connect(c.destination);
        o.start(t);
        o.stop(t + 0.15);
      }
    }
    await new Promise((r) => setTimeout(r, 2200));
  }, []);

  const pregunta = useCallback(
    () =>
      new Promise<void>((resolve) => {
        const audio = new Audio("/audio/pregunta.mp3");
        audio.onended = () => resolve();
        audio.onerror = () => resolve();
        audio.play().catch(() => resolve());
        setTimeout(resolve, 5_000);
      }),
    []
  );

  const hablar = useCallback((texto: string) => {
    return new Promise<void>((resolve) => {
      const s = window.speechSynthesis;
      if (!s) return resolve();
      s.cancel();
      const u = new SpeechSynthesisUtterance(texto);
      u.lang = "es-AR";
      const voz = s.getVoices().find((v) => v.lang?.toLowerCase().startsWith("es"));
      if (voz) u.voice = voz;
      u.rate = 0.95;
      u.onend = () => resolve();
      u.onerror = () => resolve();
      s.speak(u);
      setTimeout(resolve, 12_000); // por si el navegador nunca avisa que terminó
    });
  }, []);

  const sonar = useCallback(
    async (a: Activa) => {
      callar();
      sonando.current = true;
      let vuelta = 0;
      const repetir = async () => {
        if (!sonando.current) return;
        try {
          navigator.vibrate?.([600, 250, 600]);
          await pitidos();
          if (!sonando.current) return;
          await hablar(vuelta === 0 ? `Recordatorio: ${a.titulo}.` : `${a.titulo}.`);
          // La pregunta, desde un audio grabado con entonación de pregunta.
          if (vuelta > 0 && sonando.current) await pregunta();
        } catch {
          // El navegador no dejó sonar sin un toque: se pide "Tocá para escuchar".
          sonando.current = false;
          setBloqueado(true);
          return;
        }
        vuelta++;
        // Repite durante unos 3 minutos y después queda en silencio en pantalla.
        if (sonando.current && vuelta < 20) ciclo.current = setTimeout(repetir, 4000);
      };
      void repetir();
    },
    [callar, hablar, pitidos, pregunta]
  );

  // Aviso que llega con la app abierta (lo manda el service worker).
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    const alMensaje = (e: MessageEvent) => {
      if (e.data?.tipo === "alarma" && e.data.idTarea) {
        setActiva({ id: e.data.idTarea, titulo: e.data.titulo || "Recordatorio" });
        router.refresh();
      }
    };
    navigator.serviceWorker.addEventListener("message", alMensaje);
    return () => navigator.serviceWorker.removeEventListener("message", alMensaje);
  }, [router]);

  useEffect(() => {
    if (activa) void sonar(activa);
    return () => callar();
  }, [activa, sonar, callar]);

  function cerrar() {
    callar();
    setActiva(null);
    // Saca ?alarma=1 de la dirección para que no vuelva a sonar al recargar.
    const url = new URL(window.location.href);
    url.searchParams.delete("alarma");
    window.history.replaceState(null, "", url.toString());
  }

  function accion(fn: () => Promise<{ error?: string }>, ok: string) {
    callar();
    start(async () => {
      const r = await fn();
      if (r.error) toast.error(r.error);
      else toast.success(ok);
      cerrar();
    });
  }

  if (!activa) return null;

  return (
    <div className="fixed inset-0 z-50 flex flex-col items-center justify-center gap-8 bg-hud-bg/95 p-6 text-center backdrop-blur">
      <AlarmClock className="size-20 animate-pulse text-primary" />
      <div className="space-y-2">
        <p className="text-sm uppercase tracking-widest text-muted-foreground">Recordatorio</p>
        <p className="text-2xl font-semibold leading-snug">{activa.titulo}</p>
      </div>

      {bloqueado && (
        <Button size="lg" variant="outline" onClick={() => {
            setBloqueado(false);
            void sonar(activa);
          }}>
          <Volume2 className="size-5" /> Tocá para escuchar
        </Button>
      )}

      <div className="flex w-full max-w-xs flex-col gap-3">
        <Button size="lg" className="h-14 text-lg" disabled={pending} onClick={() => accion(() => marcarHecha(activa.id, true), "¡Bien! Hecho.")}>
          <Check className="size-6" /> Ya lo hice
        </Button>
        <Button size="lg" variant="outline" className="h-12" disabled={pending} onClick={() => accion(() => posponer(activa.id, 60), "Te aviso en 1 hora")}>
          <Clock className="size-5" /> En 1 hora
        </Button>
        <Button
          variant="outline"
          className="h-12 text-destructive"
          disabled={pending}
          onClick={() => accion(() => borrarRecordatorio(activa.id), "Descartado")}
        >
          <Trash2 className="size-5" /> Descartar
        </Button>
        <Button variant="ghost" disabled={pending} onClick={cerrar}>
          <VolumeX className="size-4" /> Silenciar
        </Button>
      </div>
    </div>
  );
}
