/**
 * The vendor directory's URL (T-807): /vendors?category=catering&eventType=wedding&region=NG-LA
 * &q=jollof&page=2. Parsing is lenient: a value that isn't one of ours (a stale or hand-edited
 * link) is dropped rather than an error, so the page still lists vendors. Shared by the page,
 * GET /api/vendors and the links they build
 */
import { categoryFromSlug, categorySlug, type VendorCategory } from "./vendor-categories";
import { isRegionOf, vendorCountry } from "./vendor-countries";

export type DirectoryEventType = "WEDDING" | "BIRTHDAY" | "CORPORATE" | "OTHER";

const EVENT_TYPE_VALUES: Record<string, DirectoryEventType> = {
  wedding: "WEDDING",
  birthday: "BIRTHDAY",
  corporate: "CORPORATE",
  other: "OTHER",
};

export const DIRECTORY_EVENT_TYPES: { value: DirectoryEventType; label: string }[] = [
  { value: "WEDDING", label: "Weddings" },
  { value: "BIRTHDAY", label: "Birthdays" },
  { value: "CORPORATE", label: "Corporate events" },
  { value: "OTHER", label: "Other events" },
];

export const Q_MAX = 80;

export interface DirectoryQuery {
  category?: VendorCategory | undefined;
  eventType?: DirectoryEventType | undefined;
  country?: string | undefined;
  region?: string | undefined;
  q?: string | undefined;
  page: number;
}

type Params = Record<string, string | string[] | undefined> | URLSearchParams;

const first = (params: Params, key: string): string | undefined => {
  const value = params instanceof URLSearchParams ? params.get(key) : params[key];
  const one = Array.isArray(value) ? value[0] : value;
  return one?.trim() || undefined;
};

export function parseDirectoryQuery(params: Params): DirectoryQuery {
  const category = categoryFromSlug(first(params, "category") ?? "");
  const eventType = EVENT_TYPE_VALUES[first(params, "eventType")?.toLowerCase() ?? ""];
  const region = first(params, "region")?.toUpperCase();
  let country = first(params, "country")?.toUpperCase();
  if (country && !vendorCountry(country)) country = undefined;
  // A region implies its country; a region of another country than the one asked for is dropped
  const regionCountry = region?.split("-")[0];
  const validRegion =
    region &&
    regionCountry &&
    isRegionOf(regionCountry, region) &&
    (!country || country === regionCountry)
      ? region
      : undefined;
  const page = Number.parseInt(first(params, "page") ?? "1", 10);

  return {
    category,
    eventType,
    country: validRegion ? regionCountry : country,
    region: validRegion,
    q: first(params, "q")?.slice(0, Q_MAX),
    page: Number.isFinite(page) && page > 0 ? page : 1,
  };
}

// The directory's URL for a query; page 1 and empty filters are left out
export function directoryHref(query: Partial<DirectoryQuery>): string {
  const params = new URLSearchParams();
  if (query.category) params.set("category", categorySlug(query.category));
  if (query.eventType) params.set("eventType", query.eventType.toLowerCase());
  // The region says which country; only a country on its own needs the parameter
  if (query.country && !query.region) params.set("country", query.country);
  if (query.region) params.set("region", query.region);
  if (query.q) params.set("q", query.q);
  if (query.page && query.page > 1) params.set("page", String(query.page));
  const search = params.toString();
  return search ? `/vendors?${search}` : "/vendors";
}

// A narrower query is one with any filter: an empty result then means "none here yet"
export const hasFilters = (query: DirectoryQuery): boolean =>
  Boolean(query.category || query.eventType || query.country || query.region || query.q);
