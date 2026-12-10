// Service worker de Recordatorios: recibe los avisos push y maneja los
// botones de la notificación ("Ya lo hice" / "En 1 hora").

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));

self.addEventListener("push", (event) => {
  let datos = {};
  try {
    datos = event.data ? event.data.json() : {};
  } catch {
    datos = { titulo: "Recordatorio", cuerpo: event.data ? event.data.text() : "" };
  }

  const opciones = {
    body: datos.cuerpo || "",
    icon: "/icons/icon-192.png",
    badge: "/icons/badge-96.png",
    tag: datos.tag || undefined,
    renotify: !!datos.tag,
    requireInteraction: !!datos.acciones,
    // Vibración larga tipo alarma (Android la respeta si el canal vibra).
    vibrate: datos.acciones ? [600, 250, 600, 250, 600, 250, 1200] : [200, 100, 200],
    data: {
      url: datos.acciones && datos.idTarea ? `/?tarea=${datos.idTarea}&alarma=1` : datos.url || "/",
      idTarea: datos.idTarea || null,
    },
    actions: datos.acciones
      ? [
          // Android muestra como mucho 2 botones. "En 1 hora" queda en la
          // pantalla de alarma que se abre al tocar el aviso.
          { action: "hecha", title: "✅ Ya lo hice" },
          { action: "descartar", title: "🗑 Descartar" },
        ]
      : [],
  };

  event.waitUntil(
    Promise.all([
      self.registration.showNotification(datos.titulo || "Recordatorio", opciones),
      // Si la app está abierta en pantalla, que suene la alarma y lea el aviso.
      datos.acciones && datos.idTarea
        ? self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((l) =>
            l.forEach((c) => c.postMessage({ tipo: "alarma", idTarea: datos.idTarea, titulo: datos.tituloTarea || datos.titulo }))
          )
        : null,
    ])
  );
});

self.addEventListener("notificationclick", (event) => {
  const n = event.notification;
  const { url, idTarea } = n.data || {};
  n.close();

  if ((event.action === "hecha" || event.action === "posponer" || event.action === "descartar") && idTarea) {
    event.waitUntil(
      fetch("/api/accion", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: idTarea, accion: event.action }),
      }).then(async (r) => {
        if (r.ok) {
          // Aviso corto de confirmación (se borra solo).
          await self.registration.showNotification(
            event.action === "hecha"
              ? "Listo, marcado como hecho"
              : event.action === "descartar"
                ? "Descartado"
                : "Te lo recuerdo en 1 hora",
            { body: n.body, icon: "/icons/icon-192.png", badge: "/icons/badge-96.png", tag: "confirmacion", silent: true }
          );
          setTimeout(() => self.registration.getNotifications({ tag: "confirmacion" }).then((l) => l.forEach((x) => x.close())), 4000);
        } else {
          // Sin sesión u otro problema: abrir la app para resolverlo ahí.
          await abrir(url || "/");
        }
      }).catch(() => abrir(url || "/"))
    );
    return;
  }

  event.waitUntil(abrir(url || "/"));
});

async function abrir(url) {
  const ventanas = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
  for (const v of ventanas) {
    if ("focus" in v) {
      await v.focus();
      if ("navigate" in v) await v.navigate(url);
      return;
    }
  }
  return self.clients.openWindow(url);
}
