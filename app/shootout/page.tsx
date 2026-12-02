import PublicShootout from "@/components/shootout/PublicShootout";
import { getCurrentPublished } from "@/lib/shootout/data";
import { publicProps, shootoutMetadata } from "./load";

// The current Men's Club Shootout — the one marked "current" in its settings,
// else the newest published. Past Shootouts stay at /shootout/<slug>.
export const dynamic = "force-dynamic";

export async function generateMetadata() {
  return shootoutMetadata(await getCurrentPublished().catch(() => null));
}

export default async function ShootoutPage() {
  const s = await getCurrentPublished();
  if (!s)
    return (
      <div className="sho-page" style={{ display: "grid", placeItems: "center", padding: "20vh 20px", textAlign: "center" }}>
        <div>
          <p className="sho-eyebrow" style={{ color: "var(--palm)" }}>
            Pasatiempo Men&apos;s Club
          </p>
          <h1 className="sho-h2" style={{ justifyContent: "center" }}>
            The Shootout bracket is on its way
          </h1>
          <p style={{ color: "var(--ink-soft)" }}>The draw will be posted here once entries close.</p>
        </div>
      </div>
    );
  return <PublicShootout {...await publicProps(s, s.id)} />;
}
