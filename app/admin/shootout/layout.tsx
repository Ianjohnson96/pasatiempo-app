import "@/components/shootout/shootout.css";
import { shootoutFonts } from "@/components/shootout/fonts";

// The staff side of the Shootouts. The admin design system (globals.css) comes
// from app/admin/layout.tsx; this adds the bracket styles and fonts.
export default function ShootoutAdminLayout({ children }: { children: React.ReactNode }) {
  return <div className={`sho sho-admin ${shootoutFonts}`}>{children}</div>;
}
