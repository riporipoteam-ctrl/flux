import type { NextConfig } from "next";

const isGitHubPages = process.env.GITHUB_PAGES === "true";
const isCapacitor = process.env.CAPACITOR_BUILD === "true";
const isCustomDomain = process.env.CUSTOM_DOMAIN === "true";
const isStaticExport = isGitHubPages || isCapacitor;
const repositoryName = process.env.GITHUB_REPOSITORY?.split("/")[1] ?? "flux";
const basePath = process.env.PREVIEW_BASE_PATH ?? ((isGitHubPages && !isCustomDomain) ? `/${repositoryName}` : "");

const nextConfig: NextConfig = {
  env: {
    NEXT_PUBLIC_BASE_PATH: basePath,
  },
  ...(isStaticExport
    ? {
        output: "export" as const,
        trailingSlash: true,
        ...(basePath ? { basePath, assetPrefix: `${basePath}/` } : {}),
      }
    : {}),
  serverExternalPackages: [],
  images: {
    unoptimized: isStaticExport,
    remotePatterns: [
      { protocol: "https", hostname: "firebasestorage.googleapis.com" },
      { protocol: "https", hostname: "**.googleusercontent.com" },
      { protocol: "https", hostname: "lh3.googleusercontent.com" },
      { protocol: "https", hostname: "media.giphy.com" },
      { protocol: "https", hostname: "i.giphy.com" },
      { protocol: "https", hostname: "img.ripo-ripoteam.workers.dev" },
      { protocol: "https", hostname: "**.ripo-ripoteam.workers.dev" },
      { protocol: "https", hostname: "img.recflare.net" },
    ],
  },
  webpack: (config) => {
    config.externals = config.externals || [];
    return config;
  },
};

export default nextConfig;
