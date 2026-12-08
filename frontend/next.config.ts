import type { NextConfig } from "next";

// Prevent ws from using Webpack-stubbed bufferutil which causes "bufferUtil.mask is not a function"
process.env.WS_NO_BUFFER_UTIL = "true";

/**
 * All /api/* HTTP traffic is forwarded to the Express backend (see backend/README.md).
 * The browser still calls /api on this origin, so the session cookie works without CORS.
 * Override with API_URL; set API_URL= (empty) only if you intentionally disable forwarding.
 */
// Default to the local Express API. Set API_URL= to disable forwarding (not recommended).
const API_URL = (process.env.API_URL ?? "http://localhost:4000").replace(/\/$/, "") || "";
// WebSocket upgrades (/ws/plivo, /ws/listen) are NOT rewritten - point Plivo/ngrok at the backend.
const MOVED_TO_BACKEND = [
  "/api/:path*",
];

const nextConfig: NextConfig = {
  async rewrites() {
    if (!API_URL) return [];
    return {
      // beforeFiles: take precedence over the matching src/app/api route files
      beforeFiles: MOVED_TO_BACKEND.map((source) => ({ source, destination: `${API_URL}${source}` })),
      afterFiles: [],
      fallback: [],
    };
  },
  // server.js sets NEXT_DIST_DIR=.next-bridge in dev so its webpack output never
  // collides with `next dev --turbopack` in .next.
  distDir: process.env.NEXT_DIST_DIR || ".next",
  serverExternalPackages: [
    "ws",
    "bufferutil",
    "utf-8-validate",
    "@google/genai",
  ],
  experimental: {
    serverActions: { allowedOrigins: ["localhost:3000", "salesos.difmo.com"] },
  },
  webpack: (config, { isServer }) => {
    if (isServer) {
      config.externals = config.externals || [];
      if (Array.isArray(config.externals)) {
        config.externals.push("bufferutil", "utf-8-validate", "ws");
      }
    }
    return config;
  },
};

export default nextConfig;
