import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  typescript: {
    ignoreBuildErrors: true,
  },
  reactStrictMode: false,
  images: {
    formats: ["image/avif", "image/webp"],
    qualities: [75, 80],
    remotePatterns: [
      { protocol: "https", hostname: "z-cdn.chatglm.cn" },
      { protocol: "https", hostname: "*.supabase.co" },
      { protocol: "https", hostname: "supabase.co" },
    ],
  },
  async rewrites() {
    // In local/sandbox development the admin portal (../admin-portal) runs on
    // port 3001; proxying /admin/* through this app makes both portals
    // previewable on a single origin. On Vercel each portal deploys to its own
    // domain, so the proxy is disabled there.
    if (process.env.VERCEL || process.env.DISABLE_ADMIN_PROXY === "1") return [];
    return [
      { source: "/admin", destination: "http://127.0.0.1:3001/admin" },
      { source: "/admin/:path*", destination: "http://127.0.0.1:3001/admin/:path*" },
    ];
  },
  async headers() {
    // Baseline security headers. CSP allows the Razorpay checkout (script +
    // iframe) and https images from any CDN (admin-configured image URLs).
    // 'unsafe-eval' is required by React Refresh in dev; kept uniformly for
    // simplicity — prod builds work without it, but the difference buys little.
    const csp = [
      "default-src 'self'",
      "script-src 'self' 'unsafe-inline' 'unsafe-eval' https://checkout.razorpay.com",
      "style-src 'self' 'unsafe-inline'",
      "img-src 'self' data: blob: https:",
      "font-src 'self' data:",
      "connect-src 'self'",
      "frame-src 'self' https://checkout.razorpay.com",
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
