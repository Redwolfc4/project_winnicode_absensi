import type { NextConfig } from "next";

const rustApiUrl = process.env.RUST_API_URL || "http://127.0.0.1:8080";

const nextConfig: NextConfig = {
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "images.unsplash.com",
        pathname: "/photo-1522071820081-009f0129c71c",
        search: "?auto=format&fit=crop&w=1600&q=80",
      },
      {
        protocol: "https",
        hostname: "images.unsplash.com",
        pathname: "/photo-1600880292203-757bb62b4baf",
        search: "?auto=format&fit=crop&w=1600&q=80",
      },
      {
        protocol: "https",
        hostname: "images.unsplash.com",
        pathname: "/photo-1551288049-bebda4e38f71",
        search: "?auto=format&fit=crop&w=1600&q=80",
      },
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
  async rewrites() {
    return [
      {
        source: "/api/:path*",
        destination: `${rustApiUrl}/api/:path*`,
      },
    ];
  },
};

export default nextConfig;
