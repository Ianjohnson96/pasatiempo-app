import { NextResponse, type NextRequest } from "next/server";
import { lessonBookClient } from "@/lib/lessons/db";

// Signs out of the Lesson Book only: clears sb-lessons-auth, not the hub session.
export async function POST(request: NextRequest) {
  await (await lessonBookClient()).auth.signOut();
  return NextResponse.redirect(new URL("/lessons", request.url), 303);
}
