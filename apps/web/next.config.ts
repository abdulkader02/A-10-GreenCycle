import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  transpilePackages: ["@greencycle/shared"],
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "i.ibb.co",
      },
    ],
  },
};

export default nextConfig;
