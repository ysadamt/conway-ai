import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",

  // Allow external images (GitHub avatars)
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "avatars.githubusercontent.com",
      },
      {
        protocol: "https",
        hostname: "github.com",
      },
    ],
  },

  // External packages for server components
  serverExternalPackages: ["better-sqlite3"],

  // Empty turbopack config to silence the warning
  turbopack: {},

  // Enable SSE streaming headers
  async headers() {
    return [
      {
        source: "/api/stream",
        headers: [
          { key: "Content-Type", value: "text/event-stream" },
          { key: "Cache-Control", value: "no-cache, no-transform" },
          { key: "Connection", value: "keep-alive" },
        ],
      },
    ];
  },
};

export default nextConfig;
