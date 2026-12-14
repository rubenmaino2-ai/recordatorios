"use client";

import { useEffect, useState } from "react";
import { Bell, Download } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { guardarSuscripcion } from "./acciones";

function claveVapid(base64: string) {
  const relleno = "=".repeat((4 - (base64.length % 4)) % 4);
  const b = (base64 + relleno).replace(/-/g, "+").replace(/_/g, "/");
  const crudo = atob(b);
  const salida = new Uint8Array(crudo.length);
  for (let i = 0; i < crudo.length; i++) salida[i] = crudo.charCodeAt(i);
  return salida;
}

type PromptInstalar = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };

export async function suscribir(): Promise<boolean> {
  const publica = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim().replace(/^[`'"]+|[`'"]+$/g, "");
  if (!publica) {
    toast.error("Falta configurar las claves de avisos (VAPID).");
    return false;
  }
  const permiso = await Notification.requestPermission();
  if (permiso !== "granted") {
    toast.error("Sin permiso de notificaciones no te puedo avisar. Habilitalo en los ajustes del navegador.");
    return false;
  }
  const reg = await navigator.serviceWorker.ready;
  const sub =
    (await reg.pushManager.getSubscription()) ??
    (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: claveVapid(publica) }));
  const json = sub.toJSON();
  const r = await guardarSuscripcion({
    endpoint: sub.endpoint,
    p256dh: json.keys?.p256dh ?? "",
    auth: json.keys?.auth ?? "",
    dispositivo: navigator.userAgent,
  });
  if (r.error) {
    toast.error(r.error);
    return false;
  }
  return true;
}

export function ActivarAvisos() {
  const [estado, setEstado] = useState<"cargando" | "activo" | "inactivo" | "no-soportado">(() =>
    typeof window !== "undefined" && window.NativoRecordatorios
      ? "activo"
      : typeof window !== "undefined" &&
          !("serviceWorker" in navigator && "PushManager" in window && "Notification" in window)
        ? "no-soportado"
        : "cargando"
  );
  const [instalar, setInstalar] = useState<PromptInstalar | null>(null);
  const [ocupado, setOcupado] = useState(false);

  useEffect(() => {
    // En la app Android las alarmas son nativas: no hace falta Web Push.
    if (window.NativoRecordatorios) return;
    if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) return;
    navigator.serviceWorker
      .register("/sw.js", { scope: "/", updateViaCache: "none" })
      .then(async (reg) => {
        const sub = await reg.pushManager.getSubscription();
        if (sub && Notification.permission === "granted") {
          setEstado("activo");
          // Re-guarda por si cambió de usuario o se borró en la base.
          const json = sub.toJSON();
          void guardarSuscripcion({
            endpoint: sub.endpoint,
            p256dh: json.keys?.p256dh ?? "",
            auth: json.keys?.auth ?? "",
            dispositivo: navigator.userAgent,
          });
        } else {
          setEstado("inactivo");
        }
      })
      .catch(() => setEstado("inactivo"));

    const alPedirInstalar = (e: Event) => {
      e.preventDefault();
      setInstalar(e as PromptInstalar);
    };
    window.addEventListener("beforeinstallprompt", alPedirInstalar);
    return () => window.removeEventListener("beforeinstallprompt", alPedirInstalar);
  }, []);

  return (
    <>
      {estado === "inactivo" && (
        <div className="flex items-center gap-3 rounded-xl border border-warning/50 bg-warning/10 p-3">
          <Bell className="size-5 shrink-0 text-warning" />
          <p className="flex-1 text-sm">Activá los avisos para que te pueda recordar las cosas.</p>
          <Button
            size="sm"
            disabled={ocupado}
            onClick={async () => {
              setOcupado(true);
              if (await suscribir()) {
                setEstado("activo");
                toast.success("Avisos activados.");
              }
              setOcupado(false);
            }}
          >
            Activar
          </Button>
        </div>
      )}
      {estado === "no-soportado" && (
        <p className="rounded-xl border border-warning/50 bg-warning/10 p-3 text-sm">
          Este navegador no admite avisos. Abrí la app desde Chrome.
        </p>
      )}
      {instalar && (
        <div className="flex items-center gap-3 rounded-xl border bg-card p-3">
          <Download className="size-5 shrink-0 text-primary" />
          <p className="flex-1 text-sm">Instalala en el celular para abrirla como una app.</p>
          <Button
            size="sm"
            variant="outline"
            onClick={async () => {
              await instalar.prompt();
              setInstalar(null);
            }}
          >
            Instalar
          </Button>
        </div>
      )}
    </>
  );
}
