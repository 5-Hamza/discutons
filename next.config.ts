import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Application de chat authentifiée : le rendu est dynamique, on n'active pas Cache Components.
  cacheComponents: false,
  images: {
    remotePatterns: [
      { protocol: "https", hostname: "utfs.io" },
      { protocol: "https", hostname: "*.ufs.sh" },
      { protocol: "https", hostname: "ufs.sh" },
    ],
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
