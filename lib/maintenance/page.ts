import { cache } from "react";
import { requireApp, roleIn } from "@/lib/hub/access";
import { clubToday, listPeople } from "./data";
import type { MxPerson, MxRole } from "./types";

// What every Fix Me page needs: who's signed in, their role, and the people
// list for names and assignment. Cached per request, so the layout and the
// page share one lookup.

export interface PageCtx {
  email: string;
  name: string;
  role: MxRole;
  people: MxPerson[];
  today: string;
  /** Works jobs (tech or admin). */
  team: boolean;
  admin: boolean;
}

export const pageCtx = cache(async (): Promise<PageCtx> => {
  // The people list is read alongside the sign-in check rather than after it
  // (it's only returned once the check passes), saving two database trips on
  // every screen.
  const peopleP = listPeople().catch((): MxPerson[] => []);
  const p = await requireApp("maintenance");
  const role = roleIn(p, "maintenance") as MxRole;
  const people = await peopleP;
  if (!people.some((x) => x.email === p.email)) people.push({ email: p.email, name: p.name, role });
  return { email: p.email, name: p.name, role, people, today: clubToday(), team: role !== "reporter", admin: role === "admin" };
});
