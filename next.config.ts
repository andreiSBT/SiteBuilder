import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The Agent SDK starts the Claude Code program, which npm keeps in a package per
  // platform. The SDK works out its name as it runs, so the build can't see that it's
  // needed and left it behind: every request on the live site would have failed.
  outputFileTracingIncludes: {
    "/api/ai/*": ["./node_modules/@anthropic-ai/claude-agent-sdk-linux-x64/**/*"],
  },
  // Kept by nobody, or a mended one wouldn't reach the people who have a broken one.
  async headers() {
    return [
      {
        source: "/sw.js",
        headers: [{ key: "Cache-Control", value: "no-cache, no-store, must-revalidate" }],
      },
    ];
  },
};

export default nextConfig;
