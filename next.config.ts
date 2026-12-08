import type { NextConfig } from "next";

// Static export for GitHub Pages. The site lives under /<repo>/ there, so the CI build sets
// NEXT_PUBLIC_BASE_PATH=/zzz-guide; locally it is empty.
const basePath = process.env.NEXT_PUBLIC_BASE_PATH || undefined;

const nextConfig: NextConfig = {
  output: "export",
  trailingSlash: true, // Pages serves folder/index.html, so every route gets its own folder
  basePath, // cacheComponents / partialPrefetching are off: Next refuses them with static export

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
