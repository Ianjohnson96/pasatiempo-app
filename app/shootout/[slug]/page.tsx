import { notFound } from "next/navigation";
import PublicShootout from "@/components/shootout/PublicShootout";
import { getCurrentPublished, getPublishedBySlug } from "@/lib/shootout/data";
import { publicProps, shootoutMetadata } from "../load";

// Any published Shootout by its address — past brackets stay up as a record.
export const dynamic = "force-dynamic";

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
