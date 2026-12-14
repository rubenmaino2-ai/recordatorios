import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";

/** Link del mail de confirmación: activa la sesión y entra a la app. */
export async function GET(request: NextRequest) {
  const url = request.nextUrl;
  const code = url.searchParams.get("code");
  const tokenHash = url.searchParams.get("token_hash");
  const supabase = await createClient();
  let ok = false;
  if (code) ok = !(await supabase.auth.exchangeCodeForSession(code)).error;
  else if (tokenHash)
    ok = !(await supabase.auth.verifyOtp({ token_hash: tokenHash, type: "email" })).error;
  const destino = url.clone();
  destino.search = "";
  destino.pathname = ok ? "/" : "/login";
  if (!ok) destino.searchParams.set("aviso", "link-vencido");
  return NextResponse.redirect(destino);
}
