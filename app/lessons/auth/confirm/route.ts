import { NextResponse, type NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { LESSON_COOKIE } from "@/lib/lessons/owner";

// Landing for the Lesson Book's password email. Verifies the one-time token on
// the lesson cookie (writing the session onto the redirect it returns), then
// sends the owner to set a password. The token is never logged.
export async function GET(request: NextRequest) {
  const url = request.nextUrl;
  const type = url.searchParams.get("type");
  const tokenHash = url.searchParams.get("token_hash");
  const fail = () => NextResponse.redirect(new URL("/lessons?link=expired", request.url));

  if (type !== "recovery" || !tokenHash || tokenHash.length < 8 || tokenHash.length > 200) return fail();

  const response = NextResponse.redirect(new URL("/lessons/password", request.url));
  const supa = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookieOptions: { name: LESSON_COOKIE },
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll: (list) => list.forEach(({ name, value, options }) => response.cookies.set(name, value, options)),
      },
    },
  );
  const { error } = await supa.auth.verifyOtp({ type: "recovery", token_hash: tokenHash });
  if (error) return fail();
  return response;
}
