/**
 * Puente con la app Android nativa (carpeta android/). Dentro de la app, la
 * web corre en un WebView que expone window.NativoRecordatorios. En el
 * navegador común no existe y todo sigue como siempre.
 */
export type PuenteNativo = {
  /** Vuelve a leer /api/agenda y reprograma las alarmas del celu. */
  sincronizar: () => void;
  /** Empieza a escuchar con el reconocimiento de voz de Android. */
  escuchar: () => void;
  /** Deja de escuchar (devuelve lo que entendió hasta ahí). */
  detener: () => void;
  version: () => string;
};

export type EventoVoz =
  | { tipo: "parcial"; texto: string }
  | { tipo: "final"; texto: string }
  | { tipo: "error"; texto: string };

declare global {
  interface Window {
    NativoRecordatorios?: PuenteNativo;
    __vozNativa?: (e: EventoVoz) => void;
  }
}

export function puenteNativo(): PuenteNativo | null {
  return typeof window !== "undefined" ? (window.NativoRecordatorios ?? null) : null;
}
