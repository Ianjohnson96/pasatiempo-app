import StaffLogin from "@/components/hub/StaffLogin";

// Staff sign-in for every Pasatiempo app (form in components/hub/StaffLogin).
export default async function LoginPage({ searchParams }: { searchParams: Promise<{ reset?: string; notice?: string }> }) {
  const { reset, notice } = await searchParams;
  const message =
    notice === "not-staff"
      ? "This login isn't set up for the Club Hub. Ask the super admin if you need access."
      : reset === "expired"
        ? "That reset link has expired or was already used. Ask for a new one below."
        : undefined;
  return <StaffLogin notice={message} />;
}
