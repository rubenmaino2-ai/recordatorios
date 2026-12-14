"use client";

import { useEffect } from "react";
import { puenteNativo } from "@/lib/nativo";

/**
 * Cada vez que cambia la agenda (crear, editar, hecha, borrar...) la página
 * se vuelve a renderizar con otra "firma": ahí se le avisa a la app nativa
 * que reprograme sus alarmas.
 */
export function SincronizarNativo({ firma }: { firma: string }) {
  useEffect(() => {
    puenteNativo()?.sincronizar();
  }, [firma]);
  return null;
}
