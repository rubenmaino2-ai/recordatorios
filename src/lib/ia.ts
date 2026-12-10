import OpenAI, { toFile } from "openai";
import { ahoraParaIA, diaLocal, instanteDesdeLocal } from "./fechas";

/**
 * Voz -> texto -> recordatorios. Usa OpenAI para las dos cosas (una sola
 * API key: OPENAI_API_KEY). Los modelos se pueden cambiar por variable de
 * entorno sin tocar código.
 */
const MODELO_TRANSCRIPCION = process.env.OPENAI_MODELO_TRANSCRIPCION || "gpt-4o-mini-transcribe";
const MODELO_INTERPRETACION = process.env.OPENAI_MODELO || "gpt-4.1-mini";

function cliente() {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) throw new Error("Falta OPENAI_API_KEY en las variables de entorno.");
  return new OpenAI({ apiKey });
}

export async function transcribir(audio: Blob): Promise<string> {
  const tipo = audio.type || "audio/webm";
  const ext = tipo.includes("mp4") || tipo.includes("m4a") ? "m4a" : tipo.includes("ogg") ? "ogg" : "webm";
  const archivo = await toFile(audio, `audio.${ext}`, { type: tipo });
  const r = await cliente().audio.transcriptions.create({
    model: MODELO_TRANSCRIPCION,
    file: archivo,
    language: "es",
    prompt: "Recordatorio dictado en español rioplatense: tarea, día y hora.",
  });
  return r.text.trim();
}

export type RecordatorioInterpretado = {
  titulo: string;
  /** ISO del instante del aviso. */
  avisar_at: string;
  /** true si la persona no dijo la hora y se puso la de por defecto. */
  hora_supuesta: boolean;
};

export type Interpretacion = {
  recordatorios: RecordatorioInterpretado[];
  /** Si no se entendió nada útil, una frase para la persona. */
  aclaracion: string | null;
};

const ESQUEMA = {
  type: "object",
  additionalProperties: false,
  required: ["recordatorios", "aclaracion"],
  properties: {
    recordatorios: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["titulo", "dia", "hora", "hora_supuesta"],
        properties: {
          titulo: { type: "string", description: "La tarea, corta y en infinitivo. Ej: 'Llamar al proveedor de alambre'." },
          dia: { type: "string", description: "Día del aviso, formato AAAA-MM-DD, hora de Argentina." },
          hora: { type: "string", description: "Hora del aviso, formato HH:MM (24 h), hora de Argentina." },
          hora_supuesta: { type: "boolean", description: "true si la persona no dijo ninguna hora." },
        },
      },
    },
    aclaracion: {
      type: ["string", "null"],
      description: "Solo si no hay ninguna tarea clara: qué faltó, en una frase corta en voseo. Si no, null.",
    },
  },
} as const;

function instrucciones(horaPorDefecto: string) {
  return `Sos una secretaria personal, en Argentina. La persona te dicta por voz cosas para hacer y vos las anotás como recordatorios.

Ahora es: ${ahoraParaIA()}. Todas las fechas y horas son de Argentina.

Reglas:
- Separá en varios recordatorios si menciona varias cosas distintas.
- El título es la tarea en infinitivo, corto y claro, sin la fecha ("Llamar a Juan por el presupuesto").
- Fechas relativas: "mañana", "pasado mañana", "el jueves" (el próximo jueves; si hoy es jueves, el de la semana que viene salvo que diga "hoy"), "la semana que viene" (lunes que viene), "a fin de mes" (último día hábil del mes), "en dos horas", "en media hora", "a la tarde" (17:00), "a la mañana" (09:00), "al mediodía" (12:00), "a la noche" (20:00).
- Si no dice hora: ${horaPorDefecto} y hora_supuesta = true.
- Si no dice día: hoy si la hora todavía no pasó; si ya pasó o no dijo hora, mañana.
- Nunca pongas un aviso en el pasado.
- Si el audio no tiene ninguna tarea (ruido, una pregunta, algo cortado), devolvé la lista vacía y explicá en "aclaracion".`;
}

export async function interpretar(texto: string, horaPorDefecto = "09:00"): Promise<Interpretacion> {
  const r = await cliente().chat.completions.create({
    model: MODELO_INTERPRETACION,
    messages: [
      { role: "system", content: instrucciones(horaPorDefecto) },
      { role: "user", content: texto },
    ],
    response_format: {
      type: "json_schema",
      json_schema: { name: "recordatorios", strict: true, schema: ESQUEMA as unknown as Record<string, unknown> },
    },
  });

  const crudo = r.choices[0]?.message?.content ?? "{}";
  const datos = JSON.parse(crudo) as {
    recordatorios?: { titulo: string; dia: string; hora: string; hora_supuesta: boolean }[];
    aclaracion?: string | null;
  };

  const ahora = Date.now();
  const recordatorios: RecordatorioInterpretado[] = [];
  for (const x of datos.recordatorios ?? []) {
    if (!x.titulo?.trim() || !/^\d{4}-\d{2}-\d{2}$/.test(x.dia) || !/^\d{2}:\d{2}$/.test(x.hora)) continue;
    let cuando = instanteDesdeLocal(x.dia, x.hora);
    if (isNaN(cuando.getTime())) continue;
    // Red de seguridad: si igual quedó en el pasado, pasa a mañana a esa hora.
    if (cuando.getTime() < ahora - 60_000) {
      const manana = new Date(ahora + 24 * 3600_000);
      cuando = instanteDesdeLocal(diaLocal(manana), x.hora);
    }
    recordatorios.push({ titulo: x.titulo.trim().slice(0, 300), avisar_at: cuando.toISOString(), hora_supuesta: !!x.hora_supuesta });
  }

  return {
    recordatorios,
    aclaracion: recordatorios.length ? null : datos.aclaracion || "No entendí qué recordarte. Probá de nuevo diciendo qué y cuándo.",
  };
}
