import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { LESSON_COOKIE } from "./owner";

// The lesson book talks to Postgres as the SIGNED-IN LESSON USER, not service_role.
//
// This is deliberately unlike the rest of the app, where tables are reached
// through a schema-pinned service_role client. These tables carry real RLS:
// every policy calls lesson_is_owner(), which checks auth.uid() against
// public.lesson_owners. service_role would bypass the one mechanism that keeps
// this data private to Ian, and privacy is the point - what a member pays for
// lessons is nobody else's business at the club.
//
// The Lesson Book has its own login: a separate Supabase session kept in its
// own cookie (LESSON_COOKIE), so a Club Hub sign-in does not open it and the
// two sessions never overwrite each other.
//
// So the page gate and the database agree, and the database has the final say.
export async function lessonBookClient() {
  const cookieStore = await cookies();
  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookieOptions: { name: LESSON_COOKIE },
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          try {
            cookiesToSet.forEach(({ name, value, options }) =>
              cookieStore.set(name, value, options),
            );
          } catch {
            // Called from a Server Component — the proxy refreshes the cookie.
          }
        },
      },
    },
  );
}
