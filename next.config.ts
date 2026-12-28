import type { NextConfig } from "next";

const securityHeaders = [
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(self)" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
];

const nextConfig: NextConfig = {
  // These packages load native code or Node-only APIs at runtime, so the server
  // bundle must `require` them from node_modules instead of trying to bundle them.
  // (Next externalises @prisma/client and better-sqlite3 by default; the adapter,
  // the document parsers and Stripe are ours to declare.)
  serverExternalPackages: ["@prisma/adapter-better-sqlite3", "@prisma/adapter-pg", "pg", "unpdf", "mammoth", "stripe"],
  outputFileTracingIncludes: { "/api/auth/demo": ["./prisma/seed-data/**/*"], "/api/samples": ["./prisma/seed-data/**/*"] },
  poweredByHeader: false,
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

export default nextConfig;
