import { NextResponse, type NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { borrarCookiesViejas, opcionesCookie } from "@/lib/supabase/cookies";

// Next.js 16: middleware.ts ahora es proxy.ts y la función se llama "proxy".

// /api/avisos lo llama el cron de Supabase (sin cookie): valida su propio secreto.
const PUBLICAS = ["/login", "/auth", "/cuenta-confirmada", "/api/avisos", "/manifest.webmanifest", "/sw.js", "/descargas", "/audio"];

export async function proxy(request: NextRequest) {
  const respuesta = await puertas(request);
  borrarCookiesViejas(request, respuesta);
  return respuesta;
}

async function puertas(request: NextRequest): Promise<NextResponse> {
  const { pathname } = request.nextUrl;
  let supabaseResponse = NextResponse.next({ request });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookieOptions: opcionesCookie,
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          supabaseResponse = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) => supabaseResponse.cookies.set(name, value, options));
        },
      },
    }
  );

  // No sacar: refresca el token de sesión en las cookies.
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const publica = PUBLICAS.some((r) => pathname === r || pathname.startsWith(r + "/"));

  if (user && pathname === "/login") {
    const url = request.nextUrl.clone();
    url.pathname = "/";
    url.search = "";
    return NextResponse.redirect(url);
  }

  if (!user && !publica) {
    if (pathname.startsWith("/api/")) {
      return NextResponse.json({ error: "Sin sesión" }, { status: 401 });
    }
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.search = "";
    return NextResponse.redirect(url);
  }

  return supabaseResponse;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|icons/|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)"],
};
