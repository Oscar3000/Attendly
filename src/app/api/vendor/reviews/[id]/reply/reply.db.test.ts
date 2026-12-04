import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { prisma } from "@/server/db/client";
import type { Email } from "@/server/email/send-email";
import { eventRepo } from "@/server/repositories/event.repo";
import { vendorRepo, type VendorProfile } from "@/server/repositories/vendor.repo";
import { ReduxProvider } from "@/store/ReduxProvider";
import { sessionCookieFor, stubAuthEnv } from "../../../../../../../tests/helpers/auth";
import * as reply from "./route";
import * as eventVendors from "../../../../events/[eventId]/vendors/route";
import VendorReviewsPage from "../../../../../dashboard/vendor/reviews/page";
import VendorPage from "../../../../../vendors/[slug]/page";

const browser = vi.hoisted(() => ({ cookie: "" }));
vi.mock("next/headers", () => ({
  headers: async () => new Headers(browser.cookie ? { cookie: browser.cookie } : {}),
}));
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
let accounts = 0;

async function signIn(name = "Ngozi Adeyemi") {
  accounts += 1;
  const email = `person${accounts}@example.com`;
  browser.cookie = await sessionCookieFor(email);
  return prisma.user.update({ where: { email }, data: { name, emailVerified: true } });
}

// A published vendor owned by the account signed in now
async function vendorFor(userId: string, slug = `dj-${accounts}`): Promise<VendorProfile> {
  const profile = await vendorRepo.create(userId, {
    slug,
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

async function aReview(vendorId: string, authorId: string, text = "Brilliant on the night.") {
  return prisma.vendorReview.create({
    data: { vendorId, authorUserId: authorId, rating: 5, text },
  });
}

const post = (id: string, body: unknown) =>
  reply.POST(
    new NextRequest(`http://localhost/api/vendor/reviews/${id}/reply`, {
      method: "POST",
      headers: browser.cookie ? { cookie: browser.cookie } : {},
      body: JSON.stringify(body),
    }),
    { params: Promise.resolve({ id }) },
  );

describe("POST /api/vendor/reviews/[id]/reply (T-817b)", () => {
  it("saves the vendor's one reply, emails the author and shows it on the page", async () => {
    const author = await signIn("Bola Ige");
    const owner = await signIn("Kay Vendor");
    const vendor = await vendorFor(owner.id);
    const review = await aReview(vendor.id, author.id);
    outbox.length = 0; // the sign-ups' verification emails

    const response = await post(review.id, { reply: "  Thank you, Bola!  " });

    expect(response.status).toBe(200);
    const saved = await prisma.vendorReview.findUniqueOrThrow({ where: { id: review.id } });
    expect(saved.vendorReply).toBe("Thank you, Bola!");
    expect(saved.vendorRepliedAt).not.toBeNull();
    expect(outbox).toHaveLength(1);
    expect(outbox[0]).toMatchObject({
      to: author.email,
      subject: "DJ Kaycee replied to your review",
    });
    expect(outbox[0]!.text).toContain(`/vendors/${vendor.slug}#reviews`);

    expect((await post(review.id, { reply: "Second thoughts" })).status).toBe(409);
    browser.cookie = "";
    const page = renderToStaticMarkup(
      createElement(
        ReduxProvider,
        null,
        await VendorPage({ params: Promise.resolve({ slug: vendor.slug }) }),
      ),
    );
    expect(page).toContain("Reply from DJ Kaycee");
    expect(page).toContain("Thank you, Bola!");
  });

  it("is a 404 for another vendor's review or a hidden one, and needs a reply", async () => {
    const author = await signIn();
    const other = await signIn("Other Vendor");
    const theirs = await vendorFor(other.id);
    const theirReview = await aReview(theirs.id, author.id);
    const owner = await signIn("Kay Vendor");
    const mine = await vendorFor(owner.id);
    const hidden = await aReview(mine.id, author.id);
    await prisma.vendorReview.update({
      where: { id: hidden.id },
      data: { hiddenAt: new Date(), hiddenReason: "Spam" },
    });

    expect((await post(theirReview.id, { reply: "Hijack" })).status).toBe(404);
    expect((await post(hidden.id, { reply: "Hello" })).status).toBe(404);
    const visible = await aReview(mine.id, (await signIn("Third Person")).id);
    browser.cookie = await sessionCookieFor(`again${accounts}@example.com`);
    expect((await post(visible.id, { reply: "Thanks" })).status).toBe(404); // no profile
    expect(await prisma.vendorReview.count({ where: { vendorReply: { not: null } } })).toBe(0);
  });

  it("refuses an empty reply", async () => {
    const author = await signIn();
    const owner = await signIn("Kay Vendor");
    const vendor = await vendorFor(owner.id);
    const review = await aReview(vendor.id, author.id);

    expect((await post(review.id, { reply: "   " })).status).toBe(400);
  });
});

describe("the vendor's Reviews page (T-817b)", () => {
  it("lists reviews waiting for a reply first, with the reply form", async () => {
    const first = await signIn("Ada Obi");
    const second = await signIn("Bola Ige");
    const owner = await signIn("Kay Vendor");
    const vendor = await vendorFor(owner.id);
    const replied = await aReview(vendor.id, first.id, "The newest one, already answered.");
    await prisma.vendorReview.update({
      where: { id: replied.id },
      data: { vendorReply: "Thanks Ada", vendorRepliedAt: new Date() },
    });
    await aReview(vendor.id, second.id, "An older one, waiting.");
    await prisma.vendorReview.updateMany({
      where: { authorUserId: second.id },
      data: { createdAt: new Date(Date.now() - 5 * DAY) },
    });

    const html = renderToStaticMarkup(
      createElement(ReduxProvider, null, await VendorReviewsPage()),
    );

    expect(html).toContain("5.0 · 2 reviews");
    expect(html).toContain("1 waiting for a reply");
    expect(html.indexOf("An older one, waiting.")).toBeLessThan(
      html.indexOf("The newest one, already answered."),
    );
    expect(html).toContain("Your reply");
    expect(html).toContain("Post reply");
  });
});

describe("Write a review on the host's event vendors (T-817b)", () => {
  async function hostWithVendor({
    daysAgo = 10,
    status = "ACCEPTED",
  }: { daysAgo?: number; status?: "ACCEPTED" | "DECLINED" } = {}) {
    const owner = await signIn("Kay Vendor");
    const vendor = await vendorFor(owner.id);
    const host = await signIn("Tola Host");
    const event = await eventRepo.create(host.id, {
      slug: `party-${accounts}`,
      type: "BIRTHDAY",
      title: "Tola's 30th",
      date: new Date(Date.now() - daysAgo * DAY),
      timezone: "Africa/Lagos",
    });
    const link = await prisma.eventVendor.create({
      data: { eventId: event.id, vendorId: vendor.id, status },
    });
    return { host, vendor, event, link };
  }

  const listFor = async (eventId: string) => {
    const response = await eventVendors.GET(
      new NextRequest(`http://localhost/api/events/${eventId}/vendors`, {
        headers: { cookie: browser.cookie },
      }),
      { params: Promise.resolve({ eventId }) },
    );
    return ((await response.json()) as { vendors: { id: string; review: string | null }[] })
      .vendors;
  };

  it("offers it once the event has passed, and marks it done after", async () => {
    const { host, vendor, event, link } = await hostWithVendor();

    expect(await listFor(event.id)).toMatchObject([{ id: link.id, review: "open" }]);

    // The link lands on the vendor's page with this event picked
    const html = renderToStaticMarkup(
      createElement(
        ReduxProvider,
        null,
        await VendorPage({
          params: Promise.resolve({ slug: vendor.slug }),
          searchParams: Promise.resolve({ event: link.id }),
        }),
      ),
    );
    expect(html).toMatch(new RegExp(`<option value="${link.id}" selected="">`));

    await prisma.vendorReview.create({
      data: {
        vendorId: vendor.id,
        authorUserId: host.id,
        eventVendorId: link.id,
        rating: 5,
        text: "They made the night.",
      },
    });
    expect(await listFor(event.id)).toMatchObject([{ review: "done" }]);
  });

  it("doesn't offer it before the event, or for a vendor who didn't accept", async () => {
    const upcoming = await hostWithVendor({ daysAgo: -3 });
    expect(await listFor(upcoming.event.id)).toMatchObject([{ review: null }]);

    const declined = await hostWithVendor({ status: "DECLINED" });
    expect(await listFor(declined.event.id)).toMatchObject([{ review: null }]);
  });
});
