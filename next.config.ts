import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The Docker build sets BUILD_STANDALONE=1 to get a small self-contained server.
  output: process.env.BUILD_STANDALONE === "1" ? "standalone" : undefined,
  images: {
    // Source images are large PNGs; Next serves resized AVIF/WebP on demand.
    formats: ["image/avif", "image/webp"],
    minimumCacheTTL: 60 * 60 * 24 * 30,
  },
};

export default nextConfig;
