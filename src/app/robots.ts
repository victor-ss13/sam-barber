import type { MetadataRoute } from "next";

// Crawling stays allowed: a crawler has to read a page to see its noindex
export default function robots(): MetadataRoute.Robots {
  return { rules: { userAgent: "*", allow: "/" } };
}
