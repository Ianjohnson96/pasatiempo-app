// Loads the events design system for all /admin routes only.
import "../globals.css";
import { redirect } from "next/navigation";
import { getPerson, signedInEmail } from "@/lib/hub/access";

// A Supabase login alone is not enough: only an active person on the People
// list reaches the Club Hub (and the apps nested under /admin).
export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const p = await getPerson();
  if (!p) redirect((await signedInEmail()) ? "/auth/not-staff" : "/login");
  return children;
}
