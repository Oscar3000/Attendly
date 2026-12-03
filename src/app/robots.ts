import type { MetadataRoute } from "next";
import { absoluteUrl } from "@/lib/utils";

/**
 * Crawlers may read the public pages (T-807). Private pages say noindex themselves (event pages,
 * tickets, door links); these paths are also kept out so crawlers don't spend time on them
 */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: ["/dashboard", "/api/", "/e/", "/door/", "/staff-invite/", "/account"],
    },
    sitemap: absoluteUrl("/sitemap.xml"),
  };
}
