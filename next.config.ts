import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Self-contained server for the Docker image
  output: "standalone",
  // In development Next prints the arguments of every Server Action: names and e-mails
  logging: { serverFunctions: false },
  experimental: {
    // One root layout per language, so the 404 needs global-not-found
    globalNotFound: true,
    // Enables forbidden(): a real 403 when the role is not allowed
    authInterrupts: true,
    // Versions are pinned: no upgrade instructions for assistants in AGENTS.md
    agentUpgrade: false,
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
          // Demo site: also keeps API responses out of search engines
          { key: "X-Robots-Tag", value: "noindex, nofollow" },
        ],
      },
    ];
  },
};

export default nextConfig;
