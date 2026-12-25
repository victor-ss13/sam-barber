import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Self-contained server for the Docker image
  output: "standalone",
  // In development Next prints the arguments of every Server Action: names and e-mails
  // and the address of every request, which in /agendamento has the code of the link
  logging: { serverFunctions: false, incomingRequests: { ignore: [/\/agendamento\//] } },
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
      {
        // After the general rule, because the last one wins. The address is a secret
        source: "/agendamento/:path*",
        headers: [
          { key: "Referrer-Policy", value: "no-referrer" },
          { key: "Cache-Control", value: "private, no-store" },
        ],
      },
    ];
  },
};

export default nextConfig;
