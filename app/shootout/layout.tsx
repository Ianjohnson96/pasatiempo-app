import type { Metadata, Viewport } from "next";
import "@/components/shootout/shootout.css";
import { shootoutFonts } from "@/components/shootout/fonts";

// Loads only the Shootouts' stylesheet (scoped under .sho) and fonts, for the
// public bracket pages — isolated from the other sections.
export const metadata: Metadata = {
  title: "Men's Club Shootout · Pasatiempo",
  description: "The Pasatiempo Men's Club Shootout — two-man match play bracket, results, schedule and rules.",
  icons: { icon: "/logo-mark.png", apple: "/brand/apple-touch-icon-invitational.png" },
};

export const viewport: Viewport = { themeColor: "#182212" };

export default function ShootoutLayout({ children }: { children: React.ReactNode }) {
  return <div className={`sho ${shootoutFonts}`}>{children}</div>;
}
