import { NextResponse, type NextRequest } from "next/server";
import { updateSession } from "@/lib/supabase/proxy";

// Runs before every page (Next.js 16's renamed middleware): refreshes the Supabase session
// and keeps signed-out visitors on the sign-in page. A convenience, not the security
// boundary: pages and Server Actions check the user themselves, and RLS checks every query.
export async function proxy(request: NextRequest) {
  const { response, isSignedIn } = await updateSession(request);
  const { pathname, search } = request.nextUrl;
  const onSignIn = pathname === "/sign-in";

  if (!isSignedIn && !onSignIn) {
    const signIn = new URL("/sign-in", request.url);
    if (pathname !== "/") {
      signIn.searchParams.set("next", pathname + search);
    }
    return withCookies(NextResponse.redirect(signIn), response);
  }

  if (isSignedIn && onSignIn) {
    return withCookies(
      NextResponse.redirect(new URL("/", request.url)),
      response,
    );
  }

  return response;
}

/** A redirect must carry any refreshed session cookies, or the refresh is lost. */
function withCookies(redirect: NextResponse, from: NextResponse): NextResponse {
  for (const cookie of from.cookies.getAll()) {
    redirect.cookies.set(cookie);
  }
  return redirect;
}

export const config = {
  matcher: [
    // Everything except Next.js internals, the token API (Shortcuts sends an access key, not
    // a session: ADR 0005) and the files a Home Screen install and the browser fetch without
    // a session: the manifest, the service worker (ADR 0009), icons and other static images.
    "/((?!_next/static|_next/image|api/|manifest.webmanifest|sw\\.js$|icon|apple-icon|.*\\.(?:png|jpg|jpeg|gif|svg|ico|webp)$).*)",
  ],
};
