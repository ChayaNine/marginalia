import type { MetadataRoute } from "next";

export default function sitemap(): MetadataRoute.Sitemap {
  return [
    { url: "https://margidoc.com/", changeFrequency: "weekly", priority: 1 },
    { url: "https://margidoc.com/pricing", changeFrequency: "weekly", priority: 0.8 },
  ];
}
