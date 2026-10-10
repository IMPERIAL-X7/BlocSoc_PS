import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The problem statement markdown is read from disk at build time.
  outputFileTracingIncludes: { "/problem": ["./content/**/*"] },
};

export default nextConfig;
