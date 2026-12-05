import { cookies } from "next/headers";
import { cache } from "react";
import { requireApp, roleIn } from "@/lib/hub/access";
import { clubToday, listPeople } from "./data";
import { VIEW_COOKIE, viewRole } from "./rules";
import type { MxPerson, MxRole } from "./types";

// What every Fix Me page needs: who's signed in, their role, and the people
// list for names and assignment. Cached per request, so the layout and the
// page share one lookup.

export interface PageCtx {
  email: string;
  name: string;
  /** The role screens follow: an admin's own, or the tech or reporter view they chose. */
  role: MxRole;
  /** Their own role, before any "See Fix Me as". */
  realRole: MxRole;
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
  const realRole = roleIn(p, "maintenance") as MxRole;
  const role = viewRole(realRole, (await cookies()).get(VIEW_COOKIE)?.value);
  const people = await peopleP;
  if (!people.some((x) => x.email === p.email)) people.push({ email: p.email, name: p.name, role });
  return { email: p.email, name: p.name, role, realRole, people, today: clubToday(), team: role !== "reporter", admin: role === "admin" };
});
