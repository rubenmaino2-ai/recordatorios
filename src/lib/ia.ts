import { ahoraParaIA, diaLocal, instanteDesdeLocal } from "./fechas";

/**
 * Texto dictado -> recordatorios. La voz la pasa a texto el propio Chrome del
 * celular (gratis, en el navegador). Acá solo se interpreta qué y cuándo con
 * Gemini, en su capa gratuita (GEMINI_API_KEY de Google AI Studio, sin
 * tarjeta). El modelo se cambia con GEMINI_MODELO sin tocar código.
 */
const MODELO = process.env.GEMINI_MODELO || "gemini-2.5-flash";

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
  type: "OBJECT",
  required: ["recordatorios"],
  properties: {
    recordatorios: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        required: ["titulo", "dia", "hora", "hora_supuesta"],
        properties: {
          titulo: { type: "STRING", description: "La tarea, corta y en infinitivo. Ej: 'Llamar al proveedor de alambre'." },
          dia: { type: "STRING", description: "Día del aviso, formato AAAA-MM-DD, hora de Argentina." },
          hora: { type: "STRING", description: "Hora del aviso, formato HH:MM (24 h), hora de Argentina." },
          hora_supuesta: { type: "BOOLEAN", description: "true si la persona no dijo ninguna hora." },
        },
      },
    },
    aclaracion: {
      type: "STRING",
      nullable: true,
      description: "Solo si no hay ninguna tarea clara: qué faltó, en una frase corta en voseo.",
    },
  },
};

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
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) throw new Error("Falta GEMINI_API_KEY en las variables de entorno.");

  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${MODELO}:generateContent`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: instrucciones(horaPorDefecto) }] },
      contents: [{ role: "user", parts: [{ text: texto }] }],
      generationConfig: { responseMimeType: "application/json", responseSchema: ESQUEMA, temperature: 0.1 },
    }),
  });
  if (!res.ok) {
    const detalle = await res.text().catch(() => "");
    console.error("[ia] Gemini", res.status, detalle.slice(0, 500));
    throw new Error(res.status === 429 ? "LIMITE" : "Gemini respondió con error.");
  }
  const cuerpo = (await res.json()) as { candidates?: { content?: { parts?: { text?: string }[] } }[] };
  const crudo = cuerpo.candidates?.[0]?.content?.parts?.map((x) => x.text ?? "").join("") || "{}";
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
