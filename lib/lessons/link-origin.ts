import { headers } from "next/headers";
import { resolveOrigin } from "@/lib/caddie/origin";
import { trustedOrigin } from "@/lib/events/trusted-origin";

// The origin the Lesson Book's password link may point at. The link carries a
// working recovery token, so in production it comes from configuration only,
// never from the request's Host headers (a caller can forge those). The request
// origin is a development fallback. Null means "send no link".
export async function lessonLinkOrigin(): Promise<string | null> {
  let requestOrigin: string | null = null;
  try {
    const h = await headers();
    requestOrigin = resolveOrigin({
      configured: undefined,
      host: h.get("x-forwarded-host") ?? h.get("host"),
      proto: h.get("x-forwarded-proto"),
    });
  } catch {
    // no request to read; configuration may still give an origin
  }
  return trustedOrigin(
    {
      NEXT_PUBLIC_SITE_URL: process.env.NEXT_PUBLIC_SITE_URL,
      VERCEL_PROJECT_PRODUCTION_URL: process.env.VERCEL_PROJECT_PRODUCTION_URL,
      NODE_ENV: process.env.NODE_ENV,
    },
    requestOrigin,
  );
}
