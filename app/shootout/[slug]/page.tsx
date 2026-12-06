import { notFound } from "next/navigation";
import PublicShootout from "@/components/shootout/PublicShootout";
import { getCurrentPublished, getPublishedBySlug } from "@/lib/shootout/data";
import { publicProps, shootoutMetadata } from "../load";

// Any published Shootout by its address — past brackets stay up as a record.
// Rebuilt at most every 5 minutes; recording a result, the draw or the
// settings refreshes it at once (refresh() in lib/shootout/actions.ts).
export const revalidate = 300;

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return shootoutMetadata(await getPublishedBySlug(slug).catch(() => null));
}

export default async function ShootoutBySlug({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const [s, current] = await Promise.all([getPublishedBySlug(slug), getCurrentPublished()]);
  if (!s) notFound();
  return <PublicShootout {...await publicProps(s, current?.id ?? null)} />;
}
