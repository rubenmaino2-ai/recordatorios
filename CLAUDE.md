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
  la sesión de Gestión sirve acá. Sin registro: solo usuarios existentes.
- **Esquema propio `recordatorios`** (tiene que estar en *Exposed schemas* de
  la Data API). Cada persona ve solo lo suyo (RLS por `id_usuario`).
  `authenticated` solo tiene SELECT: toda escritura es
  `supabase.schema("recordatorios").rpc(...)` (helper `rec()` de
  `src/lib/datos.ts`).
- **Voz**: `/api/voz` recibe el audio, lo transcribe y lo interpreta con
  OpenAI (`src/lib/ia.ts`, `OPENAI_API_KEY`; modelos cambiables por
  `OPENAI_MODELO_TRANSCRIPCION` / `OPENAI_MODELO`). No guarda nada: la
  persona confirma en pantalla y recién ahí `crear_tarea()`.
- **Fechas**: todo en hora de Argentina (`src/lib/fechas.ts`). La IA devuelve
  día + hora local y el servidor arma el instante con `-03:00`.

## Avisos (lo no obvio)

- La base NO manda nada. El cron de Supabase (`pg_cron` + `pg_net`, job
  `recordatorios-avisos`, cada minuto) llama a `POST /api/avisos` con
  `Authorization: Bearer CRON_SECRET` (el secreto está en Vault como
  `recordatorios_cron_secret` y en Vercel como `CRON_SECRET`).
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
`OPENAI_API_KEY`, `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`,
`VAPID_SUBJECT`, `CRON_SECRET`.

## Convenciones

Iguales a Gestión: código y mensajes en español, migraciones en
`supabase/migrations/` (nunca editar una aplicada), commits chicos, tag
`estable-AAAA-MM-DD` antes de cambios grandes.
