import PublicShootout from "@/components/shootout/PublicShootout";
import { getCurrentPublished } from "@/lib/shootout/data";
import { publicProps, shootoutMetadata } from "./load";

// The current Men's Club Shootout — the one marked "current" in its settings,
// else the newest published. Past Shootouts stay at /shootout/<slug>.
// Rebuilt at most every 5 minutes; recording a result, the draw or the
// settings refreshes it at once (refresh() in lib/shootout/actions.ts).
export const revalidate = 300;

export async function generateMetadata() {
  return shootoutMetadata(await getCurrentPublished().catch(() => null));
}

export default async function ShootoutPage() {
  const s = await getCurrentPublished();
  if (!s)
    return (
      <div className="sho-page" style={{ display: "grid", placeItems: "center", padding: "20vh 20px", textAlign: "center" }}>
        <div>
          <h1 className="sho-h2">The Men’s Club Shootout bracket goes up here</h1>
          <p style={{ color: "var(--ink-soft)" }}>The draw is posted once entries close.</p>
        </div>
      </div>
    );
  return <PublicShootout {...await publicProps(s, s.id)} />;
}
