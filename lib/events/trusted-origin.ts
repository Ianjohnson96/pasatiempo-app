// The origin manage links may point at. Manage links carry a token that can
// change or cancel an entry, so in production they are built only from
// configuration, never from the request's Host headers (an attacker can spoof
// those on the public "Find my entry" endpoint). Pure: the caller passes env.

import { isLoopback } from "@/lib/caddie/origin";

function usable(raw: string | undefined | null, allowLoopback: boolean): string | null {
  const v = raw?.trim().replace(/\/+$/, "");
  if (!v) return null;
  try {
    const u = new URL(v);
    if (u.protocol !== "http:" && u.protocol !== "https:") return null;
    if (!allowLoopback && isLoopback(u.host)) return null;
    return u.origin;
  } catch {
    return null;
  }
}

export function trustedOrigin(
  env: {
    NEXT_PUBLIC_SITE_URL?: string;
    VERCEL_PROJECT_PRODUCTION_URL?: string;
    NODE_ENV?: string;
  },
  requestOrigin: string | null,
): string | null {
  const configured = usable(env.NEXT_PUBLIC_SITE_URL, false);
  if (configured) return configured;
  const vercel = env.VERCEL_PROJECT_PRODUCTION_URL?.trim();
  if (vercel) {
    const v = usable(`https://${vercel.replace(/^https?:\/\//, "")}`, false);
    if (v) return v;
  }
  if (env.NODE_ENV !== "production") return usable(requestOrigin, true);
  return null;
}
