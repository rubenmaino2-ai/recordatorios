// Todo se muestra y se interpreta en hora de Argentina (UTC-3, sin horario
// de verano), sin importar dónde corra el servidor (Vercel corre en UTC).

export const ZONA = "America/Argentina/Buenos_Aires";
const LOCALE = "es-AR";

function partes(fecha: Date) {
  const p = new Intl.DateTimeFormat("en-CA", {
    timeZone: ZONA,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    weekday: "long",
  }).formatToParts(fecha);
  const v = (t: string) => p.find((x) => x.type === t)?.value ?? "";
  return { anio: v("year"), mes: v("month"), dia: v("day"), hora: v("hour"), minuto: v("minute") };
}

/** "2026-12-10" del día de Argentina. */
export function diaLocal(fecha: Date = new Date()): string {
  const { anio, mes, dia } = partes(fecha);
  return `${anio}-${mes}-${dia}`;
}

/** "2026-12-10T17:05" (para <input type="datetime-local">), en hora de Argentina. */
export function fechaHoraLocal(fecha: Date | string): string {
  const { anio, mes, dia, hora, minuto } = partes(new Date(fecha));
  return `${anio}-${mes}-${dia}T${hora}:${minuto}`;
}

/** Fecha y hora de Argentina ("2026-12-10" + "17:05") -> instante real. */
export function instanteDesdeLocal(dia: string, hora: string): Date {
  return new Date(`${dia}T${hora.length === 5 ? hora + ":00" : hora}-03:00`);
}

/** "2026-12-10T17:05" (hora de Argentina) -> ISO. */
export function isoDesdeInputLocal(valor: string): string | null {
  const m = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})/.exec(valor);
  if (!m) return null;
  const d = instanteDesdeLocal(m[1], m[2]);
  return isNaN(d.getTime()) ? null : d.toISOString();
}

/** Suma días a un "aaaa-mm-dd". */
export function sumarDias(dia: string, n: number): string {
  const d = new Date(`${dia}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** "17:05" */
export function hora(fecha: Date | string): string {
  return new Date(fecha).toLocaleTimeString(LOCALE, { timeZone: ZONA, hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
}

/** "jue 12/12" */
export function diaCorto(fecha: Date | string): string {
  return new Date(fecha)
    .toLocaleDateString(LOCALE, { timeZone: ZONA, weekday: "short", day: "2-digit", month: "2-digit" })
    .replace(",", "")
    .replace("-", "/");
}

/** "hoy 17:05", "mañana 9:00", "jue 12/12 10:00", "ayer 18:00". */
export function cuandoAmigable(fecha: Date | string, ahora: Date = new Date()): string {
  const d = diaLocal(new Date(fecha));
  const hoy = diaLocal(ahora);
  const h = hora(fecha);
  if (d === hoy) return `hoy ${h}`;
  if (d === sumarDias(hoy, 1)) return `mañana ${h}`;
  if (d === sumarDias(hoy, -1)) return `ayer ${h}`;
  return `${diaCorto(fecha)} ${h}`;
}

/** Descripción del momento actual para la IA: "miércoles 10/12/2026, 17:05". */
export function ahoraParaIA(ahora: Date = new Date()): string {
  const txt = ahora.toLocaleString(LOCALE, {
    timeZone: ZONA,
    weekday: "long",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });
  return `${txt} (hoy es ${diaLocal(ahora)})`;
}
