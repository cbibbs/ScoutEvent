import type { NextConfig } from "next";

// The layout check's fixture build (Feature 010 design §7b, lock 1). Only
// when SCOUTEVENT_FIXTURES=1 do `page.fixture.tsx` files count as pages, and
// the build goes to its own directory so it can never overwrite or be mistaken
// for a deployable `.next`. Deployments never set the flag, so there a file
// named `page.fixture.tsx` is not a route at all.
export function configFor(env: Record<string, string | undefined>): NextConfig {
  if (env.SCOUTEVENT_FIXTURES !== "1") return {};
  return {
    pageExtensions: ["tsx", "ts", "jsx", "js", "fixture.tsx"],
    distDir: ".next-fixtures",
  };
}

const nextConfig: NextConfig = configFor(process.env);

export default nextConfig;
