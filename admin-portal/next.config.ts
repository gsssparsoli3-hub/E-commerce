import type { NextConfig } from "next";

/**
 * Admin portal — standalone Next.js app.
 *
 * basePath logic:
 *  - On Vercel (VERCEL=1) the portal deploys to its own domain -> served from "/".
 *  - Everywhere else (local dev / the monorepo sandbox) it is reachable under
 *    "/admin" so the storefront can proxy to it (see user-portal/next.config.ts).
 */
const basePath = process.env.VERCEL ? undefined : "/admin";

const nextConfig: NextConfig = {
  basePath,
  output: "standalone",
  typescript: {
    ignoreBuildErrors: true,
  },
  reactStrictMode: false,
  images: {
    formats: ["image/avif", "image/webp"],
    remotePatterns: [
      { protocol: "https", hostname: "z-cdn.chatglm.cn" },
      { protocol: "https", hostname: "*.supabase.co" },
      { protocol: "https", hostname: "supabase.co" },
    ],
  },
  env: {
    NEXT_PUBLIC_BASE_PATH: basePath ?? "",
  },
  async headers() {
    // Baseline security headers (no checkout on the admin console → no Razorpay
    // origins needed in the CSP).
    const csp = [
      "default-src 'self'",
      "script-src 'self' 'unsafe-inline' 'unsafe-eval'",
      "style-src 'self' 'unsafe-inline'",
      "img-src 'self' data: blob: https:",
      "font-src 'self' data:",
      "connect-src 'self'",
      "object-src 'none'",
      "base-uri 'self'",
      "form-action 'self'",
      "frame-ancestors 'self'",
    ].join("; ");
    return [
      {
        source: "/:path*",
        headers: [
          { key: "Content-Security-Policy", value: csp },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
          ...(process.env.NODE_ENV === "production"
            ? [{ key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" }]
            : []),
        ],
      },
    ];
  },
};

export default nextConfig;
