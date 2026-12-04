import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { OperatorRole } from "@/lib/operator-roles";
import { prisma } from "@/server/db/client";
import type { Email } from "@/server/email/send-email";
import type { CurrentUser } from "@/server/auth/current-user";
import { vendorRepo, type VendorProfile } from "@/server/repositories/vendor.repo";
import { vendorReviewRepo } from "@/server/repositories/vendor-review.repo";
import { writeReview } from "@/server/vendors/vendor-reviews";
import { ReduxProvider } from "@/store/ReduxProvider";
import { sessionCookieFor, stubAuthEnv } from "../../../../../tests/helpers/auth";
import { hideReview, unhideReview } from "./actions";
import OperatorVendorPage from "./[vendorId]/page";
import VendorReviewsPage from "../../vendor/reviews/page";
import VendorPage from "../../../vendors/[slug]/page";

const browser = vi.hoisted(() => ({ cookie: "" }));
vi.mock("next/headers", () => ({
  headers: async () => new Headers(browser.cookie ? { cookie: browser.cookie } : {}),
}));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("next/navigation", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/navigation")>()),
  usePathname: () => "/dashboard/vendor/reviews",
  useRouter: () => ({ push: () => {}, refresh: () => {} }),
}));
const outbox = vi.hoisted(() => [] as Email[]);
vi.mock("@/server/email/send-email", () => ({
  canSendEmail: () => true,
  sendEmail: async (email: Email) => {
    outbox.push(email);
  },
}));

beforeAll(() => {
  stubAuthEnv();
});

beforeEach(() => {
  browser.cookie = "";
  outbox.length = 0;
});

const DAY = 24 * 60 * 60 * 1000;

async function signIn(email: string, role?: OperatorRole) {
  browser.cookie = await sessionCookieFor(email);
  outbox.length = 0;
  return prisma.user.update({
    where: { email },
    data: { emailVerified: true, ...(role ? { role } : {}) },
  });
}

// A published vendor owned by `ownerId`, or by a new account; nobody's signed in as it
async function aVendor(ownerId?: string): Promise<VendorProfile> {
  const owner =
    ownerId ??
    (
      await prisma.user.create({
        data: { id: crypto.randomUUID(), name: "Kay", email: `owner-${crypto.randomUUID()}@x.ng` },
      })
    ).id;
  const profile = await vendorRepo.create(owner, {
    slug: `dj-${crypto.randomUUID().slice(0, 8)}`,
    businessName: "DJ Kaycee",
    businessKind: "SOLE_TRADER",
    category: "DJ_MUSIC",
    description: "Afrobeats, amapiano and old school.",
    country: "NG",
    region: "NG-LA",
    termsVersion: "test",
    termsAcceptedAt: new Date(),
  });
  return (await vendorRepo.update(profile.id, {
    status: "PUBLISHED",
    verifiedAt: new Date(),
    publishedAt: new Date(),
  }))!;
}

// An account (created `ageDays` ago) and its review of the vendor
async function aReview(vendor: VendorProfile, name: string, ageDays = 400, at = new Date()) {
  const author = await prisma.user.create({
    data: {
      id: crypto.randomUUID(),
      name,
      email: `${crypto.randomUUID()}@example.com`,
      emailVerified: true,
      createdAt: new Date(at.getTime() - ageDays * DAY),
    },
  });
  const review = await prisma.vendorReview.create({
    data: {
      vendorId: vendor.id,
      authorUserId: author.id,
      rating: 2,
      text: `An honest review of the night by ${name}.`,
      createdAt: at,
    },
  });
  return { author, review };
}

const form = (reason: string) => {
  const data = new FormData();
  data.set("reason", reason);
  return data;
};
const digestOf = (promise: Promise<unknown>) =>
  promise.then(
    () => "resolved",
    (error: { digest?: string }) => error.digest ?? String(error),
  );
const publicPage = async (slug: string) =>
  renderToStaticMarkup(
    createElement(ReduxProvider, null, await VendorPage({ params: Promise.resolve({ slug }) })),
  );

describe("hiding a review (T-817c)", () => {
  it("takes it off the page and rating, audited; its author still sees it with the reason", async () => {
    const vendor = await aVendor();
    const { author, review } = await aReview(vendor, "Bola Ige");
    await aReview(vendor, "Ada Obi");
    const admin = await signIn("admin@attendly.ng", "admin");

    const result = await hideReview(review.id, {}, form("Personal attack on the owner"));

    expect(result).toEqual({ done: "Hidden." });
    const audit = await prisma.operatorAction.findFirstOrThrow();
    expect(audit).toMatchObject({
      operatorId: admin.id,
      targetType: "REVIEW",
      targetId: review.id,
      action: "review.hide",
      note: "Personal attack on the owner",
      metadata: { vendorId: vendor.id, authorUserId: author.id },
    });
    expect((await vendorReviewRepo.summaries([vendor.id])).get(vendor.id)?.count).toBe(1);
    // A second hide finds it already hidden
    expect(await hideReview(review.id, {}, form("Again"))).toHaveProperty("error");

    browser.cookie = "";
    const anyone = await publicPage(vendor.slug);
    expect(anyone).not.toContain("review of the night by Bola Ige");
    expect(anyone).toContain("review of the night by Ada Obi");

    browser.cookie = await sessionCookieFor("bola-again@example.com");
    await prisma.session.updateMany({
      where: { user: { email: "bola-again@example.com" } },
      data: { userId: author.id },
    });
    const theirs = await publicPage(vendor.slug);
    expect(theirs).toContain("review of the night by Bola Ige");
    expect(theirs).toContain("Only you can see this review.");
    expect(theirs).toContain("Personal attack on the owner");
  });

  it("shows it to the vendor marked hidden, with no reply, and the reason stays private", async () => {
    const owner = await signIn("kay@example.com");
    const vendor = await aVendor(owner.id);
    const { review } = await aReview(vendor, "Bola Ige");
    await prisma.vendorReview.update({
      where: { id: review.id },
      data: { hiddenAt: new Date(), hiddenReason: "Not about this vendor" },
    });

    const html = renderToStaticMarkup(
      createElement(ReduxProvider, null, await VendorReviewsPage()),
    );

    expect(html).toContain("Hidden by Attendly");
    expect(html).not.toContain("Post reply");
    expect(html).not.toContain("Not about this vendor");
    expect(html).toContain("No reviews yet");
  });

  it("shows it again, audited", async () => {
    const vendor = await aVendor();
    const { review } = await aReview(vendor, "Bola Ige");
    await signIn("owner@attendly.ng", "owner");
    await hideReview(review.id, {}, form("Spam"));

    expect(await unhideReview(review.id)).toEqual({ done: "Shown again." });

    const saved = await prisma.vendorReview.findUniqueOrThrow({ where: { id: review.id } });
    expect(saved).toMatchObject({ hiddenAt: null, hiddenReason: null });
    expect(
      (await prisma.operatorAction.findMany({ orderBy: { createdAt: "asc" } })).map(
        ({ action }) => action,
      ),
    ).toEqual(["review.hide", "review.unhide"]);
  });

  it("needs a reason, and refuses support and an operator's own business", async () => {
    const vendor = await aVendor();
    const { review } = await aReview(vendor, "Bola Ige");
    await signIn("admin@attendly.ng", "admin");
    expect(await hideReview(review.id, {}, form("  "))).toHaveProperty("error");

    await signIn("support@attendly.ng", "support");
    expect(await digestOf(hideReview(review.id, {}, form("Spam")))).toContain("404");
    const page = renderToStaticMarkup(
      await OperatorVendorPage({ params: Promise.resolve({ vendorId: vendor.id }) }),
    );
    expect(page).toContain("review of the night by Bola Ige");
    expect(page).not.toContain("Hide this review");

    const admin = await signIn("admin2@attendly.ng", "admin");
    const own = await aVendor(admin.id);
    const { review: ownReview } = await aReview(own, "Fan");
    expect(await hideReview(ownReview.id, {}, form("Mean"))).toEqual({
      error: "This review is of your own business. Another operator must moderate it.",
    });
    expect(await prisma.vendorReview.count({ where: { hiddenAt: { not: null } } })).toBe(0);
  });
});

describe("the new-accounts flag (T-817c)", () => {
  const author = (user: { id: string }) =>
    ({ ...user, emailVerified: true }) as unknown as CurrentUser;
  const review = { rating: 5, text: "Best DJ in Lagos, everyone danced!", eventVendorId: null };
  const outside = { ...review, eventDate: "2026-11-01", eventType: "WEDDING" as const };

  async function newAccount(name: string) {
    return prisma.user.create({
      data: { id: crypto.randomUUID(), name, email: `${crypto.randomUUID()}@example.com` },
    });
  }

  it("emails the report staff once when a third new account reviews within a week", async () => {
    await signIn("support@attendly.ng", "support");
    await signIn("owner@attendly.ng", "owner");
    browser.cookie = "";
    const vendor = await aVendor();

    for (const name of ["One", "Two"]) {
      await writeReview(vendor.slug, outside, author(await newAccount(name)));
    }
    expect(outbox).toHaveLength(0);

    await writeReview(vendor.slug, outside, author(await newAccount("Three")));
    expect(outbox.map(({ to }) => to).sort()).toEqual(["owner@attendly.ng", "support@attendly.ng"]);
    expect(outbox[0]!.subject).toBe("Reviews to check: DJ Kaycee");
    expect(outbox[0]!.text).toContain(`/dashboard/operator/vendors/${vendor.id}#reviews`);

    // A fourth in the same run doesn't email again
    outbox.length = 0;
    await writeReview(vendor.slug, outside, author(await newAccount("Four")));
    expect(outbox).toHaveLength(0);
  });

  it("marks the run in the console, not older accounts' reviews", async () => {
    const vendor = await aVendor();
    for (const name of ["One", "Two", "Three"]) await aReview(vendor, name, 1);
    await aReview(vendor, "Regular", 400);
    await signIn("support@attendly.ng", "support");

    const reviews = await vendorReviewRepo.listForOperator(vendor.id);

    expect(reviews.filter(({ newAccount }) => newAccount)).toHaveLength(3);
    expect(reviews.find(({ authorName }) => authorName === "Regular")?.newAccount).toBe(false);
    const page = renderToStaticMarkup(
      await OperatorVendorPage({ params: Promise.resolve({ vendorId: vendor.id }) }),
    );
    expect(page.match(/>New accounts</g)).toHaveLength(3);
  });
});
