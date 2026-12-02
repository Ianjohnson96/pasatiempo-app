import { getPublishedBySlug } from "@/lib/shootout/data";
import { OG_SIZE, shootoutCard } from "../og";

// The link preview for one Shootout's own page, past ones included.
export const alt = "A Pasatiempo Men's Club Shootout";
export const size = OG_SIZE;
export const contentType = "image/png";
export const revalidate = 3600;

export default async function Image({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return shootoutCard(await getPublishedBySlug(slug).catch(() => null));
}
