import type { NextConfig } from "next";
import { securityHeaders } from "./src/lib/security-headers.ts";

const nextConfig: NextConfig = {
  // Don't let `next dev` generate AGENTS.md; the repo keeps its own thin AGENTS.md/CLAUDE.md pointers to instructions.md.
  agentRules: false,
  poweredByHeader: false,
  serverExternalPackages: ["pg"],
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders() }];
  },
};

export default nextConfig;
