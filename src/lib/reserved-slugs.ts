/**
 * Words a public URL segment can't be (T-804): pages that live, or may one day live, beside
 * /e/[slug] and /vendors/[slug] ("/vendors/new", "/e/api"), and words that would make a page
 * look official. Shared by event and vendor slugs: generated slugs skip them, and a vendor
 * choosing their own address gets an error
 */
export const RESERVED_SLUGS: ReadonlySet<string> = new Set([
  "about",
  "account",
  "admin",
  "api",
  "attendly",
  "auth",
  "calendar",
  "categories",
  "category",
  "contact",
  "dashboard",
  "delete",
  "door",
  "e",
  "edit",
  "events",
  "help",
  "i",
  "login",
  "logout",
  "new",
  "official",
  "operator",
  "privacy",
  "profile",
  "register",
  "search",
  "settings",
  "signup",
  "sitemap",
  "staff",
  "support",
  "terms",
  "uploads",
  "vendors",
]);

export const isReservedSlug = (slug: string): boolean => RESERVED_SLUGS.has(slug);
