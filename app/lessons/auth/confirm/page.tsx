import { redirect } from "next/navigation";
import { isLessonRecoveryLink } from "@/lib/hub/confirm-link";
import { confirmLessonLink } from "@/lib/lessons/session-actions";

export const dynamic = "force-dynamic";

type Params = { token_hash?: string | string[]; type?: string | string[] };

// Landing for the Lesson Book's password email. Opening the link uses
// nothing: pressing the button runs confirmLessonLink, which verifies the
// one-time token on the lesson cookie and goes on to set a password. Mail
// scanners open links but don't press buttons (lib/hub/confirm-link.ts).
export default async function LessonConfirmPage({ searchParams }: { searchParams: Promise<Params> }) {
  const params = await searchParams;
  if (!isLessonRecoveryLink(params.type, params.token_hash)) redirect("/lessons?link=expired");
  const tokenHash = Array.isArray(params.token_hash) ? params.token_hash[0] : params.token_hash;

  return (
    <main className="container" style={{ maxWidth: 420, paddingTop: 32, textAlign: "center" }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/brand/pasatiempo-logo-1929.png" alt="Pasatiempo, 1929" width={92} height={160} style={{ height: 160, width: "auto" }} />
      <h1 style={{ marginTop: 12 }}>Lesson Book</h1>
      <form action={confirmLessonLink} className="card" style={{ padding: 20, textAlign: "left" }}>
        <input type="hidden" name="token_hash" value={tokenHash} />
        <input type="hidden" name="type" value="recovery" />
        <p style={{ marginTop: 0 }}>Press the button to choose your Lesson Book password.</p>
        <button className="btn" type="submit" style={{ width: "100%" }}>
          Set my password
        </button>
        <p className="empty" style={{ fontSize: 13, marginBottom: 0 }}>
          The link in your email works once.
        </p>
      </form>
    </main>
  );
}
