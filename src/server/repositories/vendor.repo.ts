/**
 * Vendor repository (T-802)
 * All Prisma reads and writes for vendor profiles and the public directory. Who may change a
 * profile is the callers' business (requireVendorProfile(), requireOperator()); what the public
 * may see is decided here, in publicVendorWhere()
 */
import "server-only";
import { createHash, randomBytes } from "node:crypto";
import {
  Prisma,
  type EventType,
  type VendorBusinessKind,
  type VendorCategory,
  type VendorProfile as VendorProfileRow,
  type VendorStatus,
} from "@prisma/client";
import { prisma } from "@/server/db/client";
import { vendorCountry } from "@/lib/vendor-countries";
import type { RatingSummary } from "@/lib/vendor-reviews";
import { vendorReviewRepo } from "./vendor-review.repo";

export type VendorProfile = VendorProfileRow;
export type { VendorBusinessKind, VendorCategory, VendorStatus };

export const VENDORS_PER_PAGE = 10;

export const hashCalendarToken = (token: string) =>
  createHash("sha256").update(token).digest("hex");

// What the vendor fills in; id, userId, currency (from the country) and timestamps are managed here
export interface VendorProfileInput {
  slug: string;
  businessName: string;
  businessKind: VendorBusinessKind;
  registrationNumber?: string | null | undefined;
  category: VendorCategory;
  secondaryCategories?: VendorCategory[] | undefined;
  specialty?: string | null | undefined;
  description?: string | undefined;
  country: string;
  region: string;
  serviceArea?: string | null | undefined;
  priceBand?: number | null | undefined;
  eventTypes?: EventType[] | undefined;
  phone?: string | null | undefined;
  whatsapp?: string | null | undefined;
  website?: string | null | undefined;
  instagram?: string | null | undefined;
  contactEmail?: string | null | undefined;
  showPhonePublicly?: boolean | undefined;
  // The terms accepted at registration (T-803)
  termsVersion: string;
  termsAcceptedAt: Date;
}

// Any subset of the fields plus the review state, which T-804, T-806 and T-813 move along.
// Undefined (or missing) leaves a field unchanged; null clears an optional one
export type VendorProfileUpdate = { [K in keyof VendorProfileInput]?: VendorProfileInput[K] } & {
  slugChangedAt?: Date | undefined;
  // The calendar's "Show my availability publicly" (T-810)
  showAvailability?: boolean | undefined;
  status?: VendorStatus | undefined;
  verifiedAt?: Date | null | undefined;
  verifiedByUserId?: string | null | undefined;
  publishedAt?: Date | null | undefined;
};

// Who is looking at a profile: its owner and operators also see it unpublished
export interface VendorViewer {
  userId: string;
  isOperator: boolean;
}

export interface VendorFilters {
  category?: VendorCategory | undefined;
  eventType?: EventType | undefined;
  country?: string | undefined;
  region?: string | undefined;
  // Matched against the business name, specialty, service area and description
  q?: string | undefined;
}

// What a directory card or homepage tile shows: nothing private (contacts, documents, review state)
export interface VendorCard {
  id: string;
  slug: string;
  businessName: string;
  category: VendorCategory;
  specialty: string | null;
  country: string;
  region: string;
  currency: string;
  priceBand: number | null;
  verifiedAt: Date | null;
  // The description's first sentence or so (excerptOf())
  excerpt: string;
  // The first gallery image, served at /uploads/<id>.webp; null without one
  coverImageId: string | null;
  // In an active placement for the filtered category (T-807's "Sponsored" label)
  sponsored: boolean;
  // Visible reviews (T-817); null without any
  rating: RatingSummary | null;
}

export interface VendorPage {
  vendors: VendorCard[];
  total: number;
  page: number;
  pageCount: number;
}

export interface PlacedVendor {
  // The homepage tab the placement is in
  category: VendorCategory;
  vendor: VendorCard;
}

const cardSelect = {
  id: true,
  slug: true,
  businessName: true,
  category: true,
  specialty: true,
  country: true,
  region: true,
  currency: true,
  priceBand: true,
  verifiedAt: true,
  description: true,
  images: { select: { id: true }, orderBy: [{ position: "asc" }, { createdAt: "asc" }], take: 1 },
} satisfies Prisma.VendorProfileSelect;

const EXCERPT_LENGTH = 140;

// The description's start for a card: whole words, an ellipsis when cut
export function excerptOf(description: string, length = EXCERPT_LENGTH): string {
  const text = description.replace(/\s+/g, " ").trim();
  if (text.length <= length) return text;
  const cut = text.slice(0, length + 1);
  const lastSpace = cut.lastIndexOf(" ");
  return `${(lastSpace > length / 2 ? cut.slice(0, lastSpace) : text.slice(0, length)).replace(/[\s,;:.!?-]+$/, "")}…`;
}

type CardRow = Prisma.VendorProfileGetPayload<{ select: typeof cardSelect }>;

const toCard = ({ images, description, ...row }: CardRow, sponsored = false): VendorCard => ({
  ...row,
  excerpt: excerptOf(description),
  coverImageId: images[0]?.id ?? null,
  sponsored,
  rating: null,
});

// The cards with their review summaries, in one query
async function withRatings<T extends { id: string; rating: RatingSummary | null }>(
  cards: T[],
  now: Date,
): Promise<T[]> {
  const summaries = await vendorReviewRepo.summaries(
    cards.map(({ id }) => id),
    now,
  );
  return cards.map((card) => ({ ...card, rating: summaries.get(card.id) ?? null }));
}

/**
 * Listed publicly: PUBLISHED, and the owner's account isn't banned (T-703). A ban hides the
 * listing without touching its status, so lifting the ban (or its expiry) brings it back
 */
export const publicVendorWhere = (now = new Date()): Prisma.VendorProfileWhereInput => ({
  status: "PUBLISHED",
  user: { OR: [{ banned: false }, { banned: null }, { banExpires: { lte: now } }] },
});

// An active placement covers now: startsAt <= now < endsAt
const activePlacementWhere = (now: Date): Prisma.VendorPlacementWhereInput => ({
  startsAt: { lte: now },
  endsAt: { gt: now },
});

function filterWhere(filters: VendorFilters): Prisma.VendorProfileWhereInput[] {
  const where: Prisma.VendorProfileWhereInput[] = [];
  const { category, eventType, country, region } = filters;
  if (category) {
    where.push({ OR: [{ category }, { secondaryCategories: { has: category } }] });
  }
  if (eventType) where.push({ eventTypes: { has: eventType } });
  if (country) where.push({ country });
  if (region) where.push({ region });
  const q = filters.q?.trim();
  if (q) {
    const contains = { contains: q, mode: "insensitive" } as const;
    where.push({
      OR: [
        { businessName: contains },
        { specialty: contains },
        { serviceArea: contains },
        { description: contains },
      ],
    });
  }
  return where;
}

// The currency always follows the country; an unsupported country is a validation gap upstream
function currencyFor(country: string): string {
  const supported = vendorCountry(country);
  if (!supported) throw new Error(`Vendors can't list from ${country} yet`);
  return supported.currency;
}

// Prisma rejects explicit undefined fields, but parsed request bodies often contain them
type Defined<T> = { [K in keyof T]: Exclude<T[K], undefined> };
const withoutUndefined = <T extends object>(fields: T) =>
  Object.fromEntries(
    Object.entries(fields).filter(([, value]) => value !== undefined),
  ) as Defined<T>;

// Prisma's "record to update does not exist"; other errors are real failures
const isNotFound = (error: unknown) =>
  error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2025";

// Fisher-Yates: the homepage shows placed vendors in a new order on every request
function shuffle<T>(items: T[]): T[] {
  for (let i = items.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [items[i], items[j]] = [items[j]!, items[i]!];
  }
  return items;
}

/**
 * Lock the profile's row for the rest of the transaction and return its status (undefined if
 * it's gone). Every write that checks the profile's state first (gallery, documents, publish,
 * review) takes it, so two such writes never decide on the same stale state
 */
export async function lockVendorProfile(
  tx: Prisma.TransactionClient,
  id: string,
): Promise<VendorStatus | undefined> {
  const [row] = await tx.$queryRaw<{ status: VendorStatus }[]>`
    SELECT "status"::text AS "status" FROM "vendor_profiles" WHERE "id" = ${id} FOR UPDATE`;
  return row?.status;
}

export const vendorRepo = {
  /**
   * A DRAFT profile for the account. Throws Prisma's P2002 when the account already has one
   * (userId) or the slug is taken (slug), for the caller to tell apart
   */
  async create(userId: string, input: VendorProfileInput): Promise<VendorProfile> {
    return prisma.vendorProfile.create({
      data: { ...withoutUndefined(input), userId, currency: currencyFor(input.country) },
    });
  },

  // Where vendor emails go when the profile has no contact email: the owner's account address
  async ownerEmail(userId: string): Promise<string | undefined> {
    return (
      (await prisma.user.findUnique({ where: { id: userId }, select: { email: true } }))?.email ??
      undefined
    );
  },

  async findById(id: string): Promise<VendorProfile | undefined> {
    return (await prisma.vendorProfile.findUnique({ where: { id } })) ?? undefined;
  },

  // The account's own profile, whatever its status
  async getByUserId(userId: string): Promise<VendorProfile | undefined> {
    return (await prisma.vendorProfile.findUnique({ where: { userId } })) ?? undefined;
  },

  /**
   * The profile at /vendors/[slug]: the public sees it only while it's listed publicly; its
   * owner and operators see it in any status (with a "Preview, not published" banner, T-808)
   */
  async getBySlug(slug: string, viewer?: VendorViewer | null): Promise<VendorProfile | undefined> {
    const profile = await prisma.vendorProfile.findUnique({ where: { slug } });
    if (!profile) return undefined;
    if (viewer && (viewer.isOperator || viewer.userId === profile.userId)) return profile;

    const listed = await prisma.vendorProfile.count({
      where: { AND: [{ id: profile.id }, publicVendorWhere()] },
    });
    return listed > 0 ? profile : undefined;
  },

  /**
   * Undefined when the profile is gone, or with `onlyIf` when its status has moved on since the
   * caller read it (an operator suspended it meanwhile), so a status change never overwrites one
   */
  async update(
    id: string,
    updates: VendorProfileUpdate,
    onlyIf?: { status: VendorStatus },
  ): Promise<VendorProfile | undefined> {
    const data = withoutUndefined(updates);
    try {
      return await prisma.vendorProfile.update({
        where: { id, ...(onlyIf ? { status: onlyIf.status } : {}) },
        data: updates.country ? { ...data, currency: currencyFor(updates.country) } : data,
      });
    } catch (error) {
      if (isNotFound(error)) return undefined;
      throw error;
    }
  },

  /**
   * Turns on the vendor's calendar feed (T-816), or replaces its link: the old link stops
   * working. Returns the token for the vendor to copy; only its hash is kept
   */
  async newCalendarToken(id: string, now = new Date()): Promise<string> {
    const token = randomBytes(32).toString("base64url");
    await prisma.vendorProfile.update({
      where: { id },
      data: { calendarTokenHash: hashCalendarToken(token), calendarFeedCreatedAt: now },
    });
    return token;
  },

  async clearCalendarToken(id: string): Promise<void> {
    await prisma.vendorProfile.update({
      where: { id },
      data: { calendarTokenHash: null, calendarFeedCreatedAt: null },
    });
  },

  // The profile whose calendar feed this is, unless its owner is banned
  async getByCalendarToken(token: string, now = new Date()): Promise<VendorProfile | undefined> {
    return (
      (await prisma.vendorProfile.findFirst({
        where: {
          calendarTokenHash: hashCalendarToken(token),
          user: { OR: [{ banned: false }, { banned: null }, { banExpires: { lte: now } }] },
        },
      })) ?? undefined
    );
  },

  /**
   * Publish the profile once `check` passes: it gets the profile and its image count, read
   * under a lock on the row (the one vendorImageRepo's writes take), and throws to refuse.
   * Undefined if the profile is gone
   */
  async publish(
    id: string,
    now: Date,
    check: (profile: VendorProfile, imageCount: number) => void,
  ): Promise<VendorProfile | undefined> {
    return prisma.$transaction(async (tx) => {
      if (!(await lockVendorProfile(tx, id))) return undefined;
      const profile = await tx.vendorProfile.findUniqueOrThrow({ where: { id } });
      check(profile, await tx.vendorImage.count({ where: { vendorId: id } }));
      return tx.vendorProfile.update({
        where: { id },
        data: { status: "PUBLISHED", publishedAt: now },
      });
    });
  },

  // Every publicly listed profile's address, for the sitemap (T-807)
  async listPublicSlugs(now = new Date()): Promise<{ slug: string; updatedAt: Date }[]> {
    return prisma.vendorProfile.findMany({
      where: publicVendorWhere(now),
      select: { slug: true, updatedAt: true },
      orderBy: { publishedAt: "desc" },
    });
  },

  // Gallery images (T-805): publishing needs at least one
  async countImages(vendorId: string): Promise<number> {
    return prisma.vendorImage.count({ where: { vendorId } });
  },

  /**
   * The public directory (T-807), 10 per page. With a category filter, vendors with an active
   * placement in that category come first (marked sponsored); otherwise, and within each group,
   * the most recently published first
   */
  async list(filters: VendorFilters, page: number, now = new Date()): Promise<VendorPage> {
    const base: Prisma.VendorProfileWhereInput = {
      AND: [publicVendorWhere(now), ...filterWhere(filters)],
    };
    const orderBy = [
      { publishedAt: "desc" },
      { id: "asc" },
    ] satisfies Prisma.VendorProfileOrderByWithRelationInput[];

    const placedIds = filters.category
      ? (
          await prisma.vendorPlacement.findMany({
            where: { category: filters.category, ...activePlacementWhere(now) },
            select: { vendorId: true },
            distinct: ["vendorId"],
          })
        ).map(({ vendorId }) => vendorId)
      : [];
    const sponsoredWhere = { AND: [base, { id: { in: placedIds } }] };
    const othersWhere = { AND: [base, { id: { notIn: placedIds } }] };

    const [sponsoredTotal, othersTotal] = await Promise.all([
      placedIds.length ? prisma.vendorProfile.count({ where: sponsoredWhere }) : 0,
      prisma.vendorProfile.count({ where: othersWhere }),
    ]);
    const total = sponsoredTotal + othersTotal;
    const pageCount = Math.max(1, Math.ceil(total / VENDORS_PER_PAGE));
    const current = Math.min(Math.max(1, Math.floor(page) || 1), pageCount);
    const offset = (current - 1) * VENDORS_PER_PAGE;

    // The page is the sponsored list followed by the rest: take from each as the offset falls
    const sponsoredTake = Math.max(0, Math.min(VENDORS_PER_PAGE, sponsoredTotal - offset));
    const [sponsored, others] = await Promise.all([
      sponsoredTake
        ? prisma.vendorProfile.findMany({
            where: sponsoredWhere,
            select: cardSelect,
            orderBy,
            skip: offset,
            take: sponsoredTake,
          })
        : [],
      sponsoredTake < VENDORS_PER_PAGE
        ? prisma.vendorProfile.findMany({
            where: othersWhere,
            select: cardSelect,
            orderBy,
            skip: Math.max(0, offset - sponsoredTotal),
            take: VENDORS_PER_PAGE - sponsoredTake,
          })
        : [],
    ]);

    return {
      vendors: await withRatings(
        [...sponsored.map((row) => toCard(row, true)), ...others.map((row) => toCard(row))],
        now,
      ),
      total,
      page: current,
      pageCount,
    };
  },

  /**
   * Who is on the homepage now (T-809): every publicly listed vendor with an active placement,
   * in one category's tab or in all of them, in random order per call. A vendor placed in two
   * categories appears once per category; overlapping placements in one category count once
   */
  async listPlacedNow(category?: VendorCategory, now = new Date()): Promise<PlacedVendor[]> {
    const placements = await prisma.vendorPlacement.findMany({
      where: {
        ...activePlacementWhere(now),
        ...(category ? { category } : {}),
        vendor: publicVendorWhere(now),
      },
      select: { category: true, vendor: { select: cardSelect } },
      distinct: ["vendorId", "category"],
    });
    const summaries = await vendorReviewRepo.summaries(
      [...new Set(placements.map(({ vendor }) => vendor.id))],
      now,
    );
    return shuffle(
      placements.map((placement) => ({
        category: placement.category,
        vendor: {
          ...toCard(placement.vendor, true),
          rating: summaries.get(placement.vendor.id) ?? null,
        },
      })),
    );
  },
};
