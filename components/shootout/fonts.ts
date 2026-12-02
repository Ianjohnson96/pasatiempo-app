import { Barlow_Condensed, Libre_Franklin } from "next/font/google";

// The Shootouts' two faces: Barlow Condensed for the scoreboard — round names,
// seeds, scores, the title — and Libre Franklin for everything you read.
// Exposed as CSS variables on the `.sho` wrapper only.
export const board = Barlow_Condensed({
  subsets: ["latin"],
  weight: ["500", "600", "700"],
  variable: "--sho-board",
  display: "swap",
});

export const text = Libre_Franklin({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--sho-text",
  display: "swap",
});

export const shootoutFonts = `${board.variable} ${text.variable}`;
