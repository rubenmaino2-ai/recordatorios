import webpush from "web-push";

/**
 * Notificaciones push (Web Push con claves VAPID). Las claves se generan una
 * sola vez con `npx web-push generate-vapid-keys` y van en Vercel:
 *   NEXT_PUBLIC_VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT (mailto:...)
 */
let configurado = false;

/** Último error de envío, para mostrarlo en "Probar aviso". */
export let ultimoError = "";

function configurar() {
  if (configurado) return;
  // Limpia comillas, acentos graves o espacios que se cuelan al copiar y pegar.
  const limpiar = (v?: string) => v?.trim().replace(/^[`'"]+|[`'"]+$/g, "").trim();
  const publica = limpiar(process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY);
  const privada = limpiar(process.env.VAPID_PRIVATE_KEY);
  if (!publica || !privada) throw new Error("Faltan las claves VAPID en las variables de entorno.");
  webpush.setVapidDetails(limpiar(process.env.VAPID_SUBJECT) || "mailto:avisos@resortesnv.com.ar", publica, privada);
  configurado = true;
}

export type Suscripcion = { endpoint: string; p256dh: string; auth: string };

export type MensajePush = {
  titulo: string;
  cuerpo: string;
  /** Agrupa: un aviso nuevo de la misma tarea reemplaza al anterior en la barra. */
  tag?: string;
  url?: string;
  idTarea?: string;
  /** Texto de la tarea solo, para leerlo en voz alta. */
  tituloTarea?: string;
  /** Botones "Ya lo hice" / "En 1 hora". */
  acciones?: boolean;
};

/** Devuelve "vencida" si el navegador dio de baja la suscripción (hay que borrarla). */
export async function enviarPush(s: Suscripcion, m: MensajePush): Promise<"ok" | "vencida" | "error"> {
  try {
    configurar();
    await webpush.sendNotification(
      { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
      JSON.stringify(m),
      { TTL: 60 * 60 * 12, urgency: "high", timeout: 10_000 }
    );
    return "ok";
  } catch (e) {
    const status = (e as { statusCode?: number }).statusCode;
    ultimoError = `${status ?? ""} ${(e as Error).message}`.trim();
    if (status === 404 || status === 410) return "vencida";
    console.error("[push]", status, (e as Error).message);
    return "error";
  }
}
