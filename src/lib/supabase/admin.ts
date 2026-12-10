import { createClient as createSupabaseClient } from "@supabase/supabase-js";

/**
 * Cliente "admin" con la service role key — se salta RLS y puede usar la
 * Admin API de Supabase Auth (acá: generar links de recuperación de
 * contraseña sin necesidad de que el usuario haga clic en un link
 * hospedado en supabase.co primero).
 *
 * NUNCA importar este archivo desde código que corra en el browser —
 * solo desde Server Actions / Route Handlers. La clave nunca se expone
 * al cliente porque no tiene el prefijo NEXT_PUBLIC_.
 */
export function createAdminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !serviceRoleKey) {
    throw new Error(
      "Falta SUPABASE_SERVICE_ROLE_KEY (o NEXT_PUBLIC_SUPABASE_URL) en las variables de entorno."
    );
  }

  return createSupabaseClient(url, serviceRoleKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
}
