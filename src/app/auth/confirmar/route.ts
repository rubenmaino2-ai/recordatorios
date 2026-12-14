import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";

/**
 * Link del mail para guardar la cuenta. Supabase ya confirmó el mail antes de
 * mandar acá. Si el link se abre en otro navegador (lo normal con la app de
 * Android: el mail lo abre Chrome), el canje del código falla, pero el mail
 * igual quedó confirmado: se muestra "volvé a la app".
 */
export async function GET(request: NextRequest) {
  const url = request.nextUrl;
  const code = url.searchParams.get("code");
  const tokenHash = url.searchParams.get("token_hash");
  const tipo = url.searchParams.get("type");
  const supabase = await createClient();
  let ok = false;
  if (code) ok = !(await supabase.auth.exchangeCodeForSession(code)).error;
  else if (tokenHash)
    ok = !(await supabase.auth.verifyOtp({ token_hash: tokenHash, type: tipo === "email_change" ? "email_change" : "email" })).error;
  const destino = url.clone();
  destino.search = "";
  destino.pathname = ok ? "/ajustes" : "/cuenta-confirmada";
  if (!ok && url.searchParams.get("error_description"))
    destino.searchParams.set("error", url.searchParams.get("error_description")!.slice(0, 200));
  return NextResponse.redirect(destino);
}
