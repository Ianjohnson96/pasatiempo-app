import { getCurrentPublished } from "@/lib/shootout/data";
import { OG_SIZE, shootoutCard } from "./og";

// The link preview for /shootout: always the current Shootout, as it stands today.
export const alt = "The Pasatiempo Men's Club Shootout";
export const size = OG_SIZE;
export const contentType = "image/png";
export const revalidate = 3600;

export default async function Image() {
  return shootoutCard(await getCurrentPublished().catch(() => null));
}
