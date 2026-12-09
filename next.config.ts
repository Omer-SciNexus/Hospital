import type { NextConfig } from "next";

/**
 * Sent with every page. A full Content-Security-Policy for scripts needs nonces from the
 * middleware; until then this policy only sets the parts that can't break the app.
 */
const securityHeaders = [
  // Browsers that saw the site over https keep using https for 2 years (ignored over http).
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
  // No other site may show our pages in a frame (clickjacking).
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Content-Security-Policy", value: "frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'" },
  // Files are used as the type the server says, never guessed.
  { key: "X-Content-Type-Options", value: "nosniff" },
  // Other sites see only our domain, never full addresses (they can hold ids or codes).
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  // Features the app does not use are switched off for every page.
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=()" },
];

const nextConfig: NextConfig = {
  // The Docker build sets BUILD_STANDALONE=1 to get a small self-contained server.
  output: process.env.BUILD_STANDALONE === "1" ? "standalone" : undefined,
  // Do not tell the world which framework runs the site.
  poweredByHeader: false,
  images: {
    // Source images are large PNGs; Next serves resized AVIF/WebP on demand.
    formats: ["image/avif", "image/webp"],
    minimumCacheTTL: 60 * 60 * 24 * 30,
  },
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

export default nextConfig;
