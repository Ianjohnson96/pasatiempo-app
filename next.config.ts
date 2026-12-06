import type { NextConfig } from "next";

// Security headers. Every page: no MIME sniffing, HTTPS only, and only the
// origin (never the path or query, which can hold sign-in and manage tokens)
// sent to other sites. The private areas also refuse to be framed, so nobody
// can overlay them on another site to trick a click. The public sites
// (events, Invitational, MHI, Shootout, El Sombrero) can still be embedded.
const EVERY_PAGE = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Strict-Transport-Security", value: "max-age=31536000" },
];

const NO_FRAMING = [
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
];

const PRIVATE_PATHS = ["/admin", "/login", "/forgot", "/account", "/auth", "/lessons", "/caddie", "/merch"];
const PRIVATE_HOSTS = ["admin\\.pasatiempo\\.com", "caddie\\.pasatiempo\\.com", "merch\\.pasatiempo\\.com"];

const nextConfig: NextConfig = {
  // The merchandise program page is assembled at request time from these files.
  // Server actions accept 1 MB by default; event logos may be up to 2 MB.
  experimental: {
    serverActions: { bodySizeLimit: "3mb" },
  },
  outputFileTracingIncludes: {
    "/merch": ["./merchandise/app/src/**/*", "./merchandise/app/host/**/*"],
  },
  poweredByHeader: false,
  async headers() {
    return [
      { source: "/:path*", headers: EVERY_PAGE },
      ...PRIVATE_PATHS.flatMap((p) => [
        { source: p, headers: NO_FRAMING },
        { source: `${p}/:path*`, headers: NO_FRAMING },
      ]),
      ...PRIVATE_HOSTS.map((value) => ({
        source: "/:path*",
        has: [{ type: "host" as const, value }],
        headers: NO_FRAMING,
      })),
      // A registration's manage link carries its token in the query.
      { source: "/events/e/:slug/manage", headers: [{ key: "Referrer-Policy", value: "no-referrer" }] },
    ];
  },
};

export default nextConfig;
