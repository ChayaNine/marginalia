import type { MetadataRoute } from "next";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: [
        "/api/",
        "/chat",
        "/documents",
        "/question-sets",
        "/account",
        "/ask",
        "/login",
        "/signup",
      ],
    },
    sitemap: "https://margidoc.com/sitemap.xml",
  };
}
