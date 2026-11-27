import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  basePath: "/permaculture/app",
  output: "export",
  images: { unoptimized: true },
};

export default nextConfig;
