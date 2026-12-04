import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import type { VendorStatus } from "@prisma/client";
import { prisma } from "@/server/db/client";
import type { Email } from "@/server/email/send-email";
import { eventRepo, type Event } from "@/server/repositories/event.repo";
import { vendorRepo, type VendorProfile } from "@/server/repositories/vendor.repo";
import { sessionCookieFor, stubAuthEnv } from "../../../../tests/helpers/auth";
import * as vendors from "./[eventId]/vendors/route";
import * as vendorLink from "./[eventId]/vendors/[id]/route";
import * as respond from "../vendor/bookings/[id]/respond/route";
import * as bookings from "../vendor/bookings/route";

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

let hostCookie = "";
let vendorCookie = "";
let event: Event;
let lumen: VendorProfile;

async function vendorProfile(email: string, slug: string, status: VendorStatus = "PUBLISHED") {
  const cookie = await sessionCookieFor(email);
  const user = await prisma.user.findUniqueOrThrow({ where: { email } });
  const profile = await vendorRepo.create(user.id, {
    slug,
    businessName: slug === "lumen" ? "Lumen Studios" : `${slug} Ltd`,
    businessKind: "SOLE_TRADER",
    category: "PHOTOGRAPHY",
    description: "Documentary wedding photography.",
    country: "NG",
    region: "NG-LA",
    eventTypes: ["WEDDING"],
    termsVersion: "test",
    termsAcceptedAt: new Date(),
  });
  return {
    cookie,
    profile: (await vendorRepo.update(profile.id, { status, publishedAt: new Date() }))!,
  };
}

beforeEach(async () => {
  hostCookie = await sessionCookieFor("amara@example.com");
  const host = await prisma.user.update({
    where: { email: "amara@example.com" },
    data: { name: "Amara Obi" },
  });
  event = await eventRepo.create(host.id, {
    slug: "amara-and-chike",
    type: "WEDDING",
    title: "Amara & Chike",
    date: new Date("2027-05-24T15:00:00Z"),
    timezone: "Africa/Lagos",
    venueName: "The Glasshouse",
  });
  ({ cookie: vendorCookie, profile: lumen } = await vendorProfile("lumen@example.com", "lumen"));
  outbox.length = 0;
});

const req = (url: string, method: string, cookie: string, body?: unknown) =>
  new NextRequest(`http://localhost${url}`, {
    method,
    headers: { cookie },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
const eventCtx = () => ({ params: Promise.resolve({ eventId: event.id }) });
const linkCtx = (id: string) => ({ params: Promise.resolve({ eventId: event.id, id }) });

const attach = (body: unknown, cookie = hostCookie) =>
  vendors.POST(req(`/api/events/${event.id}/vendors`, "POST", cookie, body), eventCtx());
const list = (cookie = hostCookie) =>
  vendors.GET(req(`/api/events/${event.id}/vendors`, "GET", cookie), eventCtx());
const setRole = (id: string, role: string) =>
  vendorLink.PATCH(
    req(`/api/events/${event.id}/vendors/${id}`, "PATCH", hostCookie, { role }),
    linkCtx(id),
  );
const detach = (id: string) =>
  vendorLink.DELETE(
    req(`/api/events/${event.id}/vendors/${id}`, "DELETE", hostCookie),
    linkCtx(id),
  );
const answer = (bookingId: string, accept: boolean, cookie = vendorCookie) =>
  respond.POST(req(`/api/vendor/bookings/${bookingId}/respond`, "POST", cookie, { accept }), {
    params: Promise.resolve({ id: bookingId }),
  });

type Attached = { vendor: { id: string; status: string; role: string | null } };

async function attached() {
  const response = await attach({ slug: "lumen", role: "Photographer" });
  const { vendor } = (await response.json()) as Attached;
  const link = await prisma.eventVendor.findUniqueOrThrow({ where: { id: vendor.id } });
  outbox.length = 0;
  return { linkId: vendor.id, bookingId: link.bookingId! };
}

describe("attaching a vendor", () => {
  it("invites them with a tentative booking for the event's day, and emails them", async () => {
    const response = await attach({ slug: "lumen", role: " Photographer " });

    expect(response.status).toBe(201);
    const link = await prisma.eventVendor.findFirstOrThrow({ include: { booking: true } });
    expect(link).toMatchObject({
      eventId: event.id,
      vendorId: lumen.id,
      role: "Photographer",
      status: "INVITED",
    });
    expect(link.booking).toMatchObject({
      vendorId: lumen.id,
      eventId: event.id,
      title: "Amara & Chike",
      startsAt: new Date("2027-05-24T15:00:00Z"),
      endsAt: new Date("2027-05-24T21:00:00Z"),
      timezone: "Africa/Lagos",
      venueName: "The Glasshouse",
      status: "TENTATIVE",
    });
    expect(outbox).toEqual([
      expect.objectContaining({
        to: "lumen@example.com",
        subject: "Amara Obi added you to Amara & Chike",
      }),
    ]);
    expect(outbox[0]!.text).toContain("as Photographer");
  });

  it("refuses a vendor twice, and one that isn't listed", async () => {
    await attach({ slug: "lumen" });
    expect((await attach({ slug: "lumen" })).status).toBe(409);
    await vendorProfile("draft@example.com", "draft", "VERIFIED");
    expect((await attach({ slug: "draft" })).status).toBe(404);
    expect((await attach({ slug: "nobody" })).status).toBe(404);
    expect(await prisma.eventVendor.count()).toBe(1);
    expect(await prisma.vendorBooking.count()).toBe(1);
  });

  it("is the event owner's alone", async () => {
    const other = await sessionCookieFor("other@example.com");
    expect((await attach({ slug: "lumen" }, other)).status).toBe(404);
    expect((await list(other)).status).toBe(404);
    expect(await prisma.eventVendor.count()).toBe(0);
  });

  it("lists the event's vendors with their role and answer", async () => {
    await attached();
    const { vendors: rows } = (await (await list()).json()) as {
      vendors: { role: string; status: string; vendor: { slug: string; businessName: string } }[];
    };
    expect(rows).toEqual([
      expect.objectContaining({
        role: "Photographer",
        status: "INVITED",
        vendor: expect.objectContaining({ slug: "lumen", businessName: "Lumen Studios" }),
      }),
    ]);
  });
});

describe("changing and removing", () => {
  it("sets and clears the role", async () => {
    const { linkId } = await attached();
    expect((await setRole(linkId, "Second shooter")).status).toBe(200);
    expect((await prisma.eventVendor.findUniqueOrThrow({ where: { id: linkId } })).role).toBe(
      "Second shooter",
    );
    await setRole(linkId, "");
    expect((await prisma.eventVendor.findUniqueOrThrow({ where: { id: linkId } })).role).toBeNull();
  });

  it("removes the vendor, cancels (keeps) their booking, and tells them", async () => {
    const { linkId, bookingId } = await attached();

    expect((await detach(linkId)).status).toBe(204);

    expect(await prisma.eventVendor.count()).toBe(0);
    expect(
      await prisma.vendorBooking.findUniqueOrThrow({ where: { id: bookingId } }),
    ).toMatchObject({
      status: "CANCELLED",
      eventId: event.id,
    });
    expect(outbox.map(({ to, subject }) => [to, subject])).toEqual([
      ["lumen@example.com", "Amara Obi removed you from Amara & Chike"],
    ]);
  });

  it("keeps the vendor's booking, without the event, when the event is deleted", async () => {
    const { bookingId } = await attached();
    await eventRepo.delete(event.id);
    expect(await prisma.eventVendor.count()).toBe(0);
    expect(
      (await prisma.vendorBooking.findUniqueOrThrow({ where: { id: bookingId } })).eventId,
    ).toBeNull();
  });
});

describe("the vendor's answer", () => {
  it("accepting confirms the booking, tells the host, and shows the headcount, never the guests", async () => {
    const { linkId, bookingId } = await attached();
    await prisma.invitation.createMany({
      data: [
        {
          eventId: event.id,
          name: "Secret Guest One",
          plusOne: 1,
          accessToken: "a".repeat(43),
          status: "CONFIRMED",
        },
        {
          eventId: event.id,
          name: "Secret Guest Two",
          plusOne: 0,
          accessToken: "b".repeat(43),
          status: "CONFIRMED",
        },
        {
          eventId: event.id,
          name: "Secret Guest Three",
          plusOne: 2,
          accessToken: "c".repeat(43),
          status: "PENDING",
        },
      ],
    });

    // Before answering: no headcount yet
    const before = await bookings.GET(
      req("/api/vendor/bookings?from=2027-05-01&to=2027-05-31", "GET", vendorCookie),
      undefined,
    );
    expect(
      ((await before.json()) as { bookings: { eventLink: unknown }[] }).bookings[0]!.eventLink,
    ).toEqual({
      status: "INVITED",
      role: "Photographer",
      headcount: null,
    });

    expect((await answer(bookingId, true)).status).toBe(200);

    expect((await prisma.eventVendor.findUniqueOrThrow({ where: { id: linkId } })).status).toBe(
      "ACCEPTED",
    );
    expect(
      (await prisma.vendorBooking.findUniqueOrThrow({ where: { id: bookingId } })).status,
    ).toBe("CONFIRMED");
    expect(outbox.map(({ to, subject }) => [to, subject])).toEqual([
      ["amara@example.com", "Lumen Studios accepted Amara & Chike"],
    ]);
    const after = await bookings.GET(
      req("/api/vendor/bookings?from=2027-05-01&to=2027-05-31", "GET", vendorCookie),
      undefined,
    );
    const text = await after.text();
    expect(JSON.parse(text).bookings[0].eventLink).toEqual({
      status: "ACCEPTED",
      role: "Photographer",
      headcount: 3,
    });
    expect(text).not.toContain("Secret Guest");
  });

  it("declining cancels the booking and tells the host", async () => {
    const { linkId, bookingId } = await attached();
    await answer(bookingId, false);
    expect((await prisma.eventVendor.findUniqueOrThrow({ where: { id: linkId } })).status).toBe(
      "DECLINED",
    );
    expect(
      (await prisma.vendorBooking.findUniqueOrThrow({ where: { id: bookingId } })).status,
    ).toBe("CANCELLED");
    expect(outbox[0]?.subject).toBe("Lumen Studios declined Amara & Chike");
  });

  it("is a 404 for a booking that isn't the caller's event booking", async () => {
    const { bookingId } = await attached();
    const own = await prisma.vendorBooking.create({
      data: {
        vendorId: lumen.id,
        title: "Own gig",
        startsAt: new Date("2027-06-01T10:00:00Z"),
        endsAt: new Date("2027-06-01T12:00:00Z"),
        timezone: "Africa/Lagos",
      },
    });
    expect((await answer(own.id, true)).status).toBe(404);

    const { cookie: otherVendor } = await vendorProfile("dj@example.com", "dj");
    expect((await answer(bookingId, true, otherVendor)).status).toBe(404);
    expect(
      (await prisma.vendorBooking.findUniqueOrThrow({ where: { id: bookingId } })).status,
    ).toBe("TENTATIVE");
  });
});
