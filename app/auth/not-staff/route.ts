import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getPerson } from "@/lib/hub/access";

// Where a signed-in login with no active People row lands. Signs it out (so
// /login doesn't bounce it straight back to /admin) and explains why. Real
// staff are sent on to /admin instead, so a link here can't sign them out.
export async function GET(request: NextRequest) {
  if (await getPerson()) return NextResponse.redirect(new URL("/admin", request.url));
  const supabase = await createClient();
  await supabase.auth.signOut();
  return NextResponse.redirect(new URL("/login?notice=not-staff", request.url));
}
