"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { confirmDestination, parseConfirmParams } from "./confirm-link";

// The button on /auth/confirm: uses the emailed link (reset, invite or
// sign-in) only when the person presses it, so a mail scanner opening the link
// can't spend it first. See lib/hub/confirm-link.ts.
export async function confirmSignInLink(formData: FormData): Promise<void> {
  const str = (k: string) => {
    const v = formData.get(k);
    return typeof v === "string" ? v : undefined;
  };
  const link = parseConfirmParams({ token_hash: str("token_hash"), type: str("type"), code: str("code") });
  let ok = false;
  if (link) {
    const supa = await createClient();
    ok =
      link.kind === "otp"
        ? !(await supa.auth.verifyOtp({ token_hash: link.tokenHash, type: link.type })).error
        : !(await supa.auth.exchangeCodeForSession(link.code)).error;
  }
  redirect(confirmDestination({ ok, next: str("next"), type: link?.kind === "otp" ? link.type : null }));
}
