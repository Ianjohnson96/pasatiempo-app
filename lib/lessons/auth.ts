import { cache } from "react";
import { redirect } from "next/navigation";
import { AccessError } from "@/lib/hub/access";
import { lessonBookClient } from "./db";

// The lesson book is Ian's alone and has its own login (a second Supabase
// session, cookie sb-lessons-auth), separate from the Club Hub. Being signed in
// to the hub grants nothing here, and no hub role is involved.
//
// Ownership is confirmed by the database itself: lesson_owners is RLS-protected,
// so only the owner's session gets a row back.
//
// Pages call requireLessonBook(); every server action calls assertLessonBook().
// A page check is not a permission: server actions are public endpoints.

export interface LessonViewer {
  email: string;
}

/** The signed-in lesson owner, or null. One lookup per request. */
export const getLessonViewer = cache(async (): Promise<LessonViewer | null> => {
  try {
    const supa = await lessonBookClient();
    const {
      data: { user },
    } = await supa.auth.getUser();
    if (!user) return null;
    const { data, error } = await supa.from("lesson_owners").select("user_id").limit(1);
    if (error) {
      console.error("lesson viewer: lesson_owners query failed:", error.message);
      return null;
    }
    if (!data || data.length === 0) return null;
    const email = process.env.LESSON_OWNER_EMAIL?.trim().toLowerCase();
    if (!email) {
      console.error("lesson viewer: LESSON_OWNER_EMAIL is not set");
      return null;
    }
    return { email };
  } catch (e) {
    console.error("lesson viewer: lookup threw:", e instanceof Error ? e.message : "unknown error");
    return null;
  }
});

export async function requireLessonBook(): Promise<LessonViewer> {
  const v = await getLessonViewer();
  if (!v) redirect("/lessons");
  return v;
}

export async function assertLessonBook(): Promise<LessonViewer> {
  const v = await getLessonViewer();
  if (!v) throw new AccessError();
  return v;
}
