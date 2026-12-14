@AGENTS.md

# Recordatorios: secretaria personal por voz

App solo para el celular (PWA instalable). Se dicta un audio ("mañana a las
10 llamar al proveedor"), la app lo transcribe, entiende qué y cuándo, y a esa
hora manda una notificación push. Si no se marca "Ya lo hice", vuelve a
preguntar cada N minutos (dentro del horario de la persona) hasta que se haga.
Cada mañana manda el resumen de la agenda del día.

Producción: `recordatorios.resortesnv.com.ar`. Separada de Gestión (la agenda
de Gestión es para la compu y tiene muchas otras cosas).

## Stack

Next.js 16 (App Router, `proxy.ts`) + Supabase (mismo proyecto que Gestión,
Producción, Finanzas y Ventas) + Vercel. Tailwind v4 + shadcn, tema HUD
oscuro copiado de Gestión.

- **Login único**: `src/lib/supabase/cookies.ts` es IGUAL al de los otros
  repos. Con `NEXT_PUBLIC_COOKIE_DOMAIN=.resortesnv.com.ar` (solo Production)
  la sesión de Gestión sirve acá.
- **Entrada libre** (decisión de Ruben 2026-12-14, para pasársela a amigos):
  "Empezar" en `/login` = `signInAnonymously()` (tiene que estar prendido
  *Allow anonymous sign-ins* en Supabase). Lo del anónimo queda atado a ese
  celu y se pierde si cambia de celu (Ruben 2026-12-14: por ahora así).
  `GuardarCuenta` (Ajustes) está hecho pero NO se muestra; si vuelve: paso 1 `updateUser({email})` manda el
  link (`/auth/confirmar`; si lo abre Chrome y no la app, cae en
  `/cuenta-confirmada`, pero el mail igual queda confirmado), paso 2 la
  contraseña (`user_metadata.falta_clave`). "Ya tengo cuenta" = mail y
  contraseña. Los anónimos no ven nada de Gestión (sus policies piden
  usuario de la empresa; revisado 2026-12-14).
- **Esquema propio `recordatorios`** (tiene que estar en *Exposed schemas* de
  la Data API). Cada persona ve solo lo suyo (RLS por `id_usuario`).
  `authenticated` solo tiene SELECT: toda escritura es
  `supabase.schema("recordatorios").rpc(...)` (helper `rec()` de
  `src/lib/datos.ts`).
- **Voz, sin costo**: la voz la pasa a texto el reconocimiento de voz de
  Chrome (Web Speech API, `es-AR`) en `src/app/grabador.tsx`. `/api/voz`
  recibe ese texto y lo interpreta con Gemini en su capa gratuita
  (`src/lib/ia.ts`, `GEMINI_API_KEY` de Google AI Studio, sin tarjeta;
  modelo cambiable con `GEMINI_MODELO`). Decisión de Ruben: nada pago
  (no OpenAI). No guarda nada: la persona confirma en pantalla y recién ahí
  `crear_tarea()`. Si el navegador no reconoce voz, queda "Escribir".
- **Fechas**: todo en hora de Argentina (`src/lib/fechas.ts`). La IA devuelve
  día + hora local y el servidor arma el instante con `-03:00`.

## Avisos (lo no obvio)

- La base NO manda nada. **Vercel Cron** (`vercel.json`, cada minuto; el
  proyecto está en Vercel Pro) llama a `GET /api/avisos` y Vercel agrega solo
  `Authorization: Bearer CRON_SECRET`. Decisión de Ruben: Vercel Cron, no
  pg_cron de Supabase. Para apagar los avisos: sacar el cron de `vercel.json`.
- `/api/avisos` llama a `tomar_resumenes()` y `tomar_avisos()` (solo
  service_role). Esas funciones marcan lo tomado en el mismo paso: dos
  corridas que se pisen no duplican avisos.
- Insistencia: cada tarea pendiente tiene `proximo_aviso_at`. Al avisar,
  `tomar_avisos()` lo corre `insistir_cada_min` y lo lleva al horario
  (`ajustar_a_horario`, hora_inicio–hora_fin de `preferencias`). El primer
  aviso sale a la hora pedida aunque esté fuera de horario.
- Web Push con VAPID (`web-push`, `src/lib/push.ts`). Suscripciones en
  `recordatorios.suscripciones`; las que el navegador da de baja (404/410)
  se borran solas.
- `public/sw.js`: muestra la notificación con botones "Ya lo hice" /
  "En 1 hora" que llaman a `/api/accion` con la cookie de sesión.

## Variables de entorno (Vercel)

`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`,
`SUPABASE_SERVICE_ROLE_KEY`, `NEXT_PUBLIC_COOKIE_DOMAIN` (solo Production),
`GEMINI_API_KEY`, `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`,
`VAPID_SUBJECT`, `CRON_SECRET`.

## Convenciones

Iguales a Gestión: código y mensajes en español, migraciones en
`supabase/migrations/` (nunca editar una aplicada), commits chicos, tag
`estable-AAAA-MM-DD` antes de cambios grandes.
