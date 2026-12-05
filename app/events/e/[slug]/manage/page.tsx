import type { Metadata } from "next";
import Link from "next/link";
import ManageRegistration from "@/components/events/ManageRegistration";
import PublicNav from "@/components/events/public/PublicNav";
import { getEventBySlug } from "@/lib/events/data";
import { manageView } from "@/lib/events/manage-view";
import type { EventRec } from "@/lib/events/types";
import { loadManaged } from "@/lib/events/manage-page";
import { resolveLogo, themeVars } from "@/lib/events/theme";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Manage your entry",
  robots: { index: false },
};

export default async function ManageEntryPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ t?: string | string[] }>;
}) {
  const { slug } = await params;
  const { t } = await searchParams;
  const token = typeof t === "string" ? t : "";

  const managed = await loadManaged(token, slug);

  // For the page's look only: the event named in the URL, which a valid link
  // has already been checked against. Nothing about a bad link is shown. A
  // deleted event (its entries go with it) or a failed lookup falls back to the
  // default look rather than an error or a 404.
  let shell: EventRec | null = null;
  if (managed.state === "ok") shell = managed.event ?? null;
  else {
    try {
      shell = await getEventBySlug(slug);
    } catch (e) {
      console.error("manage page: event lookup failed:", e instanceof Error ? e.message : "unknown error");
    }
  }
  const view = manageView(managed.state, !!shell);
  const look = themeVars(shell?.theme ?? null);
  const back =
    view.backTo === "event" ? `/events/e/${slug}` : view.backTo === "events" ? "/events" : null;

  return (
    <main
      className="pub"
      data-look={shell?.theme?.preset ?? "clubhouse"}
      style={look.vars as React.CSSProperties}
    >
      <PublicNav logo={resolveLogo(shell?.theme ?? null)} />
      <div className="pub-body" style={{ paddingTop: 32, paddingBottom: 48 }}>
        <h1 style={{ margin: 0 }}>Manage your entry</h1>
        {shell && (
          <p className="muted" style={{ marginTop: 4 }}>
            {shell.title}
          </p>
        )}

        {view.show === "entry" && managed.event && managed.registration && (
          <ManageRegistration
            event={managed.event}
            token={token}
            registration={managed.registration}
          />
        )}

        {view.show === "inactive" && (
          <div className="notice warn" style={{ marginTop: 22 }}>
            This entry is no longer active.
            {back && (
              <>
                {" "}
                <Link href={back}>{view.backTo === "event" ? "Back to the event" : "See upcoming events"}</Link>
              </>
            )}
          </div>
        )}

        {view.show === "bad-link" && (
          <div className="notice err" style={{ marginTop: 22 }}>
            This link doesn&rsquo;t work. Use &ldquo;Find my entry&rdquo; on the{" "}
            {back ? <Link href={`${back}#manage`}>event page</Link> : "event page"} to get a new one.
          </div>
        )}
      </div>
    </main>
  );
}
