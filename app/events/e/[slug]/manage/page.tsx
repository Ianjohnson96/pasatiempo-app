import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import ManageRegistration from "@/components/events/ManageRegistration";
import PublicNav from "@/components/events/public/PublicNav";
import { getEventBySlug } from "@/lib/events/data";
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
  // has already been checked against. Nothing about a bad link is shown.
  const shell = managed.state === "ok" ? managed.event! : await getEventBySlug(slug);
  if (!shell) notFound();
  const look = themeVars(shell.theme);

  return (
    <main
      className="pub"
      data-look={shell.theme?.preset ?? "clubhouse"}
      style={look.vars as React.CSSProperties}
    >
      <PublicNav logo={resolveLogo(shell.theme)} />
      <div className="pub-body" style={{ paddingTop: 32, paddingBottom: 48 }}>
        <h1 style={{ margin: 0 }}>Manage your entry</h1>
        <p className="muted" style={{ marginTop: 4 }}>
          {shell.title}
        </p>

        {managed.state === "ok" && managed.event && managed.registration && (
          <ManageRegistration
            event={managed.event}
            token={token}
            registration={managed.registration}
          />
        )}

        {managed.state === "inactive" && (
          <div className="notice warn" style={{ marginTop: 22 }}>
            This entry is no longer active.{" "}
            <Link href={`/events/e/${slug}`}>Back to the event</Link>
          </div>
        )}

        {(managed.state === "bad-link" || managed.state === "mismatch") && (
          <div className="notice err" style={{ marginTop: 22 }}>
            This link doesn&rsquo;t work. Use &ldquo;Find my entry&rdquo; on the{" "}
            <Link href={`/events/e/${slug}#manage`}>event page</Link> to get a new one.
          </div>
        )}
      </div>
    </main>
  );
}
