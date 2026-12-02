import { Barlow_Condensed, Libre_Caslon_Display, Libre_Franklin } from "next/font/google";

// The Shootouts' three faces, each with one job:
// - Libre Caslon Display: the title and section heads — the voice of a
//   tournament programme, for a club founded in 1929.
// - Barlow Condensed: the scoreboard — names on the plates, seeds, scores and
//   the round in play.
// - Libre Franklin: everything you read.
// Exposed as CSS variables on the `.sho` wrapper only.
export const display = Libre_Caslon_Display({
  subsets: ["latin"],
  weight: "400",
  variable: "--sho-display",
  display: "swap",
});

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

export const shootoutFonts = `${display.variable} ${board.variable} ${text.variable}`;
