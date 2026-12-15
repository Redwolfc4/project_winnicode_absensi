import type { MetadataRoute } from "next";

const baseUrl = (process.env.NEXT_PUBLIC_BASE_URL ?? "http://localhost:3000").replace(/\/+$/, "");

export default function sitemap(): MetadataRoute.Sitemap {
  const now = new Date();
  return [
    { url: `${baseUrl}/`, lastModified: now, changeFrequency: "always", priority: 1 },
    { url: `${baseUrl}/sign-in`, lastModified: now, changeFrequency: "daily", priority: 0.8 },
    {
      url: `${baseUrl}/sign-in/forget`,
      lastModified: now,
      changeFrequency: "weekly",
      priority: 0.64,
    },
  ];
}
