"use client";

import { useSyncExternalStore } from "react";

const sinCambios = () => () => {};

/** Versión de la app Android instalada (solo se ve dentro de la app). */
export function VersionApp() {
  const version = useSyncExternalStore(
    sinCambios,
    () => window.NativoRecordatorios?.version() ?? "",
    () => ""
  );
  if (!version) return null;
  return <p className="text-xs text-muted-foreground">App Android instalada: versión {version}</p>;
}
