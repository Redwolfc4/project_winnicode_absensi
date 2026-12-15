import type { NextConfig } from "next";

const rustApiUrl = process.env.RUST_API_URL || "http://127.0.0.1:8080";

const nextConfig: NextConfig = {
  // Jangan mengumumkan framework di header respons.
  poweredByHeader: false,
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(self), microphone=(), geolocation=(self)" },
        ],
      },
    ];
  },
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
      // Foto landing dari bucket MinIO (NEXT_PUBLIC_LANDING_ASSET_BASE),
      // mis. http://localhost:9000/absensiku/landing — lihat
      // scripts/upload-landing-assets.sh.
      {
        protocol: "http",
        hostname: "localhost",
        port: "9000",
        pathname: "/absensiku/landing/**",
      },
      {
        protocol: "https",
        hostname: "localhost",
        port: "9000",
        pathname: "/absensiku/landing/**",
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
