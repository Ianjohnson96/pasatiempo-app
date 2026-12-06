import type { Metadata, Viewport } from "next";
import { Cormorant_Garamond } from "next/font/google";
import "./invitational.css";

// The display serif, served from this site by next/font (no render-blocking
// request to Google before the page can draw). invitational.css reads it
// through --disp.
const cormorant = Cormorant_Garamond({
  subsets: ["latin"],
  weight: ["500", "600", "700"],
  style: ["normal", "italic"],
  variable: "--mci-cormorant",
  display: "swap",
});

// Loads only the Invitational stylesheet (scoped under .mci), for /invitational
// routes — isolated from the other sections, same as El Sombrero and MHI.
export const metadata: Metadata = {
  title: "Men's Club Invitational 2027 · Pasatiempo",
  description:
    "The Pasatiempo Men's Club Invitational — schedule, flights, format, the field, wagering, prizes and player information.",
  // Its own icons, so an iPhone opening a shared link shows the club's 1929
  // logo, not the staff app's red APP tile.
  icons: { icon: "/logo-mark.png", apple: "/brand/apple-touch-icon-invitational.png" },
  // The card a shared link shows (texts, social posts): the dawn aerial,
  // the crest, PASATIEMPO. Next resolves the path against the deployment's
  // own address.
  openGraph: {
    type: "website",
    title: "Men's Club Invitational 2027 · Pasatiempo",
    description: "The Pasatiempo Men's Club Invitational — Alister MacKenzie's Pasatiempo, since 1929.",
    images: [
      {
        url: "/invitational/img/og-invitational.jpg",
        width: 1200,
        height: 630,
        alt: "PASATIEMPO — The Men's Club Invitational, 2027",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "Men's Club Invitational 2027 · Pasatiempo",
    description: "The Pasatiempo Men's Club Invitational — Alister MacKenzie's Pasatiempo, since 1929.",
    images: ["/invitational/img/og-invitational.jpg"],
  },
};

export const viewport: Viewport = { themeColor: "#16294a" };

export default function InvitationalLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className={cormorant.variable} style={{ display: "contents" }}>
      {children}
    </div>
  );
}
