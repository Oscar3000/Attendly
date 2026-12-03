import type { MetadataRoute } from "next";
import { vendorRepo } from "@/server/repositories/vendor.repo";
import { absoluteUrl } from "@/lib/utils";

// Built per request: vendors publish and unpublish at any time, and the build has no database
export const dynamic = "force-dynamic";

/**
 * The pages meant to be found (T-807): the landing page, the vendor directory, every listed
 * vendor, and the legal pages. Event pages, tickets and dashboards are private and left out
 */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const vendors = await vendorRepo.listPublicSlugs();
  return [
    { url: absoluteUrl("/"), changeFrequency: "weekly", priority: 1 },
    { url: absoluteUrl("/vendors"), changeFrequency: "daily", priority: 0.9 },
    ...vendors.map(({ slug, updatedAt }) => ({
      url: absoluteUrl(`/vendors/${slug}`),
      lastModified: updatedAt,
      changeFrequency: "weekly" as const,
      priority: 0.7,
    })),
    { url: absoluteUrl("/privacy"), changeFrequency: "yearly", priority: 0.2 },
    { url: absoluteUrl("/terms"), changeFrequency: "yearly", priority: 0.2 },
  ];
}
